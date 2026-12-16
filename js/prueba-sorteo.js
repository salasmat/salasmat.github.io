/* Página de prueba del sorteo (fase 2, con alumnos ficticios). */
(function () {
  'use strict';
  const S = window.Salas;
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const PALETA = ['#2f7d6d', '#c0702a', '#3d6fb6', '#a8467a', '#6b8e23', '#8a63c4', '#c0392b', '#2a9fb0'];
  const INICIALES = ['A112', 'B201', 'B206', 'D201'];

  let ALUMNOS = [], POR_ID = {}, RES = null, AZAR = null, HIST = [], SALA = null, MARCADO = null;

  // ---------- salas ----------
  $('#salas').innerHTML = S.GRUPOS.map(g => `<span class="g">${g.nombre}</span>` + S.LISTA.filter(s => s.grupo === g.id).map(s =>
    `<label><input type="checkbox" value="${s.codigo}"${INICIALES.includes(s.codigo) ? ' checked' : ''}> ${s.nombre}</label>`).join('')).join('');

  function opcionesSala(codigo) {
    const sala = S.porCodigo[codigo], op = S.opcionesBase();
    const p = $('#patron').value;
    op.patron = p === 'sugerido' && !sala.patronSugerido ? 'alternado' : p;
    op.filaPorMedio = $('#filaPorMedio').checked;
    op.pared = $('#pared').value;
    return op;
  }
  const salasElegidas = () => [...document.querySelectorAll('#salas input:checked')].map(i => i.value);

  function config(reglasOn) {
    const reglas = {};
    document.querySelectorAll('[data-regla]').forEach(c => { reglas[c.dataset.regla] = reglasOn && c.checked ? S.REGLAS_BASE[c.dataset.regla] : 0; });
    return {
      alumnos: ALUMNOS,
      salas: salasElegidas().map(c => ({ codigo: c, opciones: opcionesSala(c), llenado: $('#llenado').value })),
      reparto: $('#reparto').value,
      llenarSalas: $('#llenarSalas').value,
      reglas,
      historial: HIST,
      semilla: $('#semilla').value || 'semilla'
    };
  }

  function capacidad() {
    const tot = salasElegidas().reduce((a, c) => a + S.evaluar(S.modelo(c), opcionesSala(c)).disponibles, 0);
    const n = S.leerCursosTexto($('#cursos').value).reduce((a, c) => a + Object.values(c.paralelos).reduce((x, y) => x + y, 0), 0);
    $('#capTotal').innerHTML = `Puestos con estas opciones: <b>${tot}</b> · alumnos: <b>${n}</b>` + (n > tot ? ` · <span class="mal-t">faltan ${n - tot}</span>` : '');
  }

  // ---------- sorteo ----------
  function generar() {
    const cursos = S.leerCursosTexto($('#cursos').value);
    ALUMNOS = S.alumnosFicticios(cursos, 1);
    const r = S.rng('adelante:' + $('#semilla').value);
    const k = Math.min(ALUMNOS.length, Math.max(0, +$('#nAdelante').value || 0));
    const idx = ALUMNOS.map((a, i) => i).sort(() => r() - 0.5).slice(0, k);
    idx.forEach(i => { ALUMNOS[i].adelante = true; });
    POR_ID = Object.fromEntries(ALUMNOS.map(a => [a.id, a]));
  }

  function sortear(conHistorial) {
    if (!conHistorial) HIST = [];
    generar();
    if (!salasElegidas().length) { $('#resumen').innerHTML = '<p class="aviso">Elige al menos una sala.</p>'; return; }
    const t0 = performance.now();
    RES = S.sortear(config(true));
    const ms = Math.round(performance.now() - t0);
    AZAR = S.sortear(config(false));
    if (!RES.salas.some(s => s.codigo === SALA)) SALA = RES.salas[0].codigo;
    $('#btnSiguiente').disabled = false;
    pintarResumen(ms);
    pintarSala();
  }

  const grupo = a => a.curso + '-' + a.paralelo;
  function colores() {
    const gs = [...new Set(ALUMNOS.map(grupo))];
    return new Map(gs.map((g, i) => [g, PALETA[i % PALETA.length]]));
  }

  function suma(res, k) { return res.salas.reduce((a, s) => a + (s.metricas[k] || 0), 0); }
  function pintarResumen(ms) {
    const sent = RES.salas.reduce((a, s) => a + Object.keys(s.asignacion).length, 0);
    const filas = [
      ['Vecinos al lado del mismo paralelo', 'mismoParalelo'],
      ['Vecinos al lado del mismo curso', 'mismoCurso'],
      ['Vecinos al lado con apellido en común', 'apellido'],
      ['Vecinos repetidos del sorteo anterior', 'repetidos'],
      ['Marcados «adelante» sentados juntos', 'adelanteJuntos']
    ];
    const media = res => { const v = res.salas.map(s => s.metricas.adelanteFilaMedia).filter(x => x != null); return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : '—'; };
    $('#resumen').innerHTML =
      `<div class="chips" style="margin-bottom:10px">
        <span class="chip">Alumnos <b>${ALUMNOS.length}</b></span>
        <span class="chip ${RES.sinPuesto.length ? 'mal' : 'ok'}">Sentados <b>${sent}</b>${RES.sinPuesto.length ? ` · sin puesto <b>${RES.sinPuesto.length}</b>` : ''}</span>
        ${RES.salas.map(s => `<span class="chip">${S.porCodigo[s.codigo].nombre} <b>${Object.keys(s.asignacion).length}</b> / ${s.capacidad}</span>`).join('')}
        <span class="chip">Calculado en ${ms} ms</span>
        ${HIST.length ? `<span class="chip">Con historial de ${HIST.length} pares</span>` : ''}
      </div>
      <table class="metricas"><thead><tr><th>Comparación con un sorteo sin reglas</th><th class="n">Al azar</th><th class="n">Con reglas</th></tr></thead><tbody>
      ${filas.map(([t, k]) => { const a = suma(AZAR, k), b = suma(RES, k); return `<tr><td>${t}</td><td class="n">${a}</td><td class="n ${b < a ? 'mejor' : ''}">${b}</td></tr>`; }).join('')}
      <tr><td>Fila promedio de los marcados «adelante»</td><td class="n">${media(AZAR)}</td><td class="n">${media(RES)}</td></tr>
      </tbody></table>`;
  }

  function pintarSala() {
    if (!RES) return;
    const col = colores();
    $('#pestanas').innerHTML = RES.salas.map(s => `<button type="button" role="tab" data-sala="${s.codigo}" aria-selected="${s.codigo === SALA}">${S.porCodigo[s.codigo].nombre} · ${Object.keys(s.asignacion).length}</button>`).join('');
    $('#colores').innerHTML = [...col].map(([g, c]) => `<span><i style="background:${c}"></i>${g}</span>`).join('') + '<span><i style="box-shadow:inset 0 0 0 2px var(--esquina)"></i>Marcado «adelante»</span>';
    const s = RES.salas.find(x => x.codigo === SALA);
    const m = S.modelo(SALA);
    const ev = S.evaluar(m, opcionesSala(SALA));
    const et = new Map();
    Object.entries(s.asignacion).forEach(([pid, aid]) => {
      const a = POR_ID[aid];
      const partes = a.nombre.split(' ');
      const ap = a.apellidos && a.apellidos[0] ? a.apellidos[0] : partes[partes.length - 1];
      et.set(pid, {
        l1: partes[0] + ' ' + ap.charAt(0) + '.',
        l2: a.paralelo,
        color: col.get(grupo(a)),
        clase: (a.adelante ? 'adelante' : '') + (aid === MARCADO ? ' marcado' : ''),
        titulo: `${a.nombre} · rol ${a.rol} · ${a.curso} paralelo ${a.paralelo}${a.adelante ? ' · ubicar adelante' : ''}`
      });
    });
    S.dibujar($('#lienzo'), m, ev, { etiquetas: et, maxU: 66 });
  }

  // ---------- búsqueda ----------
  $('#buscar').addEventListener('input', e => {
    const q = S.normalizar(e.target.value);
    MARCADO = null;
    if (q.length >= 2 && RES) {
      const a = ALUMNOS.find(x => S.normalizar(x.nombre).includes(q) || x.rol.includes(q));
      if (a) {
        const s = RES.salas.find(x => Object.values(x.asignacion).includes(a.id));
        if (s) {
          const pid = Object.keys(s.asignacion).find(k => s.asignacion[k] === a.id);
          const p = S.modelo(s.codigo).porId[pid];
          MARCADO = a.id; SALA = s.codigo;
          $('#buscarRes').textContent = `${a.nombre}: ${S.porCodigo[s.codigo].nombre}, fila ${p.fila}`;
        } else $('#buscarRes').textContent = `${a.nombre}: sin puesto`;
      } else $('#buscarRes').textContent = 'Sin resultados';
    } else $('#buscarRes').textContent = '';
    pintarSala();
  });

  // ---------- eventos ----------
  $('#pestanas').addEventListener('click', e => { const b = e.target.closest('[data-sala]'); if (b) { SALA = b.dataset.sala; pintarSala(); } });
  $('#btnSortear').addEventListener('click', () => sortear(false));
  $('#btnOtra').addEventListener('click', () => { $('#semilla').value = 'certamen-' + Math.random().toString(36).slice(2, 7); sortear(false); });
  $('#btnSiguiente').addEventListener('click', () => {
    HIST = S.paresDeVecinos(RES);
    const v = $('#semilla').value; const mm = /^(.*?)(\d+)$/.exec(v);
    $('#semilla').value = mm ? mm[1] + (+mm[2] + 1) : v + '-2';
    sortear(true);
  });
  ['#salas', '#patron', '#filaPorMedio', '#pared', '#cursos'].forEach(s => $(s).addEventListener('input', capacidad));
  ['#salas', '#patron', '#filaPorMedio', '#pared'].forEach(s => $(s).addEventListener('change', capacidad));
  $('#btnTema').addEventListener('click', () => {
    const t = document.documentElement.getAttribute('data-tema') === 'oscuro' ? 'claro' : 'oscuro';
    document.documentElement.setAttribute('data-tema', t);
    try { localStorage.setItem('salas-usm-tema', t); } catch (e) { /* sin almacenamiento */ }
  });
  let tRes = null;
  window.addEventListener('resize', () => { clearTimeout(tRes); tRes = setTimeout(pintarSala, 120); });

  capacidad();
  sortear(false);
})();
