/* Página del catálogo de salas (fase 1). */
(function () {
  'use strict';
  const S = window.Salas;
  const $ = s => document.querySelector(s);
  const OPC = {};      // opciones por sala (se mantienen al cambiar de sala)
  const SIM = {};      // simulación por sala: { n, modo }
  let ACTUAL = S.LISTA[0].codigo;

  const opcionesDe = c => OPC[c] || (OPC[c] = S.opcionesBase());
  const simDe = c => SIM[c] || (SIM[c] = { n: 0, modo: 'adelante' });
  const grupoNombre = id => (S.GRUPOS.find(g => g.id === id) || {}).nombre || '';

  // ---------- lista lateral ----------
  function pintarLista() {
    const sel = `<select aria-label="Elegir sala">${S.GRUPOS.map(g => `<optgroup label="${g.nombre}">` +
      S.LISTA.filter(s => s.grupo === g.id).map(s => `<option value="${s.codigo}"${s.codigo === ACTUAL ? ' selected' : ''}>${s.nombre} · ${s.capacidad}</option>`).join('') + '</optgroup>').join('')}</select>`;
    $('#lista').innerHTML = sel + S.GRUPOS.map(g => {
      const salas = S.LISTA.filter(s => s.grupo === g.id);
      return `<h3>${g.nombre}</h3>` + salas.map(s =>
        `<button type="button" data-sala="${s.codigo}" aria-current="${s.codigo === ACTUAL}"><span>${s.nombre}</span><span>${s.capacidad}</span></button>`).join('');
    }).join('');
  }

  // ---------- sala ----------
  function pintarSala() {
    const m = S.modelo(ACTUAL), sala = m.sala, op = opcionesDe(ACTUAL), sim = simDe(ACTUAL);
    const ev = S.evaluar(m, op);
    const orden = S.llenar(m, ev, sim.n, sim.modo);
    const mapa = new Map(orden.map((id, i) => [id, i + 1]));

    $('#salaNombre').textContent = sala.nombre;
    $('#salaGrupo').textContent = grupoNombre(sala.grupo);
    $('#salaDesc').textContent = sala.descripcion;

    const coincide = m.capacidad === sala.capacidad;
    $('#chips').innerHTML =
      `<span class="chip ${coincide ? 'ok' : 'mal'}">${coincide ? 'Coincide con el catálogo' : 'No coincide con el catálogo'}: <b>${m.capacidad}</b> de <b>${sala.capacidad}</b></span>` +
      `<span class="chip">${m.nFilas} filas</span>` +
      `<span class="chip">${sala.secciones.length} ${m.individual ? 'columnas de pupitres' : sala.secciones.length === 1 ? 'bloque' : 'secciones'}</span>`;

    S.dibujar($('#lienzo'), m, ev, { orden: mapa, opciones: op });

    // opciones
    $('#patrones').innerHTML = S.patrones(sala).map(p =>
      `<label><input type="radio" name="patron" value="${p.id}"${op.patron === p.id ? ' checked' : ''}> ${p.nombre}</label>`).join('');
    $('#filaPorMedio').checked = op.filaPorMedio;
    $('#pared').value = op.pared;
    $('#alumnos').value = sim.n;
    $('#alumnos').max = m.capacidad;
    $('#modo').value = sim.modo;

    const manual = m.asientos.filter(a => ev.porId[a.id].motivo === 'manual').length;
    const otros = m.capacidad - ev.disponibles - manual;
    $('#numeros').innerHTML =
      `<span>Sillas de la sala</span><b>${m.capacidad}</b>` +
      `<span>Quitadas por patrón, filas o pared</span><b>${otros}</b>` +
      `<span>Bloqueadas a mano</span><b>${manual}</b>` +
      `<span>Disponibles</span><b>${ev.disponibles}</b>` +
      (sim.n ? `<span>Alumnos sentados</span><b>${orden.length}</b>` : '');
    const falta = sim.n - orden.length, extra = orden.length - Math.min(orden.length, ev.disponibles);
    $('#aviso').hidden = falta <= 0 && extra <= 0;
    if (falta > 0) $('#aviso').textContent = `Faltan ${falta} sillas aunque se usen todas: con estas opciones caben ${ev.disponibles} separados y ${orden.length} en total.`;
    else if (extra > 0) $('#aviso').textContent = `Separados caben ${ev.disponibles}: los otros ${extra} van en sillas extra de las primeras filas, lado a lado.`;
  }

  function seleccionar(c) {
    if (!S.porCodigo[c]) return;
    ACTUAL = c;
    if (location.hash !== '#' + c) history.replaceState(null, '', '#' + c);
    pintarLista(); pintarSala();
  }

  // ---------- resumen ----------
  function pintarResumen() {
    $('#tablaResumen').innerHTML = S.LISTA.map(s => {
      const m = S.modelo(s.codigo);
      const capCon = patron => { const op = S.opcionesBase(); op.patron = patron; return S.evaluar(m, op).disponibles; };
      const ok = m.capacidad === s.capacidad;
      return `<tr data-sala="${s.codigo}"><td><b>${s.nombre}</b></td><td>${grupoNombre(s.grupo)}</td><td class="n">${s.capacidad}</td><td class="n">${m.capacidad}</td>` +
        `<td class="${ok ? 'ok-t' : 'mal-t'}">${ok ? '✓' : '✗'}</td><td class="n">${capCon('alternado')}</td><td class="n">${s.patronSugerido ? capCon('sugerido') : '—'}</td></tr>`;
    }).join('');
  }

  function verTab(resumen) {
    $('#tabSala').setAttribute('aria-selected', !resumen);
    $('#tabResumen').setAttribute('aria-selected', resumen);
    $('#vistaSala').hidden = resumen;
    $('#vistaResumen').hidden = !resumen;
    if (resumen) pintarResumen(); else pintarSala();
  }

  // ---------- eventos ----------
  $('#lista').addEventListener('click', e => { const b = e.target.closest('[data-sala]'); if (b) seleccionar(b.dataset.sala); });
  $('#lista').addEventListener('change', e => { if (e.target.tagName === 'SELECT') seleccionar(e.target.value); });
  $('#tablaResumen').addEventListener('click', e => { const r = e.target.closest('[data-sala]'); if (r) { verTab(false); seleccionar(r.dataset.sala); } });
  $('#tabSala').addEventListener('click', () => verTab(false));
  $('#tabResumen').addEventListener('click', () => verTab(true));

  $('#lienzo').addEventListener('click', e => {
    const op = opcionesDe(ACTUAL), m = S.modelo(ACTUAL);
    const p = e.target.closest('.puesto'), f = e.target.closest('.nfila'), c = e.target.closest('.cab');
    if (p) {
      const id = p.dataset.id, ev = S.evaluar(m, op).porId[id];
      if (op.asientos.has(id)) op.asientos.delete(id);
      else op.asientos.set(id, ev.disponible ? 'bloq' : 'hab');
    } else if (f) {
      const n = +f.dataset.fila; op.filas.has(n) ? op.filas.delete(n) : op.filas.add(n);
    } else if (c) {
      const k = c.dataset.col; op.columnas.has(k) ? op.columnas.delete(k) : op.columnas.add(k);
    } else return;
    pintarSala();
  });

  $('#patrones').addEventListener('change', e => { opcionesDe(ACTUAL).patron = e.target.value; pintarSala(); });
  $('#filaPorMedio').addEventListener('change', e => { opcionesDe(ACTUAL).filaPorMedio = e.target.checked; pintarSala(); });
  $('#pared').addEventListener('change', e => { opcionesDe(ACTUAL).pared = e.target.value; pintarSala(); });
  $('#alumnos').addEventListener('input', e => { simDe(ACTUAL).n = Math.max(0, parseInt(e.target.value, 10) || 0); pintarSala(); });
  $('#modo').addEventListener('change', e => { simDe(ACTUAL).modo = e.target.value; pintarSala(); });
  $('#btnLimpiar').addEventListener('click', () => { const op = opcionesDe(ACTUAL); op.filas.clear(); op.columnas.clear(); op.asientos.clear(); pintarSala(); });

  $('#btnTema').addEventListener('click', () => {
    const t = document.documentElement.getAttribute('data-tema') === 'oscuro' ? 'claro' : 'oscuro';
    document.documentElement.setAttribute('data-tema', t);
    try { localStorage.setItem('salas-usm-tema', t); } catch (e) { /* sin almacenamiento */ }
  });

  let tRes = null;
  window.addEventListener('resize', () => { clearTimeout(tRes); tRes = setTimeout(() => { if (!$('#vistaSala').hidden) pintarSala(); }, 120); });
  window.addEventListener('hashchange', () => seleccionar(decodeURIComponent(location.hash.slice(1))));

  seleccionar(decodeURIComponent(location.hash.slice(1)) || ACTUAL);
})();
