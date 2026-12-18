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
  S.geometria = function (m, gapFila) {
    const sala = m.sala;
    const gf = gapFila == null ? G.gapFila : gapFila;
    const sep = sala.separacion === 'espacio' ? G.espacio : G.pasillo;
    const secX = [];
    let x = 0;
    sala.secciones.forEach((sec, i) => { secX.push(x); x += anchoSec(sec) + (i < sala.secciones.length - 1 ? sep : 0); });
    const ancho = x;
    const filaY = f => (f - 1) * (G.alto + gf);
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
    // Proyectando, las filas van más juntas: la silla crece y el nombre se lee mejor.
    const g = S.geometria(m, extras.compacto ? 0.26 : null);
    const off = { x: G.etiqueta, y: G.pizarra + G.cabecera - g.minY };
    // Puerta de la sala (opcional): una marca en la esquina que corresponde, mirando hacia la pizarra.
    const puerta = extras.puerta || '', pDer = /der$/.test(puerta), pAtras = /^at/.test(puerta);
    const W = g.ancho + G.etiqueta + 0.2, H = off.y + g.alto + 0.3 + (puerta && pAtras ? 0.8 : 0);
    const disponible = Math.max(320, (extras.ancho || cont.clientWidth) - 8);
    let U = Math.min(extras.maxU || 48, disponible / (g.ancho + G.etiqueta + 0.4));
    if (extras.maxAlto) U = Math.min(U, extras.maxAlto / H);
    U = Math.max(extras.lectura ? 14 : 24, U);
    // Sala angosta en pantalla ancha: si el alto limita, las sillas se ensanchan (hasta «estirar» veces)
    // para usar el ancho libre. Las salas en arco se estiran menos, para no deformar la curva.
    const tope = extras.estirar ? (m.sala.secciones.some(x => x.arco) ? Math.min(1.5, extras.estirar) : extras.estirar) : 1;
    const sx = Math.max(1, Math.min(tope, (disponible / U - G.etiqueta - 0.4) / g.ancho));
    const px = v => (v * U).toFixed(1) + 'px';
    const X = v => ((G.etiqueta + v * sx) * U).toFixed(1) + 'px';   // posición horizontal dentro de la sala
    const WX = v => (v * sx * U).toFixed(1) + 'px';                  // ancho horizontal dentro de la sala
    const Wtot = G.etiqueta + g.ancho * sx + 0.2;
    const lect = !!extras.lectura;
    const h = [];
    h.push(`<div class="plano${sx > 1.05 ? ' ancho' : ''}" style="width:${px(Wtot)};height:${px(H)};--u:${U.toFixed(1)}px;--ux:${(U * sx).toFixed(1)}px">`);
    // Pizarra delgada (máx. 30 px), centrada en su franja para que no quede un hueco bajo ella.
    const altoPiz = Math.min(0.62, 30 / U), franja = G.pizarra - 0.05;
    const anchoP = Math.min(2, g.ancho * 0.3), corta = puerta && !pAtras ? anchoP + 0.25 : 0;
    h.push(`<div class="pizarra" style="left:${X(puerta && !pAtras && !pDer ? corta : 0)};width:${WX(g.ancho - corta)};top:${px(Math.max(0, (franja - altoPiz) / 2))};height:${px(altoPiz)}">Pizarra</div>`);

    if (puerta) {
      const altoP = Math.min(0.62, 30 / U), yP = pAtras ? off.y + g.alto + 0.2 : Math.max(0, (franja - altoP) / 2);
      h.push(`<div class="puerta" style="left:${X(pDer ? g.ancho - anchoP : 0)};top:${px(yP)};width:${WX(anchoP)};height:${px(altoP)}" title="Puerta de la sala">Puerta</div>`);
    }

    // Cabecera de columnas (clic = bloquear la columna).
    const opc = extras.opciones;
    if (!m.sala.secciones.some(s => s.arco)) {
      g.columnas.forEach(c => {
        const bloq = opc && opc.columnas.has(c.clave);
        const txt = m.individual ? (c.si + 1) : c.c;
        const est = `left:${X(c.x)};top:${px(G.pizarra - 0.05)};width:${WX(1)};height:${px(G.cabecera - 0.25)}`;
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
      if (lect && mu.tipo === 'individual') return;
      const p0 = g.pos[mu.ids[0]], p1 = g.pos[mu.ids[mu.ids.length - 1]];
      const pad = 0.09;
      const rot = p0.ang ? `transform:rotate(${p0.ang.toFixed(2)}deg);` : '';
      h.push(`<div class="mueble ${mu.tipo}" style="left:${X(p0.x - pad)};top:${px(off.y + p0.y - pad)};width:${WX(p1.x - p0.x + 1 + 2 * pad)};height:${px(G.alto + 2 * pad)};${rot}"></div>`);
    });

    // Puestos.
    m.asientos.forEach(a => {
      const p = g.pos[a.id], e = ev.porId[a.id];
      const n = extras.orden && extras.orden.get(a.id);
      const et = extras.etiquetas && extras.etiquetas.get(a.id);
      const cls = ['puesto'];
      if (et) {
        const rotE = p.ang ? `transform:rotate(${p.ang.toFixed(2)}deg);` : '';
        h.push(`<button type="button" class="puesto nombre${et.clase ? ' ' + et.clase : ''}" data-id="${a.id}" title="${esc(et.titulo || '')}" style="left:${X(p.x)};top:${px(off.y + p.y)};width:${WX(1)};height:${px(G.alto)};--c:${et.color || 'var(--ocupado)'};${rotE}"><span class="l1">${esc(et.l1)}</span><span class="l2">${esc(et.l2 || '')}</span>${et.l3 ? `<span class="l3">${esc(et.l3)}</span>` : ''}</button>`);
        return;
      }
      if (lect) {   // vista de lectura: las sillas sin alumno solo se ven como libres
        const rotL = p.ang ? `transform:rotate(${p.ang.toFixed(2)}deg);` : '';
        h.push(`<div class="puesto vacio" style="left:${X(p.x)};top:${px(off.y + p.y)};width:${WX(1)};height:${px(G.alto)};${rotL}"></div>`);
        return;
      }
      if (!e.disponible) cls.push('bloq', 'm-' + e.motivo);
      if (e.forzado) cls.push('forzado');
      if (n) cls.push('ocupado');
      const rot = p.ang ? `transform:rotate(${p.ang.toFixed(2)}deg);` : '';
      const motivoTxt = { patron: 'fuera del patrón', fila: 'fila por medio', pared: 'columna de la pared', manual: 'bloqueado a mano' }[e.motivo] || 'disponible';
      const sec = m.sala.secciones[a.si];
      const titulo = `Fila ${a.fila} · ${sec.nombre}, silla ${a.col} · ${motivoTxt}${n ? ' · se ocupa en el lugar ' + n : ''}`;
      h.push(`<button type="button" class="${cls.join(' ')}" data-id="${a.id}" title="${esc(titulo)}" aria-label="${esc(titulo)}" style="left:${X(p.x)};top:${px(off.y + p.y)};width:${WX(1)};height:${px(G.alto)};${rot}">${n ? '<b>' + n + '</b>' : ''}</button>`);
    });
    h.push('</div>');
    cont.innerHTML = h.join('');
    if (extras.etiquetas) S.ajustarNombres(cont, extras.sinTercera);
  };

  // Ajusta la letra de los nombres para que quepan, con un tamaño parejo en toda la sala:
  // cada línea (nombre, apellido, curso) usa una sola medida, la que necesita el nombre más largo,
  // sin bajar de 72 % del tamaño base. Solo los casos extremos se achican por su cuenta.
  // En sillas chicas (o si se pide) se omite la tercera línea: el color y la leyenda la reemplazan.
  S.ajustarNombres = function (cont, sinTercera) {
    const plano = cont.querySelector('.plano');
    if (plano && (sinTercera || parseFloat(plano.style.getPropertyValue('--u')) < 56)) cont.querySelectorAll('.puesto.nombre .l3').forEach(x => x.remove());
    const spans = [...cont.querySelectorAll('.puesto.nombre span')];
    spans.forEach(sp => { sp.style.fontSize = ''; });
    // Medir todo primero (una sola pasada de lectura), después escribir.
    const med = spans.map(sp => ({ sp, cls: sp.className, sw: sp.scrollWidth, cw: sp.clientWidth, f: parseFloat(getComputedStyle(sp).fontSize) }));
    const k = {};
    med.forEach(m => { if (m.cw > 0 && m.sw > 0) { const r = Math.min(1, m.cw / m.sw * 0.96); k[m.cls] = Math.min(k[m.cls] == null ? 1 : k[m.cls], r); } });
    Object.keys(k).forEach(c => { k[c] = Math.max(0.72, k[c]); });
    // El apellido nunca queda más grande que el nombre.
    const base = c => { const m = med.find(x => x.cls === c); return m ? m.f : 0; };
    const fl1 = base('l1') * (k.l1 || 1);
    med.forEach(m => {
      let size = m.f * (k[m.cls] || 1);
      if (m.cls === 'l2' && fl1) size = Math.min(size, fl1 * 0.92);
      const necesita = m.sw > 0 ? m.f * m.cw / m.sw * 0.96 : size;
      if (necesita < size) size = Math.max(7, necesita);
      if (Math.abs(size - m.f) > 0.2) m.sp.style.fontSize = size.toFixed(1) + 'px';
    });
  };

  // Código del link del ayudante en dos grupos (HTG48-V8DBW): se lee y se dicta mejor.
  // El guion es solo para mostrar: al leerlo se quitan todos los signos.
  S.codigoLegible = c => { c = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); const m = Math.ceil(c.length / 2); return c.length > 6 ? c.slice(0, m) + '-' + c.slice(m) : c; };
})();
