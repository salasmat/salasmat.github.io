/* =====================================================================
   Dibujo de salas: un solo dibujador para todas las salas del catálogo.
   Calcula la posición de cada puesto (en «unidades» = ancho de una silla)
   y la pinta con posiciones absolutas, escalada al ancho disponible.
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Salas = window.Salas || {};

  const G = {
    pasillo: 1.3,      // ancho del pasillo entre secciones
    espacio: 0.55,     // separación entre columnas de pupitres individuales
    gap: 0.1,          // entre sillas de un mismo mueble
    gapMesa: 0.5,      // entre mesas de 2
    alto: 0.86,        // alto de una silla
    gapFila: 0.5,      // entre filas
    etiqueta: 1.3,     // columna de números de fila
    cabecera: 0.95,    // fila de números de columna
    pizarra: 1.5       // alto de la pizarra más su margen
  };

  function colX(sec, c) {
    if (sec.mueble === 'mesa') {
      const par = Math.floor((c - 1) / 2), dentro = (c - 1) % 2;
      return par * (2 + G.gap + G.gapMesa) + dentro * (1 + G.gap);
    }
    return (c - 1) * (1 + G.gap);
  }
  const anchoSec = sec => colX(sec, sec.ancho) + 1;

  // Geometría completa de una sala, en unidades.
  S.geometria = function (m) {
    const sala = m.sala;
    const sep = sala.separacion === 'espacio' ? G.espacio : G.pasillo;
    const secX = [];
    let x = 0;
    sala.secciones.forEach((sec, i) => { secX.push(x); x += anchoSec(sec) + (i < sala.secciones.length - 1 ? sep : 0); });
    const ancho = x;
    const filaY = f => (f - 1) * (G.alto + G.gapFila);
    const pos = {};
    m.asientos.forEach(a => {
      const sec = sala.secciones[a.si];
      const px = secX[a.si] + colX(sec, a.col);
      let dy = 0, ang = 0;
      if (sec.arco) {
        const half = anchoSec(sec) / 2, cx = secX[a.si] + half;
        const t = (px + 0.5 - cx) / half;
        dy = -1.1 * t * t;
        ang = Math.atan(-2.2 * t / half) * 180 / Math.PI;
      }
      pos[a.id] = { x: px, y: filaY(a.fila) + dy, ang };
    });
    // Muebles: tramos de sillas contiguas (pupitres unidos), pares (mesas) o sillas sueltas.
    const muebles = [];
    for (let f = 1; f <= m.nFilas; f++) {
      sala.secciones.forEach((sec, si) => {
        const cols = m.asientos.filter(a => a.fila === f && a.si === si).map(a => a.col);
        if (!cols.length) return;
        if (sec.arco || sec.mueble === 'individual') {
          cols.forEach(c => muebles.push({ ids: [f + '-' + sec.id + '-' + c], tipo: sec.mueble }));
          return;
        }
        let tramo = [cols[0]];
        const cierra = () => muebles.push({ ids: tramo.map(c => f + '-' + sec.id + '-' + c), tipo: sec.mueble });
        for (let i = 1; i < cols.length; i++) {
          const c = cols[i], p = cols[i - 1];
          const junta = c === p + 1 && !(sec.mueble === 'mesa' && (c - 1) % 2 === 0);
          if (junta) tramo.push(c); else { cierra(); tramo = [c]; }
        }
        cierra();
      });
    }
    // Columnas para la cabecera: cada sección:columna con su x.
    const columnas = [];
    sala.secciones.forEach((sec, si) => {
      const presentes = new Set(m.asientos.filter(a => a.si === si).map(a => a.col));
      for (let c = 1; c <= sec.ancho; c++) if (presentes.has(c)) columnas.push({ clave: sec.id + ':' + c, x: secX[si] + colX(sec, c), sec, c, si });
    });
    const minY = Math.min(0, ...Object.values(pos).map(p => p.y));
    return { ancho, alto: filaY(m.nFilas) + G.alto, pos, muebles, columnas, secX, filaY, minY };
  };

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Colores por curso y paralelo (los mismos en el asistente y en el link del ayudante).
  // Tonos de luminosidad pareja, distinguibles entre sí y del azul de foco.
  S.PALETA = ['#2f62b5', '#c27616', '#1d8676', '#8c3f90', '#6a7e1c', '#b8432f', '#4b5d78', '#178fb2', '#8a5a2b', '#6150c0'];

  // Pinta la sala.
  // extras: { orden: Map id->número de llenado, opciones, etiquetas: Map id->{l1,l2,l3,color,clase,titulo},
  //           maxU: tope del tamaño de silla en px, ancho: ancho fijo en px (impresión),
  //           maxAlto: alto máximo en px (proyección), lectura: sin clics de bloqueo }
  S.dibujar = function (cont, m, ev, extras) {
    extras = extras || {};
    const g = S.geometria(m);
    const off = { x: G.etiqueta, y: G.pizarra + G.cabecera - g.minY };
    const W = g.ancho + G.etiqueta + 0.2, H = off.y + g.alto + 0.3;
    const disponible = Math.max(320, (extras.ancho || cont.clientWidth) - 8);
    let U = Math.min(extras.maxU || 48, disponible / (g.ancho + G.etiqueta + 0.4));
    if (extras.maxAlto) U = Math.min(U, extras.maxAlto / H);
    U = Math.max(extras.lectura ? 14 : 24, U);
    const px = v => (v * U).toFixed(1) + 'px';
    const lect = !!extras.lectura;
    const h = [];
    h.push(`<div class="plano" style="width:${px(W)};height:${px(H)};--u:${U.toFixed(1)}px">`);
    // Pizarra delgada (máx. 30 px), centrada en su franja para que no quede un hueco bajo ella.
    const altoPiz = Math.min(0.62, 30 / U), franja = G.pizarra - 0.05;
    h.push(`<div class="pizarra" style="left:${px(off.x)};width:${px(g.ancho)};top:${px(Math.max(0, (franja - altoPiz) / 2))};height:${px(altoPiz)}">Pizarra</div>`);

    // Cabecera de columnas (clic = bloquear la columna).
    const opc = extras.opciones;
    if (!m.sala.secciones.some(s => s.arco)) {
      g.columnas.forEach(c => {
        const bloq = opc && opc.columnas.has(c.clave);
        const txt = m.individual ? (c.si + 1) : c.c;
        const est = `left:${px(off.x + c.x)};top:${px(G.pizarra - 0.05)};width:${px(1)};height:${px(G.cabecera - 0.25)}`;
        if (lect) h.push(`<div class="cab lect" style="${est}">${txt}</div>`);
        else h.push(`<button type="button" class="cab${bloq ? ' on' : ''}" data-col="${c.clave}" title="${esc(c.sec.nombre)}, columna ${c.c}: clic para bloquear o desbloquear" style="${est}">${txt}</button>`);
      });
    }

    // Números de fila (clic = bloquear la fila).
    for (let f = 1; f <= m.nFilas; f++) {
      const bloq = opc && opc.filas.has(f);
      const est = `left:0;top:${px(off.y + g.filaY(f))};width:${px(G.etiqueta - 0.35)};height:${px(G.alto)}`;
      if (lect) h.push(`<div class="nfila lect" style="${est}">${f}</div>`);
      else h.push(`<button type="button" class="nfila${bloq ? ' on' : ''}" data-fila="${f}" title="Fila ${f}: clic para bloquear o desbloquear" style="${est}">${f}</button>`);
    }

    // Muebles.
    g.muebles.forEach(mu => {
      const p0 = g.pos[mu.ids[0]], p1 = g.pos[mu.ids[mu.ids.length - 1]];
      const pad = 0.09;
      const rot = p0.ang ? `transform:rotate(${p0.ang.toFixed(2)}deg);` : '';
      h.push(`<div class="mueble ${mu.tipo}" style="left:${px(off.x + p0.x - pad)};top:${px(off.y + p0.y - pad)};width:${px(p1.x - p0.x + 1 + 2 * pad)};height:${px(G.alto + 2 * pad)};${rot}"></div>`);
    });

    // Puestos.
    m.asientos.forEach(a => {
      const p = g.pos[a.id], e = ev.porId[a.id];
      const n = extras.orden && extras.orden.get(a.id);
      const et = extras.etiquetas && extras.etiquetas.get(a.id);
      const cls = ['puesto'];
      if (et) {
        const rotE = p.ang ? `transform:rotate(${p.ang.toFixed(2)}deg);` : '';
        h.push(`<button type="button" class="puesto nombre${et.clase ? ' ' + et.clase : ''}" data-id="${a.id}" title="${esc(et.titulo || '')}" style="left:${px(off.x + p.x)};top:${px(off.y + p.y)};width:${px(1)};height:${px(G.alto)};--c:${et.color || 'var(--ocupado)'};${rotE}"><span class="l1">${esc(et.l1)}</span><span class="l2">${esc(et.l2 || '')}</span>${et.l3 ? `<span class="l3">${esc(et.l3)}</span>` : ''}</button>`);
        return;
      }
      if (lect) {   // vista de lectura: las sillas sin alumno solo se ven como libres
        const rotL = p.ang ? `transform:rotate(${p.ang.toFixed(2)}deg);` : '';
        h.push(`<div class="puesto vacio" style="left:${px(off.x + p.x)};top:${px(off.y + p.y)};width:${px(1)};height:${px(G.alto)};${rotL}"></div>`);
        return;
      }
      if (!e.disponible) cls.push('bloq', 'm-' + e.motivo);
      if (e.forzado) cls.push('forzado');
      if (n) cls.push('ocupado');
      const rot = p.ang ? `transform:rotate(${p.ang.toFixed(2)}deg);` : '';
      const motivoTxt = { patron: 'fuera del patrón', fila: 'fila por medio', pared: 'columna de la pared', manual: 'bloqueado a mano' }[e.motivo] || 'disponible';
      const sec = m.sala.secciones[a.si];
      const titulo = `Fila ${a.fila} · ${sec.nombre}, silla ${a.col} · ${motivoTxt}${n ? ' · se ocupa en el lugar ' + n : ''}`;
      h.push(`<button type="button" class="${cls.join(' ')}" data-id="${a.id}" title="${esc(titulo)}" aria-label="${esc(titulo)}" style="left:${px(off.x + p.x)};top:${px(off.y + p.y)};width:${px(1)};height:${px(G.alto)};${rot}">${n ? '<b>' + n + '</b>' : ''}</button>`);
    });
    h.push('</div>');
    cont.innerHTML = h.join('');
    if (extras.etiquetas) S.ajustarNombres(cont, extras.sinTercera);
  };

  // Achica la letra de los nombres que no caben en su silla (mide todo y después escribe).
  // En sillas chicas (o si se pide) se omite la tercera línea: el color y la leyenda la reemplazan.
  S.ajustarNombres = function (cont, sinTercera) {
    const plano = cont.querySelector('.plano');
    if (plano && (sinTercera || parseFloat(plano.style.getPropertyValue('--u')) < 56)) cont.querySelectorAll('.puesto.nombre .l3').forEach(x => x.remove());
    const spans = [...cont.querySelectorAll('.puesto.nombre span')];
    spans.forEach(sp => { sp.style.fontSize = ''; });
    const medidas = spans.map(sp => [sp, sp.scrollWidth, sp.clientWidth, parseFloat(getComputedStyle(sp).fontSize)]);
    medidas.forEach(([sp, sw, cw, f]) => { if (sw > cw + 0.5 && cw > 0) sp.style.fontSize = Math.max(7, f * cw / sw * 0.96).toFixed(1) + 'px'; });
  };
})();
