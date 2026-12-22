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

  // Hoja A4 vertical por defecto; apaisada con Pdf(ALTO, ANCHO).
  function Pdf(w, h) { this.paginas = []; this.actual = null; this.w = w || ANCHO; this.h = h || ALTO; }
  Pdf.prototype.pagina = function () { this.actual = []; this.paginas.push(this.actual); };
  Pdf.prototype.texto = function (x, y, txt, size, negrita, gris, alinear) {
    if (alinear === 'der') x -= ancho(txt, size, negrita);
    else if (alinear === 'centro') x -= ancho(txt, size, negrita) / 2;
    const g = gris == null ? 0 : gris;
    this.actual.push(`BT /${negrita ? 'F2' : 'F1'} ${size} Tf ${g} g ${x.toFixed(2)} ${(this.h - y).toFixed(2)} Td ${cadena(txt)} Tj ET`);
  };
  // Rectángulo (x, y = esquina de arriba a la izquierda). relleno: gris de fondo o null.
  Pdf.prototype.rect = function (x, y, w, h, grosor, gris, relleno) {
    const r = `${x.toFixed(2)} ${(this.h - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re`;
    if (relleno != null) this.actual.push(`${relleno} g ${r} f`);
    if (grosor) this.actual.push(`${gris == null ? 0 : gris} G ${grosor} w ${r} S`);
  };
  Pdf.prototype.linea = function (x1, y1, x2, y2, grosor, gris) {
    this.actual.push(`${gris == null ? 0 : gris} G ${grosor || 0.5} w ${x1.toFixed(2)} ${(this.h - y1).toFixed(2)} m ${x2.toFixed(2)} ${(this.h - y2).toFixed(2)} l S`);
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
      return add(`<< /Type /Page /Parent ${paginas} 0 R /MediaBox [0 0 ${this.w} ${this.h}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`);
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

  /* ---------- plano para firmar ----------
     Una hoja apaisada por sala con el plano visto desde la pizarra: en cada puesto
     ocupado, el nombre del alumno y una línea para que firme. Solo se dibujan las
     filas y columnas que tienen alumnos (con fila por medio no quedan huecos).
     Si la sala no cabe con casillas cómodas, se parte por sector y por filas. */
  function partirNombre(txt, size, max) {
    const pal = String(txt).split(/\s+/).filter(Boolean), lineas = [];
    let l = '';
    pal.forEach(p => { const t = l ? l + ' ' + p : p; if (!l || ancho(t, size, true) <= max) l = t; else { lineas.push(l); l = p; } });
    if (l) lineas.push(l);
    if (lineas.length > 2) lineas.splice(1, lineas.length - 1, lineas.slice(1).join(' '));
    return lineas.map(x => recortar(x, size, true, max));
  }
  S.pdfPlanoFirmas = function (ev, porId) {
    const W = ALTO, H = ANCHO;                // A4 apaisado
    const pdf = new Pdf(W, H);
    const M = 30, ROT = 46, TOP = 96, BAJO = H - 36;
    const MIN_W = 118, MAX_W = 200, MIN_H = 64, MAX_H = 92, PASILLO = 16;
    const cuando = `${fechaTxt(ev.fecha)} · ${ev.horaInicio}–${ev.horaTermino}`;
    ev.resultado.salas.forEach(rs => {
      const m = S.modelo(rs.codigo), g = S.geometria(m), sala = m.sala;
      const ocup = Object.keys(rs.asignacion).filter(pid => porId[rs.asignacion[pid]] && m.porId[pid]);
      if (!ocup.length) return;
      // Columnas con alumnos (sección:columna), de izquierda a derecha; filas con alumnos.
      const cols = [...new Map(ocup.map(pid => { const a = m.porId[pid]; return [a.si + ':' + a.col, { k: a.si + ':' + a.col, si: a.si, x: g.pos[pid].x }]; })).values()]
        .sort((a, b) => a.x - b.x || a.si - b.si);
      const filas = [...new Set(ocup.map(pid => m.porId[pid].fila))].sort((a, b) => a - b);
      const conPasillo = sala.separacion === 'pasillo';
      // Trozos de columnas que caben en el ancho: primero por sector, después parejos.
      const anchoUtil = W - M * 2 - ROT;
      const caben = Math.max(1, Math.floor(anchoUtil / MIN_W));
      const trozos = [];
      const porSec = conPasillo ? [...new Set(cols.map(c => c.si))].map(si => cols.filter(c => c.si === si)) : [cols];
      let actual = [];
      const anchoDe = l => l.length * MIN_W + (conPasillo ? (new Set(l.map(c => c.si)).size - 1) * PASILLO : 0);
      porSec.forEach(sec => {
        if (actual.length && anchoDe(actual.concat(sec)) <= anchoUtil) { actual = actual.concat(sec); return; }
        if (actual.length) trozos.push(actual);
        if (sec.length <= caben) { actual = sec; return; }
        const n = Math.ceil(sec.length / caben), t = Math.ceil(sec.length / n);
        for (let i = 0; i < sec.length; i += t) trozos.push(sec.slice(i, i + t));
        actual = [];
      });
      if (actual.length) trozos.push(actual);
      const filasPag = Math.max(1, Math.floor((BAJO - TOP - 30) / MIN_H));
      const nPagFil = Math.ceil(filas.length / filasPag), porPag = Math.ceil(filas.length / nPagFil);
      const nombre = 'Sala ' + sala.nombre;
      trozos.forEach((tc, ti) => {
        for (let fi = 0; fi < filas.length; fi += porPag) {
          const fs = filas.slice(fi, fi + porPag);
          const enPag = ocup.filter(pid => fs.includes(m.porId[pid].fila) && tc.some(c => c.k === m.porId[pid].si + ':' + m.porId[pid].col));
          if (!enPag.length) continue;
          pdf.pagina();
          const secs = [...new Set(tc.map(c => c.si))];
          const parte = [trozos.length > 1 ? (secs.length === 1 && sala.secciones.length > 1 ? sala.secciones[secs[0]].nombre : 'Parte ' + (ti + 1) + ' de ' + trozos.length) : '',
            nPagFil > 1 ? (fs.length > 1 ? `filas ${fs[0]} a ${fs[fs.length - 1]}` : 'fila ' + fs[0]) : ''].filter(Boolean).join(' · ');
          pdf.texto(M, 30, 'Departamento de Matemática · Campus Vitacura', 8, false, 0.4);
          pdf.texto(M, 48, recortar(ev.nombre, 11, false, W - 2 * M - 200), 11, false, 0.25);
          pdf.texto(M, 72, nombre + (parte ? ' · ' + parte : ''), 18, true);
          pdf.texto(W - M, 48, cuando, 10, false, 0.25, 'der');
          pdf.texto(W - M, 72, 'Firma en tu puesto', 11, true, 0.25, 'der');
          // Pizarra
          const nG = secs.length - 1;
          const cw = Math.min(MAX_W, (anchoUtil - (conPasillo ? nG * PASILLO : 0)) / tc.length);
          const ch = Math.min(MAX_H, (BAJO - TOP - 30) / fs.length);
          const totalW = cw * tc.length + (conPasillo ? nG * PASILLO : 0);
          const x0 = M + ROT + (anchoUtil - totalW) / 2;
          pdf.rect(x0, TOP - 6, totalW, 14, 0, 0, 0.2);
          pdf.texto(x0 + totalW / 2, TOP + 4, 'PIZARRA', 7.5, true, 1, 'centro');
          const xDe = {};
          let x = x0, prevSi = null;
          tc.forEach(c => { if (conPasillo && prevSi != null && c.si !== prevSi) x += PASILLO; xDe[c.k] = x; x += cw; prevSi = c.si; });
          fs.forEach((f, ri) => {
            const y = TOP + 22 + ri * ch;
            pdf.texto(M + ROT - 8, y + ch / 2 + 3, 'Fila ' + f, 9, true, 0.35, 'der');
            tc.forEach(c => {
              const pid = ocup.find(p => m.porId[p].fila === f && m.porId[p].si + ':' + m.porId[p].col === c.k);
              const cx = xDe[c.k] + 3, cy = y + 3, w = cw - 6, h = ch - 6;
              if (!pid) return;
              const al = porId[rs.asignacion[pid]];
              pdf.rect(cx, cy, w, h, 0.7, 0.35);
              const size = w > 150 ? 10.5 : 9.5;
              const ls = partirNombre(al.nombre, size, w - 10);
              ls.forEach((l, i) => pdf.texto(cx + 5, cy + 13 + i * (size + 1.5), l, size, true));
              pdf.texto(cx + 5, cy + 13 + ls.length * (size + 1.5), al.curso + ' · ' + al.paralelo, 7, false, 0.45);
              pdf.linea(cx + 5, cy + h - 11, cx + w - 5, cy + h - 11, 0.6, 0.2);
              pdf.texto(cx + w / 2, cy + h - 3.5, 'firma', 6, false, 0.5, 'centro');
            });
          });
        }
      });
    });
    if (!pdf.paginas.length) pdf.pagina();
    pdf.paginas.forEach((ops, i) => {
      pdf.actual = ops;
      pdf.linea(M, H - 26, W - M, H - 26, 0.3, 0.7);
      pdf.texto(M, H - 14, recortar(ev.nombre, 8, false, 400), 8, false, 0.45);
      pdf.texto(W - M, H - 14, `Página ${i + 1} de ${pdf.paginas.length}`, 8, false, 0.45, 'der');
    });
    return new Blob([pdf.bytes('Plano para firmar · ' + ev.nombre)], { type: 'application/pdf' });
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
