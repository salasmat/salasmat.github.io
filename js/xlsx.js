/* =====================================================================
   Lector de planillas sin librerías externas.
   S.leerPlanilla(archivo) → [{ nombre, filas: [[texto, ...], ...] }]
   Lee .xlsx (Excel 2007 en adelante) y .csv. Todo ocurre en el
   navegador: el archivo no se sube a ninguna parte para leerlo.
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
      out.set(nombre, { metodo, tam, local });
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
    const filas = [];
    const reFila = /<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g;
    let mf, siguiente = 0;
    while ((mf = reFila.exec(xml))) {
      const r = atributo(mf[1] || mf[3] || '', 'r');
      const ifila = r ? +r - 1 : siguiente;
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
    return filas;
  }

  async function leerXlsx(buf) {
    const b = new Uint8Array(buf);
    const ent = entradasZip(b);
    const leer = async n => ent.has(n) ? leerEntrada(b, ent.get(n)) : null;
    const libro = await leer('xl/workbook.xml');
    if (!libro) throw new Error('El archivo no es un Excel válido (.xlsx).');
    const rels = (await leer('xl/_rels/workbook.xml.rels')) || '';
    const destino = {};
    rels.replace(/<Relationship\b[^>]*>/g, tag => { destino[atributo(tag, 'Id')] = atributo(tag, 'Target'); return tag; });
    const ss = (await leer('xl/sharedStrings.xml')) || '';
    const compartidos = [];
    ss.replace(/<si\b[^>]*>([\s\S]*?)<\/si>|<si\s*\/>/g, (m, cuerpo) => { compartidos.push(cuerpo ? textoDe(cuerpo) : ''); return m; });
    const hojas = [];
    const tags = libro.match(/<sheet\b[^>]*>/g) || [];
    for (const tag of tags) {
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
    const primera = texto.split(/\r?\n/)[0] || '';
    const sep = [';', '\t', ','].sort((a, b) => primera.split(b).length - primera.split(a).length)[0];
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

  S.leerXlsx = leerXlsx;
  S.leerCsv = leerCsv;
  S.leerPlanilla = async function (archivo) {
    const nombre = String(archivo.name || '').toLowerCase();
    if (/\.xls$/.test(nombre)) throw new Error('Es un Excel antiguo (.xls). Ábrelo en Excel y guárdalo como «Libro de Excel (.xlsx)».');
    if (/\.(csv|txt)$/.test(nombre)) {
      const buf = new Uint8Array(await archivo.arrayBuffer());
      let txt;
      try { txt = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { txt = new TextDecoder('windows-1252').decode(buf); }
      return leerCsv(txt);
    }
    return leerXlsx(await archivo.arrayBuffer());
  };
})();
