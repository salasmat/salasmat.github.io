/* =====================================================================
   Lista del curso en Excel (.xlsx), con el mismo contenido que el PDF:
   una hoja por paralelo con N°, alumno y sala (sin el puesto), y una hoja
   con el resumen por sala.
   Escrito sin librerías: un .xlsx es un zip con unos pocos XML.
   ===================================================================== */
(function () {
  'use strict';
  const S = (typeof window !== 'undefined' ? (window.Salas = window.Salas || {}) : (globalThis.Salas = globalThis.Salas || {}));

  // ---------- zip sin compresión ----------
  const TABLA_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLA_CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function zip(archivos) {
    const enc = new TextEncoder(), partes = [], central = [];
    let off = 0;
    const cab = (n) => { const b = new Uint8Array(n); return { b, v: new DataView(b.buffer) }; };
    archivos.forEach(([nombre, texto]) => {
      const nb = enc.encode(nombre), datos = enc.encode(texto), crc = crc32(datos);
      const l = cab(30);
      l.v.setUint32(0, 0x04034b50, true); l.v.setUint16(4, 20, true); l.v.setUint16(6, 0x0800, true);
      l.v.setUint32(14, crc, true); l.v.setUint32(18, datos.length, true); l.v.setUint32(22, datos.length, true); l.v.setUint16(26, nb.length, true);
      partes.push(l.b, nb, datos);
      const c = cab(46);
      c.v.setUint32(0, 0x02014b50, true); c.v.setUint16(4, 20, true); c.v.setUint16(6, 20, true); c.v.setUint16(8, 0x0800, true);
      c.v.setUint32(16, crc, true); c.v.setUint32(20, datos.length, true); c.v.setUint32(24, datos.length, true); c.v.setUint16(28, nb.length, true); c.v.setUint32(42, off, true);
      central.push(c.b, nb);
      off += 30 + nb.length + datos.length;
    });
    const tamC = central.reduce((a, b) => a + b.length, 0);
    const e = cab(22);
    e.v.setUint32(0, 0x06054b50, true); e.v.setUint16(8, archivos.length, true); e.v.setUint16(10, archivos.length, true);
    e.v.setUint32(12, tamC, true); e.v.setUint32(16, off, true);
    return new Blob([...partes, ...central, e.b], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  // ---------- planilla ----------
  const x = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const col = i => String.fromCharCode(65 + i);
  // estilos: 0 normal, 1 título, 2 encabezado de tabla, 3 subtítulo gris
  function celda(ref, v, estilo) {
    const s = estilo ? ` s="${estilo}"` : '';
    if (typeof v === 'number') return `<c r="${ref}"${s}><v>${v}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${x(v)}</t></is></c>`;
  }
  function hoja(filas, anchos) {
    const cols = `<cols>${anchos.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`;
    const cuerpo = filas.map((f, i) => f ? `<row r="${i + 1}">${f.map((c, j) => c == null ? '' : Array.isArray(c) ? celda(col(j) + (i + 1), c[0], c[1]) : celda(col(j) + (i + 1), c)).join('')}</row>` : '').join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${cuerpo}</sheetData><pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/></worksheet>`;
  }
  const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF666666"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF999999"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>
</styleSheet>`;

  const fechaTxt = f => { if (!f) return ''; const [y, m, d] = f.split('-'); return `${d}-${m}-${y}`; };
  const n = k => k + (k === 1 ? ' alumno' : ' alumnos');

  // Agrupa a los alumnos por curso y paralelo, cada uno con la sala donde rinde.
  // Orden de la lista: por apellido, como las nóminas de los cursos.
  S.listaPorParalelo = S.listaPorParalelo || function (ev, porId) {
    const sala = {};
    ev.resultado.salas.forEach(s => {
      const n = S.porCodigo && S.porCodigo[s.codigo] ? S.porCodigo[s.codigo].nombre : s.codigo;
      Object.values(s.asignacion).forEach(id => { sala[id] = 'Sala ' + n; });
    });
    // Quienes rinden aparte (inclusión) no aparecen en la lista ni en los totales.
    (ev.excluidos || []).forEach(id => { delete sala[id]; });
    (ev.resultado.sinPuesto || []).forEach(id => { if (!sala[id]) sala[id] = 'Sin puesto'; });
    const conApellido = a => {
      const ap = (a.apellidos || []).join(' ');
      if (ap && a.nombre.endsWith(ap) && a.nombre.length > ap.length) return ap + ', ' + a.nombre.slice(0, -ap.length).trim();
      return a.nombre;
    };
    const grupos = new Map();
    Object.keys(sala).forEach(id => {
      const a = porId[id]; if (!a) return;
      const k = a.curso + '|' + a.paralelo;
      if (!grupos.has(k)) grupos.set(k, { curso: a.curso, paralelo: a.paralelo, alumnos: [] });
      grupos.get(k).alumnos.push({ id, nombre: conApellido(a), sala: sala[id] });
    });
    const lista = [...grupos.values()].sort((x, y) => x.curso.localeCompare(y.curso, 'es') || x.paralelo.localeCompare(y.paralelo, 'es', { numeric: true }));
    lista.forEach(g => g.alumnos.sort((x, y) => x.nombre.localeCompare(y.nombre, 'es')));
    // Resumen: cuántos de cada paralelo van a cada sala.
    const resumen = new Map();
    lista.forEach(g => g.alumnos.forEach(x => {
      if (!resumen.has(x.sala)) resumen.set(x.sala, new Map());
      const r = resumen.get(x.sala), k = g.curso + ' · paralelo ' + g.paralelo;
      r.set(k, (r.get(k) || 0) + 1);
    }));
    const orden = s => (s.startsWith('Sala ') ? 0 : 1);
    const salas = [...resumen.keys()].sort((a, b) => orden(a) - orden(b) || a.localeCompare(b, 'es', { numeric: true }))
      .map(s => ({ sala: s, grupos: [...resumen.get(s).entries()].map(([g, n]) => ({ grupo: g, n })), total: [...resumen.get(s).values()].reduce((a, b) => a + b, 0) }));
    return { grupos: lista, salas, unCurso: new Set(lista.map(g => g.curso)).size === 1 };
  };

  function nombreHoja(t, usados) {
    let n = String(t).replace(/[\[\]:*?/\\]/g, '-').slice(0, 31) || 'Hoja';
    let k = 2; const base = n.slice(0, 28);
    while (usados.has(n.toLowerCase())) n = base + ' ' + k++;
    usados.add(n.toLowerCase());
    return n;
  }

  // presentes (opcional): Map id -> «Presente» | «Ausente» (asistencia de los ayudantes); agrega la columna «Asistencia».
  S.excelListas = function (ev, porId, presentes) {
    const hojas = [], usados = new Set();
    const cuando = `${fechaTxt(ev.fecha)} · ${ev.horaInicio}–${ev.horaTermino}`;
    const L = S.listaPorParalelo(ev, porId);
    L.grupos.forEach(g => {
      const nombre = (L.unCurso ? '' : g.curso + ' ') + 'Paralelo ' + g.paralelo;
      const filas = [[[ev.nombre, 1]], [[`${g.curso} · Paralelo ${g.paralelo} · ${cuando} · ${n(g.alumnos.length)}`, 3]], null, [['N°', 2], ['Alumno', 2], ['Sala', 2]].concat(presentes ? [['Asistencia', 2]] : [])];
      g.alumnos.forEach((x, i) => filas.push([i + 1, x.nombre, x.sala].concat(presentes ? [x.sala.startsWith('Sala ') ? (presentes.has(x.id) ? 'Presente' : 'Ausente') : ''] : [])));
      hojas.push([nombreHoja((L.unCurso ? '' : g.curso + ' ') + 'P' + g.paralelo, usados), hoja(filas, presentes ? [6, 46, 16, 13] : [6, 46, 16])]);
    });
    if (L.salas.length) {
      const filas = [[[ev.nombre, 1]], [['Resumen por sala · ' + cuando, 3]], null, [['Sala', 2], ['Curso y paralelo', 2], ['Alumnos', 2]]];
      L.salas.forEach(s => s.grupos.forEach(g => filas.push([s.sala, g.grupo, g.n])));
      hojas.push([nombreHoja('Resumen por sala', usados), hoja(filas, [16, 30, 10])]);
    }

    return libro(hojas);
  };

  // Una tabla cualquiera en una hoja: { nombre, titulo, detalle, columnas: [texto], filas: [[...]], anchos }.
  S.excelTabla = t => libro([[nombreHoja(t.nombre, new Set()), hoja([[[t.titulo, 1]], [[t.detalle || '', 3]], null, t.columnas.map(c => [c, 2])].concat(t.filas), t.anchos)]]);

  function libro(hojas) {
    const archivos = [
      ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${hojas.map((h, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${hojas.map((h, i) => `<sheet name="${x(h[0])}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas.map((h, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', ESTILOS]
    ].concat(hojas.map((h, i) => [`xl/worksheets/sheet${i + 1}.xml`, h[1]]));
    return zip(archivos);
  }

  S.descargarExcel = function (blob, nombre) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = nombre.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim() + '.xlsx';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
})();
