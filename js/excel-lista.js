/* =====================================================================
   Lista del curso en Excel (.xlsx), con el mismo contenido que el PDF:
   una hoja por sala con N°, alumno, curso y paralelo (sin el puesto),
   más las hojas «Otro lugar» y «Sin puesto» si corresponde.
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
  const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, 'es');
  const n = k => k + (k === 1 ? " alumno" : " alumnos");
  const ordenCurso = (a, b) => a.curso.localeCompare(b.curso, 'es') || porNombre(a, b);

  function nombreHoja(t, usados) {
    let n = String(t).replace(/[\[\]:*?/\\]/g, '-').slice(0, 31) || 'Hoja';
    let k = 2; const base = n.slice(0, 28);
    while (usados.has(n.toLowerCase())) n = base + ' ' + k++;
    usados.add(n.toLowerCase());
    return n;
  }

  S.excelListas = function (ev, porId) {
    const hojas = [], usados = new Set();
    const cuando = `${fechaTxt(ev.fecha)} · ${ev.horaInicio}–${ev.horaTermino}`;
    const agregar = (titulo, sub, alumnos) => {
      const filas = [[[ev.nombre, 1]], [[sub, 3]], null, [['N°', 2], ['Alumno', 2], ['Curso', 2], ['Paralelo', 2]]];
      alumnos.forEach((a, i) => filas.push([i + 1, a.nombre, a.curso, /^\d+$/.test(a.paralelo) ? +a.paralelo : a.paralelo]));
      hojas.push([nombreHoja(titulo, usados), hoja(filas, [6, 44, 12, 10])]);
    };
    ev.resultado.salas.forEach(s => {
      const sala = S.porCodigo[s.codigo] ? S.porCodigo[s.codigo].nombre : s.codigo;
      const al = Object.values(s.asignacion).map(id => porId[id]).filter(Boolean).sort(ordenCurso);
      agregar('Sala ' + sala, `Sala ${sala} · ${cuando} · ${n(al.length)}`, al);
    });
    const aparte = (ev.excluidos || []).map(id => porId[id]).filter(Boolean).sort(porNombre);
    const sinPuesto = (ev.resultado.sinPuesto || []).map(id => porId[id]).filter(Boolean).sort(porNombre);
    if (aparte.length) agregar('Otro lugar', `Rinden en otro lugar · ${cuando} · ${n(aparte.length)}`, aparte);
    if (sinPuesto.length) agregar('Sin puesto', `Sin puesto asignado · ${cuando} · ${n(sinPuesto.length)}`, sinPuesto);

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
  };

  S.descargarExcel = function (blob, nombre) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = nombre.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim() + '.xlsx';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
})();
