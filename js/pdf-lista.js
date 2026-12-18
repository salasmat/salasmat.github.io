/* =====================================================================
   Lista de alumnos por paralelo, con la sala de cada uno, en PDF.
   Sobria a propósito: tipografía Helvetica, tablas con líneas finas.
   El PDF se arma aquí mismo, sin bibliotecas externas ni internet.
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Salas = window.Salas || {};

  // ---------- escritor mínimo de PDF (texto y líneas, A4 vertical) ----------
  const ANCHO = 595.28, ALTO = 841.89;
  // Anchos de Helvetica (AFM estándar), caracteres 32 a 126, en milésimas de em.
  const HELV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
    1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
    333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
  const base = ch => ch.normalize('NFD').charAt(0);
  function ancho(txt, size, negrita) {
    let w = 0;
    for (const ch of String(txt)) { const c = base(ch).charCodeAt(0); w += (c >= 32 && c <= 126 ? HELV[c - 32] : 556); }
    return w / 1000 * size * (negrita ? 1.07 : 1);
  }
  function recortar(txt, size, negrita, max) {
    txt = String(txt);
    if (ancho(txt, size, negrita) <= max) return txt;
    while (txt.length > 1 && ancho(txt + '…', size, negrita) > max) txt = txt.slice(0, -1);
    return txt.trimEnd() + '…';
  }
  // Texto a bytes WinAnsi: los acentos y la ñ del español existen tal cual (Latin-1).
  const ESPECIALES = { '–': 0x96, '—': 0x97, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95 };
  function cadena(txt) {
    let out = '';
    for (const ch of String(txt)) {
      let c = ESPECIALES[ch] || ch.charCodeAt(0);
      if (c > 255) c = 63;   // «?» para lo que no existe en la fuente
      const s = String.fromCharCode(c);
      out += (s === '(' || s === ')' || s === '\\') ? '\\' + s : s;
    }
    return '(' + out + ')';
  }

  function Pdf() { this.paginas = []; this.actual = null; }
  Pdf.prototype.pagina = function () { this.actual = []; this.paginas.push(this.actual); };
  Pdf.prototype.texto = function (x, y, txt, size, negrita, gris, alinear) {
    if (alinear === 'der') x -= ancho(txt, size, negrita);
    const g = gris == null ? 0 : gris;
    this.actual.push(`BT /${negrita ? 'F2' : 'F1'} ${size} Tf ${g} g ${x.toFixed(2)} ${(ALTO - y).toFixed(2)} Td ${cadena(txt)} Tj ET`);
  };
  Pdf.prototype.linea = function (x1, y1, x2, y2, grosor, gris) {
    this.actual.push(`${gris == null ? 0 : gris} G ${grosor || 0.5} w ${x1.toFixed(2)} ${(ALTO - y1).toFixed(2)} m ${x2.toFixed(2)} ${(ALTO - y2).toFixed(2)} l S`);
  };
  Pdf.prototype.bytes = function (titulo) {
    const objs = [];
    const add = s => { objs.push(s); return objs.length; };
    const catalogo = add(null), paginas = add(null);
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const kids = this.paginas.map(ops => {
      const cont = ops.join('\n');
      const c = add(`<< /Length ${cont.length} >>\nstream\n${cont}\nendstream`);
      return add(`<< /Type /Page /Parent ${paginas} 0 R /MediaBox [0 0 ${ANCHO} ${ALTO}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`);
    });
    objs[catalogo - 1] = `<< /Type /Catalog /Pages ${paginas} 0 R >>`;
    objs[paginas - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
    const info = add(`<< /Title ${cadena(titulo || '')} /Producer (Salas USM) >>`);
    let s = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
    const offs = [];
    objs.forEach((o, i) => { offs.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = s.length;
    s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    s += `trailer\n<< /Size ${objs.length + 1} /Root ${catalogo} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF`;
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xFF;
    return b;
  };

  // ---------- la lista ----------
  const fechaTxt = f => { if (!f) return ''; const [y, m, d] = f.split('-'); return `${d}-${m}-${y}`; };


  // Agrupa a los alumnos por curso y paralelo, cada uno con la sala donde rinde.
  // Orden de la lista: por apellido, como las nóminas de los cursos.
  S.listaPorParalelo = S.listaPorParalelo || function (ev, porId) {
    const sala = {};
    ev.resultado.salas.forEach(s => {
      const n = S.porCodigo && S.porCodigo[s.codigo] ? S.porCodigo[s.codigo].nombre : s.codigo;
      Object.values(s.asignacion).forEach(id => { sala[id] = 'Sala ' + n; });
    });
    (ev.excluidos || []).forEach(id => { if (!sala[id]) sala[id] = 'Otro lugar'; });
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
    const orden = s => (s.startsWith('Sala ') ? 0 : s === 'Otro lugar' ? 1 : 2);
    const salas = [...resumen.keys()].sort((a, b) => orden(a) - orden(b) || a.localeCompare(b, 'es', { numeric: true }))
      .map(s => ({ sala: s, grupos: [...resumen.get(s).entries()].map(([g, n]) => ({ grupo: g, n })), total: [...resumen.get(s).values()].reduce((a, b) => a + b, 0) }));
    return { grupos: lista, salas, unCurso: new Set(lista.map(g => g.curso)).size === 1 };
  };

  /* ev: la evaluación (con resultado); porId: id de alumno -> alumno.
     Una sección por paralelo (cada profesor toma la de su paralelo) con N°,
     alumno y sala; al final, un resumen de cuántos van a cada sala.
     No lleva el puesto de cada alumno: la ubicación se ve en el link de los ayudantes. */
  S.pdfListas = function (ev, porId) {
    const pdf = new Pdf();
    const M = 48, DER = ANCHO - M, ABAJO = ALTO - 56;
    const COL = { n: M, nombre: M + 30, sala: DER - 130 };
    const titulo = ev.nombre;
    const cuando = `${fechaTxt(ev.fecha)} · ${ev.horaInicio}–${ev.horaTermino}`;
    const L = S.listaPorParalelo(ev, porId);
    let y = 0;

    function encabezado(grande, sub) {
      pdf.pagina();
      pdf.texto(M, 54, 'Departamento de Matemática · Campus Vitacura', 8.5, false, 0.4);
      pdf.texto(M, 74, recortar(titulo, 11, false, DER - M), 11, false, 0.25);
      pdf.texto(M, 98, recortar(grande, 18, true, DER - M), 18, true);
      pdf.texto(M, 116, sub, 10, false, 0.25);
      pdf.linea(M, 126, DER, 126, 0.8, 0);
      y = 146;
    }
    function cabeceraTabla(col3) {
      pdf.texto(COL.n, y, 'N°', 8, true, 0.35);
      pdf.texto(COL.nombre, y, 'ALUMNO', 8, true, 0.35);
      pdf.texto(COL.sala, y, col3, 8, true, 0.35);
      y += 6; pdf.linea(M, y, DER, y, 0.5, 0.55); y += 13;
    }

    L.grupos.forEach(g => {
      const grande = (L.unCurso ? '' : g.curso + ' · ') + 'Paralelo ' + g.paralelo;
      const sub = `${L.unCurso ? g.curso + ' · ' : ''}${cuando} · ${g.alumnos.length} alumno${g.alumnos.length === 1 ? '' : 's'}`;
      encabezado(grande, sub); cabeceraTabla('SALA');
      g.alumnos.forEach((x, i) => {
        if (y + 16 > ABAJO) { encabezado(grande + ' (continuación)', sub); cabeceraTabla('SALA'); }
        pdf.texto(COL.n + 14, y, String(i + 1), 9.5, false, 0.35, 'der');
        pdf.texto(COL.nombre, y, recortar(x.nombre, 10, false, COL.sala - COL.nombre - 12), 10);
        pdf.texto(COL.sala, y, x.sala, 10, x.sala.startsWith('Sala'));
        y += 5; pdf.linea(M, y, DER, y, 0.3, 0.82); y += 11.5;
      });
    });

    // Resumen por sala (sin nombres).
    if (L.salas.length) {
      encabezado('Resumen por sala', cuando);
      L.salas.forEach(s => {
        if (y + 22 + s.grupos.length * 16 > ABAJO) encabezado('Resumen por sala (continuación)', cuando);
        pdf.texto(M, y, s.sala, 11.5, true);
        pdf.texto(DER, y, s.total + ' alumno' + (s.total === 1 ? '' : 's'), 10, false, 0.25, 'der');
        y += 6; pdf.linea(M, y, DER, y, 0.5, 0.55); y += 14;
        s.grupos.forEach(g => {
          pdf.texto(M + 14, y, g.grupo, 10);
          pdf.texto(DER, y, String(g.n), 10, false, 0, 'der');
          y += 16;
        });
        y += 8;
      });
    }

    // Pie de página: página n de N.
    pdf.paginas.forEach((ops, i) => {
      pdf.actual = ops;
      pdf.linea(M, ALTO - 40, DER, ALTO - 40, 0.3, 0.7);
      pdf.texto(M, ALTO - 28, recortar(titulo, 8, false, 300), 8, false, 0.45);
      pdf.texto(DER, ALTO - 28, `Página ${i + 1} de ${pdf.paginas.length}`, 8, false, 0.45, 'der');
    });
    return new Blob([pdf.bytes(titulo)], { type: 'application/pdf' });
  };

  // Descarga el archivo con un nombre legible.
  S.descargarPdf = function (blob, nombre) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = nombre.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim() + '.pdf';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
})();
