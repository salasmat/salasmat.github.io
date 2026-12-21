/* =====================================================================
   Lector de planillas sin librerías externas.
   S.leerPlanilla(archivo) → [{ nombre, filas: [[texto, ...], ...] }]
   Lee .xlsx (Excel 2007 en adelante), .xls (Excel 97-2003), .csv y tablas
   HTML guardadas como .xls. Todo ocurre en el navegador: el archivo no se
   sube a ninguna parte para leerlo. Las hojas ocultas se saltan; las filas
   ocultas se leen, pero quedan anotadas en filas.ocultas (índices).
   Si el archivo es un PDF, un .ods, está vacío o tiene contraseña, el error
   lo dice con palabras simples.
   ===================================================================== */
(function () {
  'use strict';
  const S = (typeof window !== 'undefined' ? (window.Salas = window.Salas || {}) : (globalThis.Salas = globalThis.Salas || {}));

  // ---------- zip ----------
  const u16 = (b, i) => b[i] | (b[i + 1] << 8);
  const u32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

  function entradasZip(b) {
    let fin = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65558); i--) if (u32(b, i) === 0x06054b50) { fin = i; break; }
    if (fin < 0) throw new Error('El archivo no es un Excel válido (.xlsx).');
    const n = u16(b, fin + 10);
    let p = u32(b, fin + 16);
    const out = new Map();
    const dec = new TextDecoder();
    for (let k = 0; k < n; k++) {
      if (u32(b, p) !== 0x02014b50) break;
      const metodo = u16(b, p + 10), tam = u32(b, p + 20), lnom = u16(b, p + 28), lext = u16(b, p + 30), lcom = u16(b, p + 32), local = u32(b, p + 42);
      const nombre = dec.decode(b.subarray(p + 46, p + 46 + lnom));
      out.set(nombre.replace(/\\/g, '/').toLowerCase(), { metodo, tam, local });
      p += 46 + lnom + lext + lcom;
    }
    return out;
  }

  async function inflar(datos) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Este navegador es muy antiguo para leer Excel. Usa Chrome, Edge o Firefox actualizados.');
    const ds = new DecompressionStream('deflate-raw');
    const flujo = new Blob([datos]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(flujo).arrayBuffer());
  }

  async function leerEntrada(b, e) {
    const ini = e.local + 30 + u16(b, e.local + 26) + u16(b, e.local + 28);
    const datos = b.subarray(ini, ini + e.tam);
    const crudo = e.metodo === 0 ? datos : e.metodo === 8 ? await inflar(datos) : null;
    if (!crudo) throw new Error('El Excel usa una compresión que no se puede leer. Guárdalo de nuevo como .xlsx.');
    return new TextDecoder().decode(crudo);
  }

  // ---------- XML (solo lo necesario de una planilla) ----------
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const desXml = s => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()]);
  const atributo = (tag, nombre) => { const m = new RegExp('\\s' + nombre + '="([^"]*)"').exec(tag); return m ? desXml(m[1]) : null; };
  // Texto de un <si> o <is>: une todos los <t>, salvo la guía fonética (<rPh>).
  const textoDe = xml => {
    let s = '';
    xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').replace(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g, (m, t) => { s += t; return m; });
    return desXml(s);
  };
  const colIndice = ref => { let n = 0; for (const ch of ref.replace(/\d+/g, '').toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

  function numeroATexto(v) {
    const n = Number(v);
    if (!isFinite(n)) return v;
    if (Number.isInteger(n)) return BigInt(Math.round(n)).toString();
    return String(+n.toFixed(10));
  }

  function leerHoja(xml, compartidos) {
    const filas = [], ocultas = [];
    const reFila = /<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g;
    let mf, siguiente = 0;
    while ((mf = reFila.exec(xml))) {
      const r = atributo(mf[1] || mf[3] || '', 'r');
      const ifila = r ? +r - 1 : siguiente;
      if (/^(1|true)$/.test(atributo(mf[1] || mf[3] || '', 'hidden') || '')) ocultas.push(ifila);
      siguiente = ifila + 1;
      const fila = [];
      const reCelda = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      let mc, col = 0;
      while ((mc = reCelda.exec(mf[2] || ''))) {
        const ref = atributo(mc[1], 'r'), t = atributo(mc[1], 't') || 'n', cuerpo = mc[2] || '';
        const ic = ref ? colIndice(ref) : col;
        col = ic + 1;
        const v = /<v>([\s\S]*?)<\/v>/.exec(cuerpo);
        let val = '';
        if (t === 's') val = v ? (compartidos[+v[1]] || '') : '';
        else if (t === 'inlineStr') val = textoDe(cuerpo);
        else if (t === 'b') val = v ? (v[1] === '1' ? 'VERDADERO' : 'FALSO') : '';
        else if (t === 'e') val = '';
        else if (t === 'str') val = v ? desXml(v[1]) : '';
        else val = v ? numeroATexto(desXml(v[1])) : '';
        fila[ic] = String(val).replace(/\s+/g, ' ').trim();
      }
      for (let i = 0; i < fila.length; i++) if (fila[i] == null) fila[i] = '';
      filas[ifila] = fila;
    }
    for (let i = 0; i < filas.length; i++) if (!filas[i]) filas[i] = [];
    if (ocultas.length) filas.ocultas = ocultas;
    return filas;
  }

  async function leerXlsx(buf) {
    const b = new Uint8Array(buf);
    const ent = entradasZip(b);
    const leer = async n => { n = n.toLowerCase(); return ent.has(n) ? leerEntrada(b, ent.get(n)) : null; };
    const libro = await leer('xl/workbook.xml');
    if (!libro) {
      if (ent.has('content.xml') || /opendocument/.test((await leer('mimetype')) || '')) throw new Error('Es un archivo de LibreOffice (.ods). Ábrelo y guárdalo como Excel (.xlsx), y cárgalo de nuevo.');
      if (ent.has('word/document.xml')) throw new Error('Es un documento de Word, no una planilla. Descarga la lista en Excel.');
      throw new Error('El archivo no es un Excel válido (.xlsx).');
    }
    const rels = (await leer('xl/_rels/workbook.xml.rels')) || '';
    const destino = {};
    rels.replace(/<Relationship\b[^>]*>/g, tag => { destino[atributo(tag, 'Id')] = atributo(tag, 'Target'); return tag; });
    const ss = (await leer('xl/sharedStrings.xml')) || '';
    const compartidos = [];
    ss.replace(/<si\b[^>]*>([\s\S]*?)<\/si>|<si\s*\/>/g, (m, cuerpo) => { compartidos.push(cuerpo ? textoDe(cuerpo) : ''); return m; });
    const hojas = [];
    const todas = libro.match(/<sheet\b[^>]*>/g) || [];
    // Las hojas ocultas (cálculos, tablas de apoyo) no se leen, salvo que todas lo estén.
    const visibles = todas.filter(tag => !/^(hidden|veryHidden)$/.test(atributo(tag, 'state') || ''));
    for (const tag of (visibles.length ? visibles : todas)) {
      const nombre = atributo(tag, 'name') || 'Hoja';
      const rid = atributo(tag, 'r:id');
      let ruta = destino[rid] || '';
      ruta = ruta.startsWith('/') ? ruta.slice(1) : 'xl/' + ruta.replace(/^\.\//, '');
      const xml = await leer(ruta);
      if (xml) hojas.push({ nombre, filas: leerHoja(xml, compartidos) });
    }
    return hojas;
  }

  // ---------- CSV ----------
  function leerCsv(texto) {
    texto = texto.replace(/^﻿/, '');
    // Separador: el que aparece en más líneas de las primeras 30 (la primera puede ser un título).
    const muestra = texto.split(/\r?\n/).filter(l => l.trim()).slice(0, 30).map(l => l.replace(/"[^"]*"/g, ''));
    const puntaje = s => muestra.filter(l => l.includes(s)).length * 1000 + muestra.reduce((n, l) => n + l.split(s).length - 1, 0);
    const sep = [';', '\t', ','].sort((a, b) => puntaje(b) - puntaje(a))[0];
    const filas = [];
    let fila = [], campo = '', comillas = false;
    for (let i = 0; i < texto.length; i++) {
      const ch = texto[i];
      if (comillas) {
        if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
        else if (ch === '"') comillas = false;
        else campo += ch;
      } else if (ch === '"') comillas = true;
      else if (ch === sep) { fila.push(campo.trim()); campo = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && texto[i + 1] === '\n') i++;
        fila.push(campo.trim()); filas.push(fila); fila = []; campo = '';
      } else campo += ch;
    }
    if (campo || fila.length) { fila.push(campo.trim()); filas.push(fila); }
    return [{ nombre: 'CSV', filas }];
  }

  // ---------- Excel antiguo (.xls, Excel 97-2003: un «archivo compuesto» con el libro en BIFF8) ----------
  function archivoCompuesto(b) {
    const tamSec = 1 << u16(b, 30), tamMini = 1 << u16(b, 32);
    const sec = n => 512 + n * tamSec;
    // Tabla FAT: sus sectores están en la DIFAT (109 en la cabecera, el resto encadenado).
    const difat = [];
    for (let i = 0; i < 109; i++) { const v = u32(b, 76 + i * 4); if (v < 0xFFFFFFFA) difat.push(v); }
    let d = u32(b, 68), nd = u32(b, 72);
    while (nd-- > 0 && d < 0xFFFFFFFA) {
      const p = sec(d), porSec = tamSec / 4 - 1;
      for (let i = 0; i < porSec; i++) { const v = u32(b, p + i * 4); if (v < 0xFFFFFFFA) difat.push(v); }
      d = u32(b, p + porSec * 4);
    }
    const fat = [];
    difat.forEach(s => { const p = sec(s); for (let i = 0; i < tamSec / 4; i++) fat.push(u32(b, p + i * 4)); });
    const cadena = (ini, tabla) => { const out = []; for (let s = ini, k = 0; s < 0xFFFFFFFA && k < tabla.length; s = tabla[s], k++) out.push(s); return out; };
    const leer = (ini, tam) => {
      const out = new Uint8Array(cadena(ini, fat).length * tamSec);
      cadena(ini, fat).forEach((s, i) => out.set(b.subarray(sec(s), sec(s) + tamSec), i * tamSec));
      return tam == null ? out : out.subarray(0, tam);
    };
    const dir = leer(u32(b, 48));
    const entradas = [];
    for (let p = 0; p + 128 <= dir.length; p += 128) {
      const ln = u16(dir, p + 64), tipo = dir[p + 66];
      if (!tipo) continue;
      let nombre = ''; for (let i = 0; i < Math.max(0, ln - 2); i += 2) nombre += String.fromCharCode(u16(dir, p + i));
      entradas.push({ nombre, tipo, ini: u32(dir, p + 116), tam: u32(dir, p + 120) });
    }
    const raiz = entradas.find(e => e.tipo === 5);
    const corte = u32(b, 56);
    return function flujo(nombre) {
      const e = entradas.find(x => x.tipo === 2 && x.nombre.toLowerCase() === nombre.toLowerCase());
      if (!e) return null;
      if (e.tam >= corte || !raiz) return leer(e.ini, e.tam);
      // Flujo chico: va en el «mini flujo» de la raíz.
      const minifat = []; const mf = leer(u32(b, 60));
      for (let i = 0; i < mf.length; i += 4) minifat.push(u32(mf, i));
      const mini = leer(raiz.ini, raiz.tam), out = new Uint8Array(e.tam);
      cadena(e.ini, minifat).forEach((s, i) => out.set(mini.subarray(s * tamMini, s * tamMini + tamMini).subarray(0, Math.max(0, e.tam - i * tamMini)), i * tamMini));
      return out;
    };
  }

  function leerXls(buf) {
    const b = new Uint8Array(buf);
    if (u32(b, 0) !== 0xE011CFD0) {
      // Muchos sistemas exportan «.xls» que en realidad es una página web o un texto.
      const txt = decodificar(b);
      if (/<table[\s>]/i.test(txt)) return leerTablaHtml(txt);
      return leerCsv(txt);
    }
    const flujo = archivoCompuesto(b);
    if (flujo('EncryptedPackage')) throw new Error(CLAVE);
    const w = flujo('Workbook') || flujo('Book');
    if (!w) throw new Error('El archivo no trae un libro de Excel. Ábrelo en Excel, guárdalo como .xlsx y cárgalo de nuevo.');
    const dv = new DataView(w.buffer, w.byteOffset, w.byteLength);
    const f64 = i => dv.getFloat64(i, true);
    const latin = new TextDecoder('windows-1252');
    // Registros, juntando los CONTINUE (0x3C) con el anterior pero recordando dónde empiezan.
    const regs = [];
    for (let p = 0; p + 4 <= w.length;) {
      const id = u16(w, p), len = u16(w, p + 2), datos = w.subarray(p + 4, p + 4 + len);
      if (id === 0x2F) throw new Error(CLAVE);   // FILEPASS: libro con contraseña
      if (id === 0x3C && regs.length) regs[regs.length - 1].partes.push(datos);
      else regs.push({ id, pos: p, partes: [datos] });
      p += 4 + len;
    }
    // Lector de cadenas Unicode de Excel que pueden partirse entre registros CONTINUE.
    function lectorCadenas(partes) {
      let k = 0, i = 0;
      const byte = () => { while (i >= partes[k].length) { k++; i = 0; } return partes[k][i++]; };
      const u16l = () => byte() | (byte() << 8);
      const u32l = () => (u16l() | (u16l() << 16)) >>> 0;
      const saltar = n => { for (let j = 0; j < n; j++) byte(); };
      function cadena(largo16) {
        const cch = largo16 ? u16l() : byte();
        let fl = byte(), s = '';
        const rich = fl & 8 ? u16l() : 0, ext = fl & 4 ? u32l() : 0;
        for (let n = 0; n < cch; n++) {
          if (i >= partes[k].length) { k++; i = 0; fl = partes[k][i++]; }   // al cruzar un CONTINUE, viene de nuevo la marca de ancho
          s += fl & 1 ? String.fromCharCode(u16l()) : latin.decode(new Uint8Array([byte()]));
        }
        saltar(rich * 4 + ext);
        return s;
      }
      return { cadena, u32l, fin: () => k >= partes.length - 1 && i >= partes[partes.length - 1].length };
    }
    const sst = [], hojasDef = [];
    regs.forEach(r => {
      if (r.id === 0xFC) {
        const L = lectorCadenas(r.partes);
        L.u32l(); const n = L.u32l();
        for (let j = 0; j < n; j++) { try { sst.push(L.cadena(true)); } catch (e) { break; } }
      } else if (r.id === 0x85) {
        const d = r.partes[0], pos = u32(d, 0), tipo = d[5];
        const L = lectorCadenas([d.subarray(6)]);
        if (tipo === 0) hojasDef.push({ nombre: L.cadena(false), pos, oculta: d[4] !== 0 });
      }
    });
    const rk = (v) => { let n; if (v & 2) n = (v >> 2); else { const t = new DataView(new ArrayBuffer(8)); t.setUint32(4, v & 0xFFFFFFFC, true); n = t.getFloat64(0, true); } return v & 1 ? n / 100 : n; };
    const hojas = hojasDef.map(h => {
      const filas = [], ocultas = [];
      const poner = (f, c, v) => { while (filas.length <= f) filas.push([]); const fila = filas[f]; while (fila.length < c) fila.push(''); fila[c] = String(v == null ? '' : v).trim(); };
      let i = regs.findIndex(r => r.pos === h.pos);
      if (i < 0) return { nombre: h.nombre, filas };
      let formula = null;
      for (i++; i < regs.length && regs[i].id !== 0x0A; i++) {
        const r = regs[i], d = r.partes[0];
        const fila = () => u16(d, 0), col = () => u16(d, 2);
        if (r.id === 0x208) { if (u16(d, 12) & 0x20) ocultas.push(fila()); }   // ROW con la marca de oculta
        else if (r.id === 0xFD) poner(fila(), col(), sst[u32(d, 6)]);
        else if (r.id === 0x203) poner(fila(), col(), numeroATexto(new DataView(d.buffer, d.byteOffset, d.byteLength).getFloat64(6, true)));
        else if (r.id === 0x27E) poner(fila(), col(), numeroATexto(rk(u32(d, 6))));
        else if (r.id === 0xBD) { const c1 = col(), n = (d.length - 6) / 6; for (let j = 0; j < n; j++) poner(fila(), c1 + j, numeroATexto(rk(u32(d, 4 + j * 6 + 2)))); }
        else if (r.id === 0x204 || r.id === 0xD6) poner(fila(), col(), lectorCadenas([d.subarray(6)]).cadena(true));
        else if (r.id === 0x205) poner(fila(), col(), d[7] ? '' : (d[6] ? 'VERDADERO' : 'FALSO'));
        else if (r.id === 0x06) {
          if (u16(d, 12) === 0xFFFF) { formula = d[6] === 0 ? { f: fila(), c: col() } : null; if (d[6] === 1) poner(fila(), col(), d[8] ? 'VERDADERO' : 'FALSO'); }
          else poner(fila(), col(), numeroATexto(new DataView(d.buffer, d.byteOffset, d.byteLength).getFloat64(6, true)));
        } else if (r.id === 0x207 && formula) { poner(formula.f, formula.c, lectorCadenas(r.partes).cadena(true)); formula = null; }
      }
      if (ocultas.length) filas.ocultas = ocultas;
      return { nombre: h.nombre, filas, oculta: h.oculta };
    });
    const visibles = hojas.filter(h => !h.oculta);
    return (visibles.length ? visibles : hojas).map(h => ({ nombre: h.nombre, filas: h.filas }));
  }

  // Texto en UTF-8 o, si no lo es, en Windows-1252 (CSV y HTML de sistemas antiguos).
  function decodificar(b) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { return new TextDecoder('windows-1252').decode(b); }
  }
  const CLAVE = 'El archivo tiene contraseña. Ábrelo en Excel, quítale la contraseña (Archivo › Información › Proteger libro), guárdalo y cárgalo de nuevo.';

  // Tabla HTML (algunos sistemas la guardan con extensión .xls).
  function leerTablaHtml(html) {
    const doc = typeof DOMParser !== 'undefined' ? new DOMParser().parseFromString(html, 'text/html') : null;
    if (!doc) {   // fuera del navegador (pruebas): lectura simple de filas y celdas
      const txt = s => desXml(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
      return (html.match(/<table[\s\S]*?<\/table>/gi) || []).map((t, i) => ({ nombre: 'Tabla ' + (i + 1),
        filas: (t.match(/<tr[\s\S]*?<\/tr>/gi) || []).map(r => (r.match(/<t[dh][\s\S]*?<\/t[dh]>/gi) || []).map(txt)) }));
    }
    return [...doc.querySelectorAll('table')].map((t, i) => ({
      nombre: 'Tabla ' + (i + 1),
      filas: [...t.rows].map(r => [...r.cells].flatMap(c => [c.textContent.replace(/\s+/g, ' ').trim()].concat(Array(Math.max(0, (c.colSpan || 1) - 1)).fill(''))))
    })).filter(h => h.filas.length);
  }

  S.leerXlsx = leerXlsx;
  S.leerXls = leerXls;
  S.leerCsv = leerCsv;
  S.leerPlanilla = async function (archivo) {
    const nombre = String(archivo.name || '').toLowerCase();
    const buf = await archivo.arrayBuffer(), b = new Uint8Array(buf);
    if (!b.length) throw new Error('El archivo está vacío.');
    if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) throw new Error('Es un PDF. Descarga la lista en Excel (.xlsx o .xls) o copia la tabla y pégala.');
    if (/\.(docx?|pptx?|jpe?g|png|zip|rar)$/.test(nombre) && u32(b, 0) !== 0x04034b50) throw new Error('Ese archivo no es una planilla. Carga la lista en Excel (.xlsx o .xls) o .csv.');
    // Se decide por el contenido, no por la extensión (hay .xls que son .xlsx y al revés).
    if (u32(b, 0) === 0xE011CFD0) return leerXls(buf);
    if (u32(b, 0) === 0x04034b50) return leerXlsx(buf);
    if (/\.xls$/.test(nombre)) return leerXls(buf);
    if (/\.(csv|txt)$/.test(nombre) || !/\.xlsx$/.test(nombre)) {
      const txt = decodificar(b);
      if (/<table[\s>]/i.test(txt)) return leerTablaHtml(txt);
      return leerCsv(txt);
    }
    return leerXlsx(buf);
  };
})();
