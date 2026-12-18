/* =====================================================================
   Asistente del profesor (fase 2b, con datos de prueba).
   Inicio: lista de evaluaciones. Asistente en seis pasos:
   Evaluación · Salas · Cursos · Mezcla · Alumnos · Resultado.
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Salas;
  const D = S.Datos;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const PASOS = ['Evaluación', 'Salas', 'Cursos', 'Mezcla', 'Alumnos', 'Resultado'];
  const PALETA = S.PALETA;

  let EV = null, OPC = new Map(), CURSOS = [], ALUMNOS = [], POR_ID = {}, HIST = [];
  let PASO = 0, SALA_VER = null, RES_SALA = null, SEL = null;
  let FIL = { q: '', tipo: 'todos' }, BUSCA_CURSO = '';

  // ---------- utilidades ----------
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3400);
  }
  const hoy = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  const fechaTxt = f => { if (!f) return '—'; const [y, m, d] = f.split('-'); return `${d}-${m}-${y}`; };
  const nombreSala = c => S.porCodigo[c].nombre;
  const corto = a => { const p = a.nombre.split(' '); const ap = a.apellidos && a.apellidos[0] ? a.apellidos[0] : p[p.length - 1]; return p[0] + ' ' + ap.charAt(0) + '.'; };

  function nueva() {
    return {
      id: null, nombre: '', fecha: hoy(), horaInicio: '10:00', horaTermino: '11:30',
      salas: [], cursos: {},
      mezcla: { reparto: 'mezclado', llenarSalas: 'parejo', llenado: 'adelante', reglas: { paralelo: true, curso: true, apellido: true, historial: true, adelante: true } },
      adelante: [], excluidos: [], semilla: null, resultado: null, firma: null, estado: 'borrador'
    };
  }
  function opcNueva() { const op = S.opcionesBase(); op.patron = 'alternado'; return op; }
  function cargarOpc() { OPC = new Map(EV.salas.map(s => [s.codigo, s.opciones ? S.opcionesDesdeJson(s.opciones) : opcNueva()])); }
  function volcarOpc() { EV.salas = EV.salas.map(s => ({ codigo: s.codigo, opciones: S.opcionesAJson(OPC.get(s.codigo)) })); }

  const capSala = c => S.evaluar(S.modelo(c), OPC.get(c)).disponibles;
  const capTotal = () => EV.salas.reduce((a, s) => a + capSala(s.codigo), 0);
  // Sillas extra posibles (fuera del patrón, fila por medio o pared; no las bloqueadas a mano).
  const extrasTotal = () => EV.salas.reduce((a, s) => { const m = S.modelo(s.codigo); return a + S.nExtras(m, S.evaluar(m, OPC.get(s.codigo))); }, 0);
  // Texto del estado de capacidad para las barras.
  function estadoCap(n, okTxt) {
    const cap = capTotal(), f = n - cap;
    if (f <= 0) return `<span class="ok-t">${okTxt(cap - n)}</span>`;
    const sinSilla = f - extrasTotal();
    if (sinSilla > 0) return `<span class="mal-t">faltan ${sinSilla} sillas aunque se usen todas</span>`;
    return `<span class="av-t">faltan ${f} puestos separados: ${f} alumnos irán lado a lado en las primeras filas</span>`;
  }
  // Advertencia (no bloquea): hay sillas, pero no todos quedan separados.
  function advertencia(k) {
    if (k !== 2 && k !== 4) return '';
    const f = nARendir() - capTotal();
    if (f <= 0) return '';
    return `Con estas opciones faltan ${f} puestos separados. Puedes seguir: se usarán ${f} sillas extra en las primeras filas y esos alumnos quedarán lado a lado, cerca de la pizarra.`;
  }
  const nARendir = () => ALUMNOS.filter(a => !EV.excluidos.includes(a.id)).length;
  const nCursos = () => Object.values(EV.cursos).filter(l => l.length).length;

  async function recargarAlumnos() {
    ALUMNOS = await D.alumnos(EV.cursos);
    ALUMNOS.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    POR_ID = Object.fromEntries(ALUMNOS.map(a => [a.id, a]));
    const ids = new Set(ALUMNOS.map(a => a.id));
    const antes = EV.adelante.length + EV.excluidos.length;
    EV.adelante = EV.adelante.filter(i => ids.has(i));
    EV.excluidos = EV.excluidos.filter(i => ids.has(i));
    // Si se fue de la lista un alumno marcado (adelante o aparte), no es un cambio del profesor:
    // la distribución no se vuelve a sortear sola; se muestra el aviso de lista cambiada.
    if (EV.firma && EV.adelante.length + EV.excluidos.length !== antes) {
      try { const f = JSON.parse(EV.firma); f.a = EV.adelante.slice().sort(); f.x = EV.excluidos.slice().sort(); EV.firma = JSON.stringify(f); } catch (e) {}
    }
  }

  async function guardar(silencioso) {
    if (!EV || !EV.nombre.trim()) return;
    volcarOpc();
    try {
      Object.assign(EV, await D.guardar(EV));
      if (!silencioso) toast(EV.estado === 'publicada' ? 'Cambios guardados: el link de los ayudantes ya muestra esta versión.' : 'Guardado.');
    } catch (e) { toast(e.message); }
  }

  // ---------- inicio ----------
  async function verInicio() {
    EV = null; SEL = null;
    $('#asistente').hidden = true; $('#inicio').hidden = false;
    const lista = await D.evaluaciones();
    const sem = S.Nube && S.Nube.activa ? (await D.perfil()).semestre : '';
    const fila = e => {
      const n = e.resultado ? e.resultado.salas.reduce((a, s) => a + Object.keys(s.asignacion).length, 0) : 0;
      const cursos = Object.keys(e.cursos || {}).filter(c => e.cursos[c].length).join(', ');
      return `<tr data-id="${e.id}"><td class="ev-nom"><b>${esc(e.nombre)}</b><br><span class="usuario">${esc(cursos)}</span></td><td data-l="Fecha" class="nw">${fechaTxt(e.fecha)} · ${esc(e.horaInicio)}</td>` +
        `<td data-l="Salas">${(e.salas || []).map(s => nombreSala(s.codigo)).join(', ')}</td><td data-l="Alumnos" class="n">${n || '—'}</td>` +
        `<td data-l="Estado"><span class="estado ${e.estado === 'publicada' ? 'pub' : ''}">${e.estado === 'publicada' ? 'Publicada' : 'Borrador'}</span></td>` +
        `<td class="ev-acc"><div class="acc"><button class="btn" data-acc="abrir">Abrir</button><button class="btn" data-acc="duplicar">Duplicar</button><button class="btn peligro" data-acc="eliminar">Eliminar</button></div></td></tr>`;
    };
    $('#inicio').innerHTML = `<div class="tarjeta">
      <div class="inicio-cab"><div><h2>Evaluaciones${sem ? ` <span class="sem-badge">${esc(sem)}</span>` : ''}</h2><p>Distribuciones guardadas y publicadas. Duplica una para el certamen siguiente del mismo curso.</p></div><button type="button" class="btn prim" id="btnNueva">Nueva distribución</button></div>
      ${lista.length ? `<table class="tabla-ev"><thead><tr><th>Evaluación</th><th>Fecha</th><th>Salas</th><th class="n">Alumnos</th><th>Estado</th><th></th></tr></thead><tbody>${lista.map(fila).join('')}</tbody></table>`
        : `<div class="vacio"><p><b>Todavía no hay evaluaciones.</b></p><p>Crea una distribución nueva: el asistente te guía en seis pasos.</p></div>`}
    </div>`;
    $('#btnNueva').onclick = () => abrir(nueva());
    $('#inicio').querySelectorAll('[data-acc]').forEach(b => b.onclick = async () => {
      const id = b.closest('tr').dataset.id, e = await D.evaluacion(id);
      if (b.dataset.acc === 'abrir') abrir(e);
      else if (b.dataset.acc === 'duplicar') {
        Object.assign(e, { id: null, nombre: e.nombre + ' (copia)', resultado: null, firma: null, semilla: null, estado: 'borrador', codigo: null, publicada: null });
        abrir(e);
      } else if (confirm(`¿Eliminar «${e.nombre}»?` + (e.estado === 'publicada' ? '\n\nEstá publicada: el link de los ayudantes dejará de funcionar.' : ''))) {
        await D.eliminar(id); verInicio();
      }
    });
  }

  async function abrir(e) {
    EV = e; SEL = null; FIL = { q: '', tipo: 'todos' }; BUSCA_CURSO = '';
    cargarOpc();
    CURSOS = await D.cursos();
    await recargarAlumnos();
    SALA_VER = EV.salas[0] ? EV.salas[0].codigo : null;
    RES_SALA = SALA_VER;
    PASO = EV.resultado ? 5 : 0;
    $('#inicio').hidden = true; $('#asistente').hidden = false;
    pintar();
  }

  // ---------- pasos ----------
  function validar(k) {
    if (k === 0) { if (!EV.nombre.trim()) return 'Escribe el nombre de la evaluación.'; if (!EV.fecha) return 'Elige la fecha.'; }
    if (k === 1 && !EV.salas.length) return 'Elige al menos una sala.';
    if (k === 2 || k === 4) {
      if (!ALUMNOS.length) return 'Elige al menos un curso o paralelo.';
      if (!nARendir()) return 'No queda nadie para sentar.';
      const f = nARendir() - capTotal() - extrasTotal();
      if (f > 0) return `Aun usando todas las sillas faltan ${f}: agrega otra sala o quita bloqueos hechos a mano.`;
    }
    return '';
  }
  const puedeIr = i => { for (let k = 0; k < i; k++) if (validar(k)) return false; return true; };

  const ROM = ['I', 'II', 'III', 'IV', 'V', 'VI'];
  const CHECK = '<svg class="ok" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>';
  function pintarPasos() {
    $('#pasos').innerHTML = PASOS.map((p, i) =>
      `<li class="${i < PASO ? 'hecho' : ''}"><button type="button" data-ir="${i}"${i === PASO ? ' aria-current="step"' : ''}${puedeIr(i) ? '' : ' disabled'} aria-label="Paso ${i + 1}: ${p}${i < PASO ? ' (listo)' : ''}"><span class="num">${ROM[i]}.</span><span class="tit">${p}</span>${i < PASO ? CHECK : ''}</button></li>`).join('');
    $('#paso').style.setProperty('--n', '"' + ROM[PASO] + '."');
  }

  const SIG = ['Siguiente: salas', 'Siguiente: cursos', 'Siguiente: mezcla', 'Siguiente: alumnos', 'Sortear'];
  function pie() {
    if (PASO === 5) return '';
    const m = validar(PASO), av = m ? '' : advertencia(PASO);
    return `<div class="pie"><div>${PASO > 0 ? '<button type="button" class="btn" data-ir="-1">Atrás</button>' : ''}</div>
      <div class="der">${m ? `<span class="motivo">${esc(m)}</span>` : ''}${av ? `<span class="motivo av">${esc(av)}</span>` : ''}<button type="button" class="btn prim" data-ir="+1"${m ? ' disabled' : ''}>${SIG[PASO]}</button></div></div>`;
  }
  function actualizarPie() { const p = $('#paso .pie'); if (p) p.outerHTML = pie(); pintarPasos(); }

  async function ir(dest) {
    if (dest === 'inicio') { await guardar(true); return verInicio(); }
    let i = dest === '+1' ? PASO + 1 : dest === '-1' ? PASO - 1 : +dest;
    if (i < 0 || i > 5 || (i > PASO && !puedeIr(i))) return;
    SEL = null;
    await guardar(true);
    PASO = i;
    pintar();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function pintar() {
    pintarPasos();
    [pasoEvaluacion, pasoSalas, pasoCursos, pasoMezcla, pasoAlumnos, pasoResultado][PASO]();
  }

  // ---------- 1. evaluación ----------
  function pasoEvaluacion() {
    $('#paso').innerHTML = `<div class="tarjeta">
      <h2>Datos de la evaluación</h2>
      <p class="intro">Estos datos aparecen en el link de los ayudantes, junto al reloj.</p>
      <div class="campos">
        <div class="campo ancho"><label for="fNombre">Nombre</label><input id="fNombre" type="text" placeholder="Por ejemplo: Certamen 2 · MAT021" value="${esc(EV.nombre)}"></div>
        <div class="campo"><label for="fFecha">Fecha</label><input id="fFecha" type="date" value="${esc(EV.fecha)}"></div>
        <div class="campo"><label for="fIni">Hora de inicio</label><input id="fIni" type="time" value="${esc(EV.horaInicio)}"></div>
        <div class="campo"><label for="fFin">Hora de término</label><input id="fFin" type="time" value="${esc(EV.horaTermino)}"><p class="ayuda">Referencial: los ayudantes pueden ajustarla en su pantalla si se empieza más tarde.</p></div>
      </div>${pie()}</div>`;
    const bind = (id, k) => $(id).addEventListener('input', e => { EV[k] = e.target.value; actualizarPie(); });
    bind('#fNombre', 'nombre'); bind('#fFecha', 'fecha'); bind('#fIni', 'horaInicio'); bind('#fFin', 'horaTermino');
    if (!EV.nombre) $('#fNombre').focus();
  }

  // ---------- 2. salas ----------
  function pasoSalas() {
    const elegidas = new Set(EV.salas.map(s => s.codigo));
    $('#paso').innerHTML = `<div class="tarjeta">
      <h2>Salas</h2>
      <p class="intro">Elige una o más salas. En cada una decides qué sillas se usan: el patrón, fila por medio, las columnas de la pared, o un clic sobre una silla, una fila o una columna para bloquearla.</p>
      <div class="barra" id="barraCap"></div>
      <div class="salas-grid">
        <div class="elegir-salas">${S.GRUPOS.map(g => `<h3>${g.nombre}</h3>` + S.LISTA.filter(s => s.grupo === g.id).map(s =>
          `<label><input type="checkbox" value="${s.codigo}"${elegidas.has(s.codigo) ? ' checked' : ''}><span>${s.nombre}</span><span>${s.capacidad}</span></label>`).join('')).join('')}</div>
        <div><div class="pestanas" id="pestSalas"></div><div class="lienzo" id="lienzo"></div>
          <div class="leyenda" id="leyenda"><span><i></i>Se usa</span><span><i class="pt"></i>Fuera del patrón o fila por medio</span><span><i class="es"></i>Columna de la pared</span><span><i class="ma"></i>Bloqueada a mano</span><span><i class="fz"></i>Habilitada a mano</span></div></div>
        <div class="op-sala tarjeta" id="opSala"></div>
      </div>${pie()}</div>`;
    $('#paso .elegir-salas').addEventListener('change', e => {
      const c = e.target.value;
      if (e.target.checked) { EV.salas.push({ codigo: c }); OPC.set(c, opcNueva()); SALA_VER = c; }
      else { EV.salas = EV.salas.filter(s => s.codigo !== c); OPC.delete(c); if (SALA_VER === c) SALA_VER = EV.salas[0] ? EV.salas[0].codigo : null; }
      refrescarSalas();
    });
    $('#pestSalas').addEventListener('click', e => { const b = e.target.closest('[data-sala]'); if (b) { SALA_VER = b.dataset.sala; refrescarSalas(); } });
    $('#lienzo').addEventListener('click', e => {
      if (!SALA_VER) return;
      const op = OPC.get(SALA_VER), m = S.modelo(SALA_VER);
      const p = e.target.closest('.puesto'), f = e.target.closest('.nfila'), c = e.target.closest('.cab');
      if (p) { const id = p.dataset.id; if (op.asientos.has(id)) op.asientos.delete(id); else op.asientos.set(id, S.evaluar(m, op).porId[id].disponible ? 'bloq' : 'hab'); }
      else if (f) { const n = +f.dataset.fila; op.filas.has(n) ? op.filas.delete(n) : op.filas.add(n); }
      else if (c) { const k = c.dataset.col; op.columnas.has(k) ? op.columnas.delete(k) : op.columnas.add(k); }
      else return;
      refrescarSalas();
    });
    refrescarSalas();
  }

  function refrescarSalas() {
    if (SALA_VER && !OPC.has(SALA_VER)) SALA_VER = EV.salas[0] ? EV.salas[0].codigo : null;
    const cap = capTotal(), n = nARendir();
    $('#barraCap').innerHTML = EV.salas.length
      ? `Puestos disponibles: <b>${cap}</b> en ${EV.salas.length} sala${EV.salas.length > 1 ? 's' : ''}` +
        (ALUMNOS.length ? ` · Alumnos de los cursos elegidos: <b>${n}</b> · ${estadoCap(n, () => 'caben todos')}` : '')
      : 'Todavía no eliges salas.';
    $('#pestSalas').innerHTML = EV.salas.map(s => `<button type="button" data-sala="${s.codigo}" aria-selected="${s.codigo === SALA_VER}">${nombreSala(s.codigo)} · ${capSala(s.codigo)}</button>`).join('');
    const op = SALA_VER && OPC.get(SALA_VER);
    $('#leyenda').hidden = !op;
    if (!op) {
      $('#lienzo').innerHTML = '<div class="vacio"><p>Elige una sala en la lista para verla aquí.</p></div>';
      $('#opSala').innerHTML = '<p class="usuario">Las opciones de uso aparecen al elegir una sala.</p>';
    } else {
      const m = S.modelo(SALA_VER), ev = S.evaluar(m, op);
      S.dibujar($('#lienzo'), m, ev, { opciones: op });
      $('#opSala').innerHTML = `
        <div><h3>${nombreSala(SALA_VER)}</h3><p class="usuario">${esc(m.sala.descripcion)}</p></div>
        <div><h3>Patrón de sillas</h3><select id="oPatron">${S.patrones(m.sala).map(p => `<option value="${p.id}"${p.id === op.patron ? ' selected' : ''}>${p.nombre}</option>`).join('')}</select></div>
        <label class="check"><input type="checkbox" id="oFila"${op.filaPorMedio ? ' checked' : ''}> Usar fila por medio</label>
        <div><h3>Columnas de la pared</h3><select id="oPared">
          ${[['ninguna', 'Usar las columnas de la pared'], ['ambas', 'No usar ninguna de las dos'], ['izq', 'No usar la de la izquierda'], ['der', 'No usar la de la derecha']].map(([v, t]) => `<option value="${v}"${v === op.pared ? ' selected' : ''}>${t}</option>`).join('')}
        </select></div>
        <div class="numeros"><span>Sillas de la sala</span><b>${m.capacidad}</b><span>Se usan</span><b>${ev.disponibles}</b></div>
        ${EV.salas.length > 1 ? '<button type="button" class="btn" id="oTodas">Aplicar estas opciones a todas las salas</button>' : ''}
        <button type="button" class="btn" id="oLimpiar">Quitar los bloqueos hechos a mano</button>`;
      $('#oPatron').onchange = e => { op.patron = e.target.value; refrescarSalas(); };
      $('#oFila').onchange = e => { op.filaPorMedio = e.target.checked; refrescarSalas(); };
      $('#oPared').onchange = e => { op.pared = e.target.value; refrescarSalas(); };
      $('#oLimpiar').onclick = () => { op.filas.clear(); op.columnas.clear(); op.asientos.clear(); refrescarSalas(); };
      if ($('#oTodas')) $('#oTodas').onclick = () => {
        EV.salas.forEach(s => { if (s.codigo === SALA_VER) return; const o = OPC.get(s.codigo);
          o.patron = op.patron === 'sugerido' && !S.porCodigo[s.codigo].patronSugerido ? 'alternado' : op.patron;
          o.filaPorMedio = op.filaPorMedio; o.pared = op.pared; });
        toast('Patrón, fila por medio y pared aplicados a todas las salas.'); refrescarSalas();
      };
    }
    actualizarPie();
  }

  // ---------- 3. cursos ----------
  function pasoCursos() {
    $('#paso').innerHTML = `<div class="tarjeta">
      <h2>Cursos</h2>
      <p class="intro">Elige los cursos y paralelos que rinden en estas salas. Puedes elegir cualquier curso del departamento, también varios a la vez.</p>
      <div class="barra" id="barraCur"></div>
      <input class="buscar" id="buscarCurso" type="search" placeholder="Buscar curso, por ejemplo MAT021" value="${esc(BUSCA_CURSO)}">
      <div class="cursos" id="cursos"></div>${pie()}</div>`;
    $('#buscarCurso').addEventListener('input', e => { BUSCA_CURSO = e.target.value; pintarCursos(); });
    $('#cursos').addEventListener('click', async e => {
      const b = e.target.closest('button[data-curso]'); if (!b) return;
      const c = b.dataset.curso, todos = CURSOS.find(x => x.codigo === c).paralelos.map(p => p.paralelo);
      let sel = new Set(EV.cursos[c] || []);
      if (b.dataset.par === '*') sel = sel.size === todos.length ? new Set() : new Set(todos);
      else sel.has(b.dataset.par) ? sel.delete(b.dataset.par) : sel.add(b.dataset.par);
      if (sel.size) EV.cursos[c] = todos.filter(p => sel.has(p)); else delete EV.cursos[c];
      await recargarAlumnos();
      pintarCursos();
    });
    pintarCursos();
  }
  function pintarCursos() {
    const q = S.normalizar(BUSCA_CURSO);
    $('#cursos').innerHTML = CURSOS.filter(c => !q || S.normalizar(c.codigo).includes(q)).map(c => {
      const sel = EV.cursos[c.codigo] || [];
      const n = c.paralelos.filter(p => sel.includes(p.paralelo)).reduce((a, p) => a + p.n, 0);
      return `<div class="curso${sel.length ? ' sel' : ''}"><div class="cab"><b>${c.codigo}</b><span>${sel.length ? n + ' de ' : ''}${c.total} alumnos</span></div>
        <div class="chips-par"><button type="button" class="todo" data-curso="${c.codigo}" data-par="*" aria-pressed="${sel.length === c.paralelos.length}">Todo el curso</button>
        ${c.paralelos.map(p => `<button type="button" data-curso="${c.codigo}" data-par="${p.paralelo}" aria-pressed="${sel.includes(p.paralelo)}">${p.paralelo} · ${p.n}</button>`).join('')}</div></div>`;
    }).join('') || '<p class="usuario">Ningún curso coincide con la búsqueda.</p>';
    const cap = capTotal(), n = nARendir();
    $('#barraCur').innerHTML = `Alumnos elegidos: <b>${n}</b>${nCursos() ? ` de ${nCursos()} curso${nCursos() > 1 ? 's' : ''}` : ''} · Puestos disponibles: <b>${cap}</b>` +
      (n ? ` · ${estadoCap(n, l => 'quedan ' + l + ' puestos libres')}` : '');
    actualizarPie();
  }

  // ---------- 4. mezcla ----------
  async function pasoMezcla() {
    const mz = EV.mezcla;
    const radio = (nombre, v, titulo, desc) => `<label><input type="radio" name="${nombre}" value="${v}"${mz[nombre] === v ? ' checked' : ''}><b>${titulo}</b><small>${desc}</small></label>`;
    $('#paso').innerHTML = `<div class="tarjeta">
      <h2>Cómo mezclar</h2>
      <p class="intro">Decide cómo se reparten los alumnos entre las salas y cómo se ocupa cada sala. El sorteo se encarga de separar a quienes probablemente se conocen.</p>
      <div class="opciones-grid">
        <div class="grupo-op"><h3>Entre las salas</h3><div class="tarj-radio">
          ${radio('reparto', 'mezclado', 'Todos mezclados', 'Cada sala recibe alumnos de todos los cursos y paralelos.')}
          ${radio('reparto', 'paralelo', 'Cada paralelo junto', 'Un paralelo completo por sala, mientras quepa.')}
          ${radio('reparto', 'curso', 'Cada curso junto', 'Un curso completo por sala, mientras quepa.')}
        </div></div>
        <div class="grupo-op"><h3>Ocupación de las salas</h3><div class="tarj-radio">
          ${radio('llenarSalas', 'parejo', 'Salas parejas', 'Todas las salas quedan con la misma proporción de puestos ocupados.')}
          ${radio('llenarSalas', 'orden', 'Una sala tras otra', 'Se llena la primera sala elegida antes de pasar a la siguiente.')}
        </div></div>
        <div class="grupo-op"><h3>Dentro de cada sala</h3><div class="tarj-radio">
          ${radio('llenado', 'adelante', 'Desde adelante', 'Se ocupan filas completas desde la pizarra; atrás quedan puestos libres.')}
          ${radio('llenado', 'repartir', 'Toda la sala', 'Los alumnos se reparten en todas las filas, con espacio entre ellos.')}
        </div></div>
      </div>${pie()}</div>`;
    $('#paso').querySelectorAll('input[type=radio]').forEach(r => r.onchange = e => { mz[e.target.name] = e.target.value; });
  }

  // ---------- 5. alumnos ----------
  function pasoAlumnos() {
    $('#paso').innerHTML = `<div class="tarjeta">
      <h2>Alumnos</h2>
      <p class="intro">Marca a quienes deben sentarse adelante y a quienes rinden en otro lugar (por ejemplo, con apoyo de inclusión). Del resto se encarga el sorteo.</p>
      <div class="barra" id="barraAl"></div>
      <div class="filtros"><input class="buscar" id="buscarAl" type="search" placeholder="Buscar por nombre o rol" value="${esc(FIL.q)}">
        ${[['todos', 'Todos'], ['adelante', 'Adelante'], ['excluidos', 'Rinden aparte']].map(([v, t]) => `<button type="button" data-fil="${v}" aria-pressed="${FIL.tipo === v}">${t}</button>`).join('')}</div>
      <div class="tabla-alumnos"><table><thead><tr><th>Nombre</th><th>Rol</th><th>Curso</th><th>Paralelo</th><th></th></tr></thead><tbody id="tAl"></tbody></table></div>
      ${pie()}</div>`;
    $('#buscarAl').addEventListener('input', e => { FIL.q = e.target.value; pintarAlumnos(); });
    $('#paso .filtros').addEventListener('click', e => { const b = e.target.closest('[data-fil]'); if (b) { FIL.tipo = b.dataset.fil; $('#paso .filtros').querySelectorAll('[data-fil]').forEach(x => x.setAttribute('aria-pressed', x === b)); pintarAlumnos(); } });
    $('#tAl').addEventListener('click', e => {
      const b = e.target.closest('[data-tog]'); if (!b) return;
      const id = b.closest('tr').dataset.id, lista = b.dataset.tog === 'ad' ? EV.adelante : EV.excluidos;
      const i = lista.indexOf(id); if (i >= 0) lista.splice(i, 1); else lista.push(id);
      if (b.dataset.tog === 'ex' && EV.excluidos.includes(id)) EV.adelante = EV.adelante.filter(x => x !== id);
      if (b.dataset.tog === 'ad' && EV.adelante.includes(id)) EV.excluidos = EV.excluidos.filter(x => x !== id);
      pintarAlumnos();
    });
    pintarAlumnos();
  }
  function pintarAlumnos() {
    const q = S.normalizar(FIL.q);
    const lista = ALUMNOS.filter(a => (!q || S.normalizar(a.nombre).includes(q) || a.rol.includes(q)) &&
      (FIL.tipo === 'todos' || (FIL.tipo === 'adelante' ? EV.adelante.includes(a.id) : EV.excluidos.includes(a.id))));
    $('#tAl').innerHTML = lista.map(a => {
      const ad = EV.adelante.includes(a.id), ex = EV.excluidos.includes(a.id);
      return `<tr data-id="${a.id}" class="${ex ? 'excluido' : ''}"><td>${esc(a.nombre)}</td><td>${esc(a.rol)}</td><td>${a.curso}</td><td>${a.paralelo}</td>
        <td><div class="acc"><button type="button" class="tog ad" data-tog="ad" aria-pressed="${ad}">Adelante</button><button type="button" class="tog ex" data-tog="ex" aria-pressed="${ex}">Rinde aparte</button></div></td></tr>`;
    }).join('') || '<tr><td colspan="5" class="usuario">Nadie coincide con el filtro.</td></tr>';
    const cap = capTotal(), n = nARendir();
    $('#barraAl').innerHTML = `A sentar: <b>${n}</b> · Adelante: <b>${EV.adelante.length}</b> · Rinden aparte: <b>${EV.excluidos.length}</b> · Puestos: <b>${cap}</b>` +
      ` · ${estadoCap(n, () => 'caben todos')}`;
    actualizarPie();
  }

  // ---------- 6. resultado ----------
  const firma = () => JSON.stringify({ s: EV.salas.map(s => [s.codigo, S.opcionesAJson(OPC.get(s.codigo))]), c: EV.cursos, m: EV.mezcla, a: EV.adelante.slice().sort(), x: EV.excluidos.slice().sort() });

  async function sortear(semilla) {
    HIST = await D.historial(EV.cursos, EV.id);
    const reglas = {};
    // Las reglas de mezcla se aplican siempre; el profesor no las ve ni las cambia.
    Object.keys(S.REGLAS_BASE).forEach(k => { reglas[k] = S.REGLAS_BASE[k]; });
    const alumnos = ALUMNOS.map(a => Object.assign({}, a, { adelante: EV.adelante.includes(a.id), excluir: EV.excluidos.includes(a.id) }));
    const r = S.sortear({
      alumnos, reglas, historial: HIST, semilla,
      salas: EV.salas.map(s => ({ codigo: s.codigo, opciones: OPC.get(s.codigo), llenado: EV.mezcla.llenado })),
      reparto: EV.mezcla.reparto, llenarSalas: EV.mezcla.llenarSalas
    });
    EV.semilla = semilla;
    EV.resultado = { semilla, salas: r.salas.map(s => ({ codigo: s.codigo, asignacion: s.asignacion, metricas: s.metricas })), sinPuesto: r.sinPuesto };
    if (r.extra) toast(`No alcanzaban los puestos separados: ${r.extra} alumnos quedaron lado a lado en las primeras filas.`);
    EV.firma = firma();
    EV.manual = false;
    if (!EV.resultado.salas.some(s => s.codigo === RES_SALA)) RES_SALA = EV.resultado.salas[0].codigo;
    await guardar(true);
  }
  const semillaNueva = () => 'S' + Date.now().toString(36).toUpperCase();

  async function pasoResultado() {
    volcarOpc();
    if (!EV.resultado || EV.firma !== firma()) {
      const habia = !!EV.resultado;
      await sortear(semillaNueva());
      if (habia) toast('Cambiaste la configuración: se volvió a sortear.');
    } else {
      HIST = await D.historial(EV.cursos, EV.id);
    }
    if (!EV.resultado.salas.some(s => s.codigo === RES_SALA)) RES_SALA = EV.resultado.salas[0].codigo;
    pintarResultado();
  }

  function asignacionDe(c) { return EV.resultado.salas.find(s => s.codigo === c).asignacion; }

  // Link para los ayudantes. Desde el sitio (o la prueba local en localhost) es relativo a la página;
  // si el sistema se abrió como archivo del computador (file://), apunta siempre al sitio público.
  const SITIO = 'https://salasmat.github.io/';
  const BASE = /^https?:$/.test(location.protocol) ? location.href : SITIO;
  const linkAyudante = c => new URL('./#' + S.codigoLegible(c), BASE).href;
  // Entrada general de los ayudantes: ahí escriben el código.
  const ENTRADA_AY = new URL('./ayudantes', BASE).href;
  const sinProtocolo = u => u.replace(/^https?:\/\//, '');

  function pintarResultado() {
    const R = EV.resultado;
    const sent = R.salas.reduce((a, s) => a + Object.keys(s.asignacion).length, 0);
    const link = EV.codigo ? linkAyudante(EV.codigo) : '';
    const codigo = EV.codigo ? S.codigoLegible(EV.codigo) : '';
    const grupos = [...new Set(ALUMNOS.map(a => a.curso + ' ' + a.paralelo))].sort();
    const color = new Map(grupos.map((g, i) => [g, PALETA[i % PALETA.length]]));
    // Sillas extra ocupadas (fuera de las opciones de uso) por sala.
    const extraDe = c => { const ev = S.evaluar(S.modelo(c), OPC.get(c)); return Object.keys(asignacionDe(c)).filter(pid => !ev.porId[pid].disponible).length; };
    const extras = R.salas.map(s => [s.codigo, extraDe(s.codigo)]).filter(x => x[1]);
    const nExtra = extras.reduce((t, x) => t + x[1], 0);
    // ¿Cambió la lista del curso después de hacer la distribución (retiros, botón de pánico, alumnos nuevos)?
    const conPuesto = new Set(R.salas.flatMap(s => Object.values(s.asignacion)).concat(R.sinPuesto || []));
    const yaNo = [...conPuesto].filter(id => !POR_ID[id]).length;
    const sinUbicar = ALUMNOS.filter(a => !conPuesto.has(a.id) && !EV.excluidos.includes(a.id)).length;
    const cambioLista = yaNo || sinUbicar ? `<div class="aviso aviso-lista" role="status"><b>La lista del curso cambió desde que se hizo esta distribución.</b>
      ${[yaNo && `${yaNo} ${yaNo === 1 ? 'alumno ya no está' : 'alumnos ya no están'} en la lista (su puesto queda vacío)`, sinUbicar && `${sinUbicar} ${sinUbicar === 1 ? 'alumno nuevo no tiene' : 'alumnos nuevos no tienen'} puesto`].filter(Boolean).join(' y ')}.
      Sortea de nuevo para usar la lista actual${EV.estado === 'publicada' ? ': el código y el link de los ayudantes mostrarán la versión nueva' : ''}.
      <button type="button" class="btn" id="btnListaNueva">Sortear con la lista actual</button></div>` : '';
    $('#paso').innerHTML = `
      ${cambioLista}
      ${EV.estado === 'publicada' ? `<div class="publicado">
        <b>Publicada</b>
        <div class="pub-fila"><span class="rotulo">Código</span><code class="pub-codigo">${esc(codigo)}</code>
          <button type="button" class="btn" data-copiar="codigo">Copiar código</button></div>
        <div class="pub-fila"><span class="rotulo">Link directo</span><code>${esc(link)}</code>
          <button type="button" class="btn" data-copiar="link">Copiar link</button>
          <a class="btn" href="${esc(link)}" target="_blank" rel="noopener">Abrir</a></div>
        <p class="ayuda-res">Envía a los ayudantes el código o el link. Con el código entran en <b>${esc(sinProtocolo(ENTRADA_AY))}</b>.</p>
        <div class="pub-fila"><button type="button" class="btn prim" data-copiar="mensaje">Copiar mensaje para los ayudantes</button>
          <span class="ayuda-res">Trae el link, el código y la hora a la que se abre.</span></div>
        <p class="ayuda-res">Si cambias algo aquí, el código y el link muestran la versión nueva sin enviarlos otra vez. Abren ${D.MINUTOS_ANTES} minutos antes del inicio y funcionan hasta el día siguiente a la evaluación.</p></div>` : ''}
      <div class="tarjeta">
        <h2>${esc(EV.nombre)}</h2>
        <p class="intro">${fechaTxt(EV.fecha)} · ${esc(EV.horaInicio)}–${esc(EV.horaTermino)} · ${R.salas.map(s => nombreSala(s.codigo)).join(', ')}${EV.manual ? ' · con cambios hechos a mano' : ''}</p>
        <div class="barra">
          <span>Sentados <b>${sent}</b>${EV.excluidos.length ? ` · rinden aparte <b>${EV.excluidos.length}</b>` : ''}</span>
          ${nExtra ? `<span class="av-t">· en sillas extra ${nExtra}</span>` : ''}
          ${R.sinPuesto.length ? `<span class="mal-t">· sin puesto ${R.sinPuesto.length}</span>` : ''}
        </div>
        ${nExtra ? `<div class="advertencia"><b>No alcanzaban los puestos separados.</b> ${nExtra} alumno${nExtra > 1 ? 's' : ''} ocupa${nExtra > 1 ? 'n' : ''} sillas extra en las primeras filas (${extras.map(([c, k]) => nombreSala(c) + ': ' + k).join(', ')}), así que ahí quedan lado a lado, cerca de la pizarra.</div>` : ''}
        <div class="res-grid">
          <div>
            <div class="pestanas" id="pestRes">${R.salas.map(s => `<button type="button" data-sala="${s.codigo}" aria-selected="${s.codigo === RES_SALA}">${nombreSala(s.codigo)} · ${Object.keys(s.asignacion).length}</button>`).join('')}</div>
            <div class="colores leyenda" style="margin:0 0 10px">${grupos.map(g => `<span><i style="background:${color.get(g)};border-color:${color.get(g)}"></i>${g}</span>`).join('')}<span><i style="box-shadow:inset 0 0 0 2px var(--esquina)"></i>Adelante</span>${nExtra ? '<span><i class="ex"></i>Silla extra</span>' : ''}</div>
            <div class="lienzo" id="lienzoRes"></div>
            <p class="ayuda-res" id="ayudaSel">${SEL ? 'Ahora haz clic en otro puesto, de esta u otra sala, para intercambiar o mover.' : 'Para cambiar a alguien de puesto: clic en el alumno y luego en otro puesto (ocupado o libre), de esta u otra sala.'}</p>
          </div>
          <div class="tarjeta lista-sala"><table><thead><tr><th>Alumno</th><th class="n">Fila</th></tr></thead><tbody id="listaRes"></tbody></table></div>
        </div>
        <div class="pie">
          <div><button type="button" class="btn" data-ir="-1">Atrás</button></div>
          <div class="der">
            <span class="descargas"><span>Lista del curso</span><button type="button" class="btn" id="btnPdf">PDF</button><button type="button" class="btn" id="btnExcel">Excel</button></span>
            <button type="button" class="btn" id="btnResortear">Sortear de nuevo</button>
            <button type="button" class="btn" id="btnGuardar">Guardar</button>
            <button type="button" class="btn prim" id="btnPublicar">${EV.estado === 'publicada' ? 'Guardar y actualizar link' : 'Publicar'}</button>
          </div>
        </div>
      </div>`;

    // sala visible
    const m = S.modelo(RES_SALA), asig = asignacionDe(RES_SALA);
    const ev = S.evaluar(m, OPC.get(RES_SALA));
    const et = new Map();
    Object.entries(asig).forEach(([pid, aid]) => {
      const a = POR_ID[aid]; if (!a) return;
      const g = a.curso + ' ' + a.paralelo;
      et.set(pid, {
        l1: corto(a), l2: a.paralelo, color: color.get(g),
        clase: (EV.adelante.includes(aid) ? 'adelante' : '') + (ev.porId[pid].disponible ? '' : ' extra') + (SEL && SEL.codigo === RES_SALA && SEL.pid === pid ? ' sel-origen' : ''),
        titulo: `${a.nombre} · rol ${a.rol} · ${a.curso} paralelo ${a.paralelo} · fila ${m.porId[pid].fila}${ev.porId[pid].disponible ? '' : ' · silla extra'}`
      });
    });
    S.dibujar($('#lienzoRes'), m, ev, { etiquetas: et, maxU: 64 });
    $('#listaRes').innerHTML = Object.entries(asig).map(([pid, aid]) => ({ pid, a: POR_ID[aid] })).filter(x => x.a)
      .sort((x, y) => x.a.nombre.localeCompare(y.a.nombre, 'es'))
      .map(x => `<tr data-pid="${x.pid}" class="${SEL && SEL.pid === x.pid && SEL.codigo === RES_SALA ? 'sel' : ''}"><td>${esc(x.a.nombre)}</td><td class="n">${m.porId[x.pid].fila}</td></tr>`).join('');

    $('#pestRes').onclick = e => { const b = e.target.closest('[data-sala]'); if (b) { RES_SALA = b.dataset.sala; pintarResultado(); } };
    $('#lienzoRes').onclick = e => { const p = e.target.closest('.puesto'); if (p) clicPuesto(p.dataset.id); };
    $('#listaRes').onclick = e => { const r = e.target.closest('[data-pid]'); if (r) clicPuesto(r.dataset.pid); };
    $('#btnResortear').onclick = async () => {
      if (EV.manual && !confirm('Se pierden los cambios hechos a mano. ¿Sortear de nuevo?')) return;
      SEL = null; await sortear(semillaNueva()); pintarResultado(); toast('Nuevo sorteo listo.');
    };
    $('#btnGuardar').onclick = () => guardar(false);
    if ($('#btnListaNueva')) $('#btnListaNueva').onclick = () => $('#btnResortear').click();
    $('#btnPdf').onclick = () => {
      S.descargarPdf(S.pdfListas(EV, POR_ID), `Lista ${EV.nombre} ${EV.fecha}`);
      toast('Lista descargada: una página por paralelo, con la sala de cada alumno.');
    };
    $('#btnExcel').onclick = () => {
      S.descargarExcel(S.excelListas(EV, POR_ID), `Lista ${EV.nombre} ${EV.fecha}`);
      toast('Lista descargada en Excel: una hoja por paralelo, con la sala de cada alumno.');
    };
    $('#btnPublicar').onclick = async () => {
      volcarOpc();
      Object.assign(EV, await D.publicar(EV));
      pintarResultado(); toast('Publicada. Envía a los ayudantes el código o el link.');
    };
    const textos = {
      codigo: [codigo, 'Código copiado.'],
      link: [link, 'Link copiado.'],
      mensaje: [`Distribución de salas · ${EV.nombre}\n${fechaTxt(EV.fecha)}, ${EV.horaInicio}–${EV.horaTermino} · ${R.salas.map(s => nombreSala(s.codigo)).join(', ')}\n\n` +
        `Link: ${link}\nO entra en ${sinProtocolo(ENTRADA_AY)} y escribe el código ${codigo}.\n\nSe abre ${D.MINUTOS_ANTES} minutos antes del inicio.`, 'Mensaje copiado: pégalo en el correo o chat de los ayudantes.']
    };
    document.querySelectorAll('[data-copiar]').forEach(b => b.onclick = () => {
      const [txt, ok] = textos[b.dataset.copiar];
      if (!navigator.clipboard) { toast('No se pudo copiar: selecciónalo y cópialo a mano.'); return; }
      navigator.clipboard.writeText(txt).then(() => toast(ok), () => toast('No se pudo copiar: selecciónalo y cópialo a mano.'));
    });
  }

  async function clicPuesto(pid) {
    const asig = asignacionDe(RES_SALA);
    if (!SEL) {
      if (!asig[pid]) { toast('Primero haz clic en un alumno.'); return; }
      SEL = { codigo: RES_SALA, pid }; pintarResultado(); return;
    }
    if (SEL.codigo === RES_SALA && SEL.pid === pid) { SEL = null; pintarResultado(); return; }
    const ev = S.evaluar(S.modelo(RES_SALA), OPC.get(RES_SALA)).porId[pid];
    if (!asig[pid] && !ev.disponible) { toast('Ese puesto no se usa con las opciones de esta sala.'); return; }
    const origen = asignacionDe(SEL.codigo);
    const a = origen[SEL.pid], b = asig[pid];
    asig[pid] = a;
    if (b) origen[SEL.pid] = b; else delete origen[SEL.pid];
    EV.manual = true;
    SEL = null;
    S.medirResultado(EV.resultado, POR_ID, HIST);
    await guardar(true);
    pintarResultado();
    toast(b ? `Se intercambiaron ${corto(POR_ID[a])} y ${corto(POR_ID[b])}` : `${POR_ID[a].nombre} cambió de puesto`);
  }

  // ---------- eventos generales ----------
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-ir]');
    if (b && !b.disabled && (b.closest('#paso') || b.closest('#pasos') || b.closest('#asistente'))) ir(b.dataset.ir);
  });
  let tRes = null;
  window.addEventListener('resize', () => { clearTimeout(tRes); tRes = setTimeout(() => { if (EV && PASO === 1) refrescarSalas(); else if (EV && PASO === 5 && EV.resultado) pintarResultado(); }, 150); });

  // Errores de conexión que no se atraparon en otro lado: se avisan sin romper la página.
  window.addEventListener('unhandledrejection', e => { if (e.reason && e.reason.message && e.reason.estado !== 401) toast(e.reason.message); });

  (async () => {
    await S.Sesion.exigir();   // pide usuario y clave si hace falta
    try { await verInicio(); } catch (e) { toast(e.message); }
  })();
})();
