/* =====================================================================
   Asistente del profesor (fase 2b, con datos de prueba).
   Inicio: lista de evaluaciones. Asistente en seis pasos:
   Evaluación · Cursos · Salas · Mezcla · Alumnos · Resultado.
   Primero los cursos: así, al elegir las salas, el sistema ya sabe cuántos
   alumnos hay y configura solo la separación de cada sala.
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Salas;
  const D = S.Datos;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const PASOS = ['Evaluación', 'Cursos', 'Salas', 'Mezcla', 'Alumnos', 'Resultado'];
  const PALETA = S.PALETA;

  let EV = null, OPC = new Map(), CURSOS = [], ALUMNOS = [], POR_ID = {}, HIST = [];
  let PASO = 0, SALA_VER = null, RES_SALA = null, SEL = null;
  let FIL = { q: '', tipo: 'todos' }, BUSCA_CURSO = '', ASIS_EV = null, AVANZADO = false, ULT_AVISO = '';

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
      problematicos: [], excluidos: [], movilidad: [], semilla: null, resultado: null, firma: null, estado: 'borrador'
    };
  }
  // Las salas nuevas quedan en modo automático: el sistema elige su separación.
  const opcNueva = () => S.opcionesAuto();
  // Las distribuciones hechas antes de las columnas rectas conservan su separación mientras no cambien;
  // al sortear de nuevo o cambiar algo en las salas pasan a la regla actual.
  function pasarARectas() {
    let cambio = false;
    EV.salas.forEach(s => { const op = OPC.get(s.codigo); if (op && op.v === 2 && !op.rectas) { op.rectas = true; cambio = true; } });
    if (cambio) autoAjustar();
  }
  function autoAjustar() {
    if (EV && EV.salas.length) S.autoConfigurar(EV.salas.map(s => ({ codigo: s.codigo, op: OPC.get(s.codigo) })), nARendir());
  }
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
    return `<span class="av-t">faltan ${f} puestos separados: algunos alumnos quedarán lado a lado</span>`;
  }
  // Advertencia (no bloquea): hay sillas, pero no todos quedan separados.
  function advertencia(k) {
    if (k !== 2 && k !== 4) return '';
    const f = nARendir() - capTotal();
    if (f <= 0) return '';
    return `Faltan ${f} puestos separados: algunos alumnos quedarán lado a lado.`;
  }
  const nARendir = () => ALUMNOS.filter(a => !EV.excluidos.includes(a.id)).length;
  const nCursos = () => Object.values(EV.cursos).filter(l => l.length).length;

  // Si se eligen varios cursos seguidos, solo cuenta la última carga (las anteriores llegan tarde y ya no sirven).
  let CARGA = 0;
  async function recargarAlumnos() {
    const turno = ++CARGA;
    const lista = await D.alumnos(EV.cursos);
    if (turno !== CARGA) return;
    ALUMNOS = lista;
    ALUMNOS.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    POR_ID = Object.fromEntries(ALUMNOS.map(a => [a.id, a]));
    const ids = new Set(ALUMNOS.map(a => a.id));
    if (!EV.movilidad) EV.movilidad = [];
    if (!EV.problematicos) EV.problematicos = (EV.adelante || []).slice();
    const antes = EV.problematicos.length + EV.excluidos.length + EV.movilidad.length;
    EV.problematicos = EV.problematicos.filter(i => ids.has(i));
    EV.excluidos = EV.excluidos.filter(i => ids.has(i));
    EV.movilidad = EV.movilidad.filter(i => ids.has(i));
    // Si se fue de la lista un alumno marcado (problemático o aparte), no es un cambio del profesor:
    // la distribución no se vuelve a sortear sola; se muestra el aviso de lista cambiada.
    if (EV.firma && EV.problematicos.length + EV.excluidos.length + EV.movilidad.length !== antes) {
      try { const f = JSON.parse(EV.firma); f.a = EV.problematicos.slice().sort(); f.x = EV.excluidos.slice().sort(); if (f.r || EV.movilidad.length) f.r = EV.movilidad.slice().sort(); if (f.r && !f.r.length) delete f.r; EV.firma = JSON.stringify(f); } catch (e) {}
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

  // Ventana de aviso que hay que cerrar con «Entendido».
  function avisar(titulo, html) {
    const d = $('#dlgAviso');
    $('#dlgTit').textContent = titulo; $('#dlgTxt').innerHTML = html;
    return new Promise(res => { d.onclose = () => res(); if (!d.open) d.showModal(); $('#dlgOk').focus(); });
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
    EV = e; if (!EV.movilidad) EV.movilidad = []; if (!EV.problematicos) EV.problematicos = (EV.adelante || []).slice(); delete EV.adelante; SEL = null; ASIS_EV = null; FIL = { q: '', tipo: 'todos' }; BUSCA_CURSO = '';
    cargarOpc();
    CURSOS = await D.cursos();
    await recargarAlumnos();
    if (!EV.resultado) pasarARectas();
    SALA_VER = EV.salas[0] ? EV.salas[0].codigo : null;
    RES_SALA = SALA_VER;
    PASO = EV.resultado ? 5 : 0;
    $('#inicio').hidden = true; $('#asistente').hidden = false;
    pintar();
  }

  // ---------- pasos ----------
  function validar(k) {
    if (k === 0) { if (!EV.nombre.trim()) return 'Escribe el nombre de la evaluación.'; if (!EV.fecha) return 'Elige la fecha.'; }
    if (k === 1 && !ALUMNOS.length) return 'Elige al menos un curso o paralelo.';
    if (k === 2 && !EV.salas.length) return 'Elige al menos una sala.';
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

  const SIG = ['Siguiente: cursos', 'Siguiente: salas', 'Siguiente: mezcla', 'Siguiente: alumnos', 'Sortear'];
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
    if (i > PASO && PASO === 2) {
      const f = nARendir() - capTotal();
      if (f > 0) await avisar('No todos los alumnos quedan separados', `<p>Con las salas elegidas hay <b>${capTotal()} puestos separados</b> para <b>${nARendir()} alumnos</b>.</p>
        <p>Faltan ${f}, así que algunos alumnos quedarán <b>al lado de otro compañero</b>.</p>
        <p>Para que todos queden separados, agrega otra sala.</p>`);
    }
    await guardar(true);
    PASO = i;
    pintar();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function pintar() {
    pintarPasos();
    [pasoEvaluacion, pasoCursos, pasoSalas, pasoMezcla, pasoAlumnos, pasoResultado][PASO]();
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

  // ---------- 3. salas ----------
  // Separación elegida en el selector: 'auto' o la de la sala (también para las opciones antiguas).
  function sepActual(op) {
    if (op.v === 2) return op.auto ? 'auto' : op.separacion;
    return op.patron === 'todas' ? 'todas' : op.patron === 'sugerido' ? 'sugerido' : op.filaPorMedio ? 'max' : 'zigzag';
  }
  // Las opciones guardadas con la versión anterior pasan a la nueva cuando se cambia algo.
  function opEditable(c) {
    let op = OPC.get(c);
    if (op.v !== 2) {
      const n = S.opcionesAuto();
      Object.assign(n, { auto: false, separacion: sepActual(op), pared: op.pared, filas: op.filas, columnas: op.columnas, asientos: op.asientos, puerta: op.puerta || '' });
      OPC.set(c, n); op = n;
    }
    pasarARectas();
    return op;
  }

  function pasoSalas() {
    const elegidas = new Set(EV.salas.map(s => s.codigo));
    $('#paso').innerHTML = `<div class="tarjeta">
      <h2>Salas</h2>
      <p class="intro">Elige una o más salas. El sistema decide solo cómo usar cada una: busca la forma más separada en que caben todos los alumnos (fila por medio, silla por medio, sin las columnas de la pared) y la vuelve a calcular cada vez que cambias las salas o los cursos. Los alumnos quedan en columnas rectas, las mismas en todas las filas, para que nadie tenga la prueba de otro en la diagonal inmediata.</p>
      <div class="barra" id="barraCap"></div>
      <div class="salas-grid">
        <div class="elegir-salas">${S.GRUPOS.map(g => `<h3>${g.nombre}</h3>` + S.LISTA.filter(s => s.grupo === g.id).map(s =>
          `<label><input type="checkbox" value="${s.codigo}"${elegidas.has(s.codigo) ? ' checked' : ''}><span>${s.nombre}</span><span>${s.capacidad}</span></label>`).join('')).join('')}</div>
        <div><div class="pestanas" id="pestSalas"></div><div class="lienzo" id="lienzo"></div>
          <div class="leyenda" id="leyenda"><span><i></i>Se usa</span><span><i class="pt"></i>Libre, para separar</span><span><i class="es"></i>Columna de la pared</span><span><i class="ma"></i>Bloqueada a mano</span><span><i class="fz"></i>Habilitada a mano</span></div></div>
        <div class="op-sala tarjeta" id="opSala"></div>
      </div>${pie()}</div>`;
    $('#paso .elegir-salas').addEventListener('change', e => {
      const c = e.target.value;
      pasarARectas();
      if (e.target.checked) { EV.salas.push({ codigo: c }); OPC.set(c, opcNueva()); SALA_VER = c; }
      else { EV.salas = EV.salas.filter(s => s.codigo !== c); OPC.delete(c); if (SALA_VER === c) SALA_VER = EV.salas[0] ? EV.salas[0].codigo : null; }
      refrescarSalas();
    });
    $('#pestSalas').addEventListener('click', e => { const b = e.target.closest('[data-sala]'); if (b) { SALA_VER = b.dataset.sala; refrescarSalas(); } });
    $('#lienzo').addEventListener('click', e => {
      if (!SALA_VER) return;
      const p = e.target.closest('.puesto'), f = e.target.closest('.nfila'), c = e.target.closest('.cab');
      if (!p && !f && !c) return;
      const op = opEditable(SALA_VER), m = S.modelo(SALA_VER);
      if (p) { const id = p.dataset.id; if (op.asientos.has(id)) op.asientos.delete(id); else op.asientos.set(id, S.evaluar(m, op).porId[id].disponible ? 'bloq' : 'hab'); }
      else if (f) { const n = +f.dataset.fila; op.filas.has(n) ? op.filas.delete(n) : op.filas.add(n); }
      else { const k = c.dataset.col; op.columnas.has(k) ? op.columnas.delete(k) : op.columnas.add(k); }
      refrescarSalas();
    });
    refrescarSalas();
  }

  function refrescarSalas() {
    if (SALA_VER && !OPC.has(SALA_VER)) SALA_VER = EV.salas[0] ? EV.salas[0].codigo : null;
    autoAjustar();
    const cap = capTotal(), n = nARendir();
    $('#barraCap').innerHTML = EV.salas.length
      ? `Alumnos: <b>${n}</b> · Puestos separados: <b>${cap}</b> en ${EV.salas.length} sala${EV.salas.length > 1 ? 's' : ''} · ${estadoCap(n, l => (l ? 'caben todos y sobran ' + l : 'caben todos'))}`
      : `Alumnos: <b>${n}</b> · Todavía no eliges salas.`;
    $('#pestSalas').innerHTML = EV.salas.map(s => `<button type="button" data-sala="${s.codigo}" aria-selected="${s.codigo === SALA_VER}">${nombreSala(s.codigo)} · ${capSala(s.codigo)}</button>`).join('');
    const op = SALA_VER && OPC.get(SALA_VER);
    $('#leyenda').hidden = !op;
    if (!op) {
      $('#lienzo').innerHTML = '<div class="vacio"><p>Elige una sala en la lista para verla aquí.</p></div>';
      $('#opSala').innerHTML = '<p class="usuario">La separación de cada sala aparece al elegirla.</p>';
    } else {
      const m = S.modelo(SALA_VER), ev = S.evaluar(m, op), sep = sepActual(op), auto = sep === 'auto';
      const manos = op.filas.size + op.columnas.size + op.asientos.size;
      S.dibujar($('#lienzo'), m, ev, { opciones: op, puerta: op.puerta });
      const sel = (id, lista, val, dis) => `<select id="${id}"${dis ? ' disabled' : ''}>${lista.map(([v, t]) => `<option value="${v}"${v === val ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
      const seps = [['auto', 'Automática (recomendada)'], ['max', S.SEPARACIONES.max], ['zigzag', S.SEPARACIONES.zigzag]]
        .concat(m.sala.patronSugerido ? [['sugerido', m.sala.patronSugerido.nombre]] : []).concat([['todas', S.SEPARACIONES.todas]]);
      $('#opSala').innerHTML = `
        <div><h3>${nombreSala(SALA_VER)}</h3><p class="usuario">${esc(m.sala.descripcion)}</p></div>
        <div class="sep-actual"><span class="rotulo">Separación</span><b>${esc(S.textoSeparacion(op))}</b>
          <span class="sep-modo${auto ? ' auto' : ''}">${auto ? 'Elegida por el sistema' : 'Elegida a mano'}</span></div>
        <div class="numeros"><span>Sillas de la sala</span><b>${m.capacidad}</b><span>Se usan</span><b>${ev.disponibles}</b></div>
        <div><h3>Puerta de la sala</h3>${sel('oPuerta', [['', 'No indicada'], ['ad-izq', 'Adelante, a la izquierda'], ['ad-der', 'Adelante, a la derecha'], ['at-izq', 'Atrás, a la izquierda'], ['at-der', 'Atrás, a la derecha']], op.puerta || '')}
          <p class="usuario">Mirando hacia la pizarra. Sirve para sentar cerca de ella, en la primera fila, a quienes tienen movilidad reducida.</p></div>
        <details class="avanzado" id="avanzado"${AVANZADO ? ' open' : ''}><summary>Ajustes avanzados</summary>
          <div class="av-cuerpo">
            <div><h3>Separación</h3>${sel('oSep', seps, sep)}</div>
            <div><h3>Columnas de la pared</h3>${sel('oPared', [['ninguna', 'Usar las columnas de la pared'], ['ambas', 'No usar ninguna de las dos'], ['izq', 'No usar la de la izquierda'], ['der', 'No usar la de la derecha']], op.pared, auto)}
              ${auto ? '<p class="usuario">En modo automático la decide el sistema.</p>' : ''}</div>
            <p class="usuario">Haz clic en una silla, en el número de una fila o en el de una columna para bloquearla o habilitarla. La separación se calcula de nuevo con las sillas que quedan.</p>
            ${EV.salas.length > 1 ? '<button type="button" class="btn" id="oTodas">Usar esta separación en todas las salas</button>' : ''}
            ${!auto ? '<button type="button" class="btn" id="oAuto">Volver a la separación automática</button>' : ''}
            ${manos ? '<button type="button" class="btn" id="oLimpiar">Quitar los bloqueos hechos a mano</button>' : ''}
          </div></details>`;
      $('#avanzado').ontoggle = e => { AVANZADO = e.target.open; };
      $('#oPuerta').onchange = e => { opEditable(SALA_VER).puerta = e.target.value; refrescarSalas(); };
      $('#oSep').onchange = e => { const o = opEditable(SALA_VER); if (e.target.value === 'auto') o.auto = true; else { o.auto = false; o.separacion = e.target.value; } refrescarSalas(); };
      $('#oPared').onchange = e => { const o = opEditable(SALA_VER); o.auto = false; o.pared = e.target.value; refrescarSalas(); };
      if ($('#oAuto')) $('#oAuto').onclick = () => { opEditable(SALA_VER).auto = true; refrescarSalas(); };
      if ($('#oLimpiar')) $('#oLimpiar').onclick = () => { const o = opEditable(SALA_VER); o.filas.clear(); o.columnas.clear(); o.asientos.clear(); refrescarSalas(); };
      if ($('#oTodas')) $('#oTodas').onclick = () => {
        const o = opEditable(SALA_VER);
        EV.salas.forEach(s => { if (s.codigo === SALA_VER) return; const d = opEditable(s.codigo);
          d.auto = o.auto; d.separacion = o.separacion === 'sugerido' && !S.porCodigo[s.codigo].patronSugerido ? 'zigzag' : o.separacion; d.pared = o.pared; });
        toast(o.auto ? 'Todas las salas quedaron con la separación automática.' : 'La misma separación quedó en todas las salas.'); refrescarSalas();
      };
    }
    actualizarPie();
  }

  // ---------- 2. cursos ----------
  function pasoCursos() {
    $('#paso').innerHTML = `<div class="tarjeta">
      <h2>Cursos</h2>
      <p class="intro">Elige los cursos y paralelos que rinden esta evaluación. Puedes elegir cualquier curso del departamento, también varios a la vez. En el paso siguiente eliges las salas y el sistema las ordena para que quepan todos.</p>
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
      autoAjustar();
      pintarCursos();
    });
    pintarCursos();
  }
  function pintarCursos() {
    const q = S.normalizar(BUSCA_CURSO);
    $('#cursos').innerHTML = CURSOS.filter(c => !q || S.normalizar(c.codigo).includes(q)).map(c => {
      const sel = EV.cursos[c.codigo] || [];
      const n = c.paralelos.filter(p => sel.includes(p.paralelo)).reduce((a, p) => a + p.n, 0);
      return `<div class="curso${sel.length ? ' sel' : ''}"><div class="cab"><b>${esc(c.codigo)}</b><span>${sel.length ? n + ' de ' : ''}${c.total} alumnos</span></div>
        <div class="chips-par"><button type="button" class="todo" data-curso="${esc(c.codigo)}" data-par="*" aria-pressed="${sel.length === c.paralelos.length}">Todo el curso</button>
        ${c.paralelos.map(p => `<button type="button" data-curso="${esc(c.codigo)}" data-par="${esc(p.paralelo)}" aria-pressed="${sel.includes(p.paralelo)}">${esc(p.paralelo)} · ${p.n}</button>`).join('')}</div></div>`;
    }).join('') || '<p class="usuario">Ningún curso coincide con la búsqueda.</p>';
    const cap = capTotal(), n = nARendir();
    $('#barraCur').innerHTML = `Alumnos elegidos: <b>${n}</b>${nCursos() ? ` de ${nCursos()} curso${nCursos() > 1 ? 's' : ''}` : ''}` +
      (EV.salas.length && n ? ` · Puestos separados en las salas ya elegidas: <b>${cap}</b> · ${estadoCap(n, l => 'quedan ' + l + ' libres')}` : (n ? ' · En el paso siguiente eliges las salas.' : ''));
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
      <p class="intro">Marca a los alumnos <b>problemáticos</b> (suelen copiar: se sientan adelante y junto al pasillo, donde es más fácil verlos, repartidos entre las salas), a quienes tienen <b>movilidad reducida</b> (primera fila, cerca de la puerta) y a quienes <b>rinden aparte</b> (por ejemplo, con apoyo de inclusión; no aparecen en las listas ni en la vista de los ayudantes). Del resto se encarga el sorteo.</p>
      <p class="nota-prob">La marca de problemático la ven solo los profesores, nunca los ayudantes. Se recuerda por el rol del alumno: aparece en todos sus cursos de matemáticas y en los semestres siguientes, hasta que un profesor la quite.</p>
      <div id="notaPuerta"></div>
      <div class="barra" id="barraAl"></div>
      <div class="filtros"><input class="buscar" id="buscarAl" type="search" placeholder="Buscar por nombre o rol" value="${esc(FIL.q)}">
        ${[['todos', 'Todos'], ['problematicos', 'Problemáticos'], ['movilidad', 'Movilidad reducida'], ['excluidos', 'Rinden aparte']].map(([v, t]) => `<button type="button" data-fil="${v}" aria-pressed="${FIL.tipo === v}">${t}</button>`).join('')}</div>
      <div class="tabla-alumnos"><table><thead><tr><th>Nombre</th><th>Rol</th><th>Curso</th><th>Paralelo</th><th></th></tr></thead><tbody id="tAl"></tbody></table></div>
      ${pie()}</div>`;
    $('#buscarAl').addEventListener('input', e => { FIL.q = e.target.value; pintarAlumnos(); });
    $('#paso .filtros').addEventListener('click', e => { const b = e.target.closest('[data-fil]'); if (b) { FIL.tipo = b.dataset.fil; $('#paso .filtros').querySelectorAll('[data-fil]').forEach(x => x.setAttribute('aria-pressed', x === b)); pintarAlumnos(); } });
    $('#tAl').addEventListener('click', async e => {
      const b = e.target.closest('[data-tog]'); if (!b || b.disabled) return;
      const id = b.closest('tr').dataset.id, t = b.dataset.tog, a = POR_ID[id];
      if (t === 'pr') {
        const marcar = !a.problematico;
        b.disabled = true;
        try {
          const r = await D.marcarProblematico(a, marcar);
          // El mismo alumno puede estar dos veces (dos cursos): se marca en todos.
          const k = S.claveAlumno(a);
          ALUMNOS.forEach(x => { if (S.claveAlumno(x) === k) { x.problematico = marcar; x.marcaProb = r; } });
          toast(marcar ? `${a.nombre} quedó marcado como problemático, también para sus otros cursos y los semestres siguientes.` : `Se quitó la marca de problemático a ${a.nombre}.`);
        } catch (err) { toast(err.message); }
        pintarAlumnos(); return;
      }
      const listas = { mv: 'movilidad', ex: 'excluidos' };
      const lista = EV[listas[t]], i = lista.indexOf(id);
      if (i >= 0) lista.splice(i, 1);
      else {   // movilidad reducida y rinde aparte se excluyen entre sí
        lista.push(id);
        Object.keys(listas).forEach(k => { if (k !== t) EV[listas[k]] = EV[listas[k]].filter(x => x !== id); });
      }
      pintarAlumnos();
    });
    pintarAlumnos();
  }
  function pintarAlumnos() {
    EV.problematicos = ALUMNOS.filter(a => a.problematico).map(a => a.id);
    autoAjustar();
    const q = S.normalizar(FIL.q);
    const lista = ALUMNOS.filter(a => (!q || S.normalizar(a.nombre).includes(q) || a.rol.includes(q)) &&
      (FIL.tipo === 'todos' || (FIL.tipo === 'problematicos' ? a.problematico : EV[FIL.tipo].includes(a.id))));
    const quien = a => a.marcaProb ? ` title="Marcado por ${esc(a.marcaProb.por || 'un profesor')}${a.marcaProb.fecha ? ' el ' + fechaTxt(String(a.marcaProb.fecha).slice(0, 10)) : ''}"` : '';
    $('#tAl').innerHTML = lista.map(a => {
      const pr = !!a.problematico, ex = EV.excluidos.includes(a.id), mv = EV.movilidad.includes(a.id);
      return `<tr data-id="${a.id}" class="${ex ? 'excluido' : ''}${pr ? ' es-prob' : ''}"><td>${esc(a.nombre)}</td><td>${esc(a.rol)}</td><td>${a.curso}</td><td>${a.paralelo}</td>
        <td><div class="acc"><button type="button" class="tog pr" data-tog="pr" aria-pressed="${pr}"${quien(a)}>Problemático</button><button type="button" class="tog mv" data-tog="mv" aria-pressed="${mv}">Movilidad reducida</button><button type="button" class="tog ex" data-tog="ex" aria-pressed="${ex}">Rinde aparte</button></div></td></tr>`;
    }).join('') || '<tr><td colspan="5" class="usuario">Nadie coincide con el filtro.</td></tr>';
    const cap = capTotal(), n = nARendir();
    const sinPuerta = EV.movilidad.length ? EV.salas.filter(x => !OPC.get(x.codigo).puerta).map(x => nombreSala(x.codigo)) : [];
    $('#notaPuerta').innerHTML = sinPuerta.length ? `<div class="advertencia"><b>Falta indicar la puerta de ${sinPuerta.join(', ')}.</b> Hazlo en el paso Salas para sentar cerca de ella a quienes tienen movilidad reducida. Si no, quedan en la primera fila, en la orilla.</div>` : '';
    $('#barraAl').innerHTML = `A sentar: <b>${n}</b> · Problemáticos: <b>${EV.problematicos.length}</b>${EV.movilidad.length ? ` · Movilidad reducida: <b>${EV.movilidad.length}</b>` : ''} · Rinden aparte: <b>${EV.excluidos.length}</b> · Puestos separados: <b>${cap}</b>` +
      ` · ${estadoCap(n, () => 'caben todos')}`;
    actualizarPie();
  }

  // ---------- 6. resultado ----------
  // Lo que, si cambia, obliga a sortear de nuevo. La puerta y la movilidad reducida solo cuentan si hay
  // alumnos marcados (así las distribuciones guardadas antes no se vuelven a sortear solas).
  const firma = () => {
    const mov = (EV.movilidad || []).length;
    const op = c => { const j = S.opcionesAJson(OPC.get(c)); if (!mov || !j.puerta) delete j.puerta; return j; };
    return JSON.stringify(Object.assign({ s: EV.salas.map(s => [s.codigo, op(s.codigo)]), c: EV.cursos, m: EV.mezcla, a: (EV.problematicos || []).slice().sort(), x: EV.excluidos.slice().sort() },
      mov ? { r: EV.movilidad.slice().sort() } : {}));
  };

  const conMarcas = a => Object.assign({}, a, { problematico: !!a.problematico, excluir: EV.excluidos.includes(a.id), movilidad: (EV.movilidad || []).includes(a.id) });
  async function sortear(semilla) {
    HIST = await D.historial(EV.cursos, EV.id);
    pasarARectas();
    const reglas = {};
    // Las reglas de mezcla se aplican siempre; el profesor no las ve ni las cambia.
    Object.keys(S.REGLAS_BASE).forEach(k => { reglas[k] = S.REGLAS_BASE[k]; });
    const alumnos = ALUMNOS.map(conMarcas);
    const r = S.sortear({
      alumnos, reglas, historial: HIST, semilla,
      salas: EV.salas.map(s => ({ codigo: s.codigo, opciones: OPC.get(s.codigo), llenado: EV.mezcla.llenado })),
      reparto: EV.mezcla.reparto, llenarSalas: EV.mezcla.llenarSalas
    });
    EV.semilla = semilla;
    EV.resultado = { semilla, salas: r.salas.map(s => ({ codigo: s.codigo, asignacion: s.asignacion, metricas: s.metricas })), sinPuesto: r.sinPuesto };
    EV.problematicos = ALUMNOS.filter(a => a.problematico).map(a => a.id);
    EV.firma = firma();
    EV.manual = false;
    if (!EV.resultado.salas.some(s => s.codigo === RES_SALA)) RES_SALA = EV.resultado.salas[0].codigo;
    await guardar(true);
    if (r.extra) avisoExtras(r);
  }
  // Ventana de aviso cuando no todos quedan separados (una vez por cada situación distinta).
  function avisoExtras(r) {
    const cuantos = r.salas.filter(s => s.extra).map(s => [s.codigo, S.conVecinoAlLado(S.modelo(s.codigo), Object.keys(s.asignacion)).length]).filter(x => x[1]);
    const por = cuantos.map(([c, k]) => nombreSala(c) + ': ' + k), n = cuantos.reduce((t, x) => t + x[1], 0);
    if (!n) return;
    const clave = EV.id + '|' + por.join(',');
    if (clave === ULT_AVISO) return;
    ULT_AVISO = clave;
    setTimeout(() => avisar('No todos los alumnos quedan separados', `<p>No alcanzaban los puestos separados: <b>${n} alumnos quedaron con un compañero al lado</b>.</p>
      <p>${por.length > 1 ? 'Por sala' : 'Sala'}: ${esc(por.join(' · '))}.</p><p>Si quieres que todos queden separados, vuelve al paso Salas y agrega otra sala.</p>`), 60);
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
    await cargarAsistencia();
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
    // Salas donde no alcanzaron los puestos separados y cuántos alumnos quedaron con alguien al lado.
    // (No cuenta la de movilidad reducida en la primera fila: esa silla se eligió a propósito.)
    const extraDe = c => { const m = S.modelo(c), ev = S.evaluar(m, OPC.get(c)), as = asignacionDe(c); return Object.keys(as).filter(pid => !ev.porId[pid].disponible && !(m.porId[pid].fila === 1 && EV.movilidad.includes(as[pid]))).length; };
    const extras = R.salas.filter(s => extraDe(s.codigo)).map(s => [s.codigo, S.conVecinoAlLado(S.modelo(s.codigo), Object.keys(s.asignacion)).length]).filter(x => x[1]);
    const nExtra = extras.reduce((t, x) => t + x[1], 0);
    // ¿Faltaron puestos separados, o quedaron juntos solo por cambios hechos a mano?
    const faltaron = extras.some(([c]) => Object.keys(asignacionDe(c)).length > capSala(c));
    // ¿Cambió la lista del curso después de hacer la distribución (retiros, botón de pánico, alumnos nuevos)?
    const conPuesto = new Set(R.salas.flatMap(s => Object.values(s.asignacion)).concat(R.sinPuesto || []));
    const yaNo = [...conPuesto].filter(id => !POR_ID[id]).length;
    const sinUbicar = ALUMNOS.filter(a => !conPuesto.has(a.id) && !EV.excluidos.includes(a.id)).length;
    const cambioLista = yaNo || sinUbicar ? `<div class="aviso aviso-lista" role="status"><b>La lista del curso cambió desde que se hizo esta distribución.</b>
      ${[yaNo && `${yaNo} ${yaNo === 1 ? 'alumno ya no está' : 'alumnos ya no están'} en la lista (su puesto queda vacío)`, sinUbicar && `${sinUbicar} ${sinUbicar === 1 ? 'alumno nuevo no tiene' : 'alumnos nuevos no tienen'} puesto`].filter(Boolean).join(' y ')}.
      ${sinUbicar ? 'Puedes ubicar solo a los nuevos en los puestos libres, sin mover a nadie más, o sortear de nuevo a todos' : 'Puedes quitarlos de la distribución sin mover a nadie más, o sortear de nuevo a todos'}${EV.estado === 'publicada' ? '. El código y el link de los ayudantes muestran el cambio sin enviarlos otra vez' : ''}.
      <span class="aviso-acc"><button type="button" class="btn prim" id="btnSoloNuevos">${sinUbicar ? 'Ubicar solo a los nuevos' : 'Quitar a quienes ya no están'}</button>
      <button type="button" class="btn" id="btnListaNueva">Sortear de nuevo a todos</button></span></div>` : '';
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
          ${nExtra ? `<span class="av-t">· con un compañero al lado ${nExtra}</span>` : ''}
          ${R.sinPuesto.length ? `<span class="mal-t">· sin puesto ${R.sinPuesto.length}</span>` : ''}
        </div>
        ${nExtra ? `<div class="advertencia"><b>${faltaron ? 'No alcanzaban los puestos separados.' : 'Hay alumnos juntos por los cambios hechos a mano.'}</b> ${nExtra} alumnos quedan con un compañero al lado (${extras.map(([c, k]) => nombreSala(c) + ': ' + k).join(', ')}).${faltaron ? ' Para separarlos a todos, agrega otra sala.' : ''}</div>` : ''}
        <div class="res-grid">
          <div>
            <div class="pestanas" id="pestRes">${R.salas.map(s => `<button type="button" data-sala="${s.codigo}" aria-selected="${s.codigo === RES_SALA}">${nombreSala(s.codigo)} · ${Object.keys(s.asignacion).length}</button>`).join('')}</div>
            <div class="colores leyenda" style="margin:0 0 10px">${grupos.map(g => `<span><i style="background:${color.get(g)};border-color:${color.get(g)}"></i>${g}</span>`).join('')}${ALUMNOS.some(a => a.problematico) ? '<span><i class="lg-prob"></i>Problemático</span>' : ''}${EV.movilidad.length ? '<span><i style="box-shadow:inset 0 0 0 2px var(--ok)"></i>Movilidad reducida</span>' : ''}</div>
            <div class="lienzo" id="lienzoRes"></div>
            <p class="ayuda-res" id="ayudaSel">${SEL ? 'Ahora haz clic en otro puesto, de esta u otra sala, para intercambiar o mover.' : 'Para cambiar a alguien de puesto, arrástralo a cualquier silla: si está vacía, queda ahí; si está ocupada, los dos se intercambian. Para llevarlo a otra sala, déjalo un momento sobre la pestaña de esa sala. También sirve hacer clic en el alumno y luego en el otro puesto.'}</p>
          </div>
          <div class="tarjeta lista-sala"><table><thead><tr><th>Alumno</th><th class="n">Fila</th></tr></thead><tbody id="listaRes"></tbody></table></div>
        </div>
        <div class="pie">
          <div><button type="button" class="btn" data-ir="-1">Atrás</button></div>
          <div class="der">
            <span class="descargas"><span>Lista del curso</span><button type="button" class="btn" id="btnPdf">PDF</button><button type="button" class="btn" id="btnExcel">Excel</button></span>
            <span class="descargas"><span>Para firmar</span><button type="button" class="btn" id="btnFirmas" title="Plano de cada sala con el nombre de cada alumno en su puesto y una línea para que firme">Plano PDF</button></span>
            <button type="button" class="btn" id="btnResortear">Sortear de nuevo</button>
            <button type="button" class="btn" id="btnGuardar">Guardar</button>
            <button type="button" class="btn prim" id="btnPublicar">${EV.estado === 'publicada' ? 'Guardar y actualizar link' : 'Publicar'}</button>
          </div>
        </div>
      </div>
      ${htmlAsistencia()}`;

    // sala visible
    const m = S.modelo(RES_SALA), asig = asignacionDe(RES_SALA);
    const ev = S.evaluar(m, OPC.get(RES_SALA));
    // Con el sorteo hecho, a cualquier silla vacía se puede llevar a un alumno: todas se ven libres, menos las bloqueadas a mano.
    m.asientos.forEach(a => { if (!asig[a.id] && ev.porId[a.id].motivo !== 'manual') ev.porId[a.id] = { disponible: true, motivo: null }; });
    const juntos = new Set(S.conVecinoAlLado(m, Object.keys(asig)));
    const et = new Map();
    Object.entries(asig).forEach(([pid, aid]) => {
      const a = POR_ID[aid]; if (!a) return;
      const g = a.curso + ' ' + a.paralelo;
      et.set(pid, {
        l1: corto(a), l2: a.paralelo, color: color.get(g),
        clase: (a.problematico ? 'problematico' : EV.movilidad.includes(aid) ? 'movilidad' : '') + (SEL && SEL.codigo === RES_SALA && SEL.pid === pid ? ' sel-origen' : ''),
        titulo: `${a.nombre} · rol ${a.rol} · ${a.curso} paralelo ${a.paralelo} · ${S.ubicacion(m, pid).largo}${juntos.has(pid) ? ' · con un compañero al lado' : ''}`
      });
    });
    S.dibujar($('#lienzoRes'), m, ev, { etiquetas: et, maxU: 64, puerta: OPC.get(RES_SALA).puerta });
    $('#listaRes').innerHTML = Object.entries(asig).map(([pid, aid]) => ({ pid, a: POR_ID[aid] })).filter(x => x.a)
      .sort((x, y) => x.a.nombre.localeCompare(y.a.nombre, 'es'))
      .map(x => `<tr data-pid="${x.pid}" class="${SEL && SEL.pid === x.pid && SEL.codigo === RES_SALA ? 'sel' : ''}"><td>${esc(x.a.nombre)}</td><td class="n">${m.porId[x.pid].fila}</td></tr>`).join('');

    $('#pestRes').onclick = e => { const b = e.target.closest('[data-sala]'); if (b) { RES_SALA = b.dataset.sala; pintarResultado(); } };
    $('#lienzoRes').onclick = e => { if (Date.now() < sinClicHasta) return; const p = e.target.closest('.puesto'); if (p) clicPuesto(p.dataset.id); };
    prepararArrastre();
    $('#listaRes').onclick = e => { const r = e.target.closest('[data-pid]'); if (r) clicPuesto(r.dataset.pid); };
    $('#btnResortear').onclick = async () => {
      if (EV.manual && !confirm('Se pierden los cambios hechos a mano. ¿Sortear de nuevo?')) return;
      SEL = null; await sortear(semillaNueva()); pintarResultado(); toast('Nuevo sorteo listo.');
    };
    $('#btnGuardar').onclick = () => guardar(false);
    if ($('#btnAsisAct')) $('#btnAsisAct').onclick = async () => { await cargarAsistencia(); pintarResultado(); toast('Asistencia actualizada.'); };
    if ($('#btnListaNueva')) $('#btnListaNueva').onclick = () => $('#btnResortear').click();
    if ($('#btnSoloNuevos')) $('#btnSoloNuevos').onclick = ubicarSoloNuevos;
    $('#btnPdf').onclick = () => {
      S.descargarPdf(S.pdfListas(EV, POR_ID), `Lista ${EV.nombre} ${EV.fecha}`);
      toast('Lista descargada: una página por paralelo, con la sala de cada alumno.');
    };
    $('#btnFirmas').onclick = () => {
      volcarOpc();
      S.descargarPdf(S.pdfPlanoFirmas(EV, POR_ID), `Plano para firmar ${EV.nombre} ${EV.fecha}`);
      toast('Plano descargado: una hoja por sala (o por sector), con el nombre de cada alumno en su puesto y una línea para firmar.');
    };
    $('#btnExcel').onclick = () => {
      const asis = asistenciaPorAlumno();
      S.descargarExcel(S.excelListas(EV, POR_ID, asis.size ? asis : null), `Lista ${EV.nombre} ${EV.fecha}`);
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


  // Lista cambiada: deja a todos en su puesto, quita a quienes ya no están y sienta solo a los nuevos.
  async function ubicarSoloNuevos() {
    const R = EV.resultado;
    let quitados = 0;
    R.salas.forEach(s => Object.keys(s.asignacion).forEach(pid => { if (!POR_ID[s.asignacion[pid]]) { delete s.asignacion[pid]; quitados++; } }));
    const sentados = new Set(R.salas.flatMap(s => Object.values(s.asignacion)));
    const nuevos = ALUMNOS.filter(a => !sentados.has(a.id) && !EV.excluidos.includes(a.id)).map(conMarcas);
    const porId = Object.fromEntries(ALUMNOS.map(a => [a.id, conMarcas(a)]));
    const r = S.ubicarNuevos({ resultado: R, nuevos, porId, historial: HIST, semilla: semillaNueva(),
      salas: EV.salas.map(s => ({ codigo: s.codigo, opciones: OPC.get(s.codigo) })) });
    R.sinPuesto = r.sinPuesto;
    S.medirResultado(R, POR_ID, HIST);
    SEL = null;
    await guardar(true);
    pintarResultado();
    const partes = [r.ubicados.length && `${r.ubicados.length} ${r.ubicados.length === 1 ? 'alumno nuevo quedó' : 'alumnos nuevos quedaron'} en puestos libres`,
      quitados && `se ${quitados === 1 ? 'quitó 1 alumno' : 'quitaron ' + quitados + ' alumnos'} que ya no está${quitados === 1 ? '' : 'n'} en la lista`,
      r.sinPuesto.length && `${r.sinPuesto.length} sin puesto: agrega otra sala`].filter(Boolean);
    toast((partes.join('; ') || 'No había cambios') + '. Los demás siguen en su puesto.');
  }

  // ---------- asistencia marcada por los ayudantes ----------
  async function cargarAsistencia() {
    ASIS_EV = null;
    if (!EV || !EV.id || EV.estado !== 'publicada' || !D.asistencia) return;
    try { ASIS_EV = await D.asistencia(EV.id); } catch (e) { ASIS_EV = null; }
  }
  const hhmm = iso => { const d = new Date(iso); return isNaN(d) ? '' : String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  // Asistencia por alumno: «Presente» o «Ausente», solo en las salas donde los ayudantes la tomaron.
  function asistenciaPorAlumno() {
    const A = ASIS_EV, out = new Map();
    if (!A || !EV.resultado) return out;
    const pres = new Set(A.presentes || []);
    EV.resultado.salas.forEach(s => {
      const ids = Object.values(s.asignacion);
      if (!ids.some(id => pres.has(id)) && !(A.salas || {})[s.codigo]) return;   // sala sin asistencia
      ids.forEach(id => out.set(id, pres.has(id) ? 'Presente' : 'Ausente'));
    });
    return out;
  }
  function htmlAsistencia() {
    const A = ASIS_EV;
    if (!A || (!(A.presentes || []).length && !Object.keys(A.salas || {}).length)) return '';
    const por = asistenciaPorAlumno(), R = EV.resultado;
    const filasSala = R.salas.map(s => {
      const ids = Object.values(s.asignacion).filter(id => POR_ID[id]), c = (A.salas || {})[s.codigo];
      if (!ids.some(id => por.has(id))) return `<tr><td>${nombreSala(s.codigo)}</td><td class='n'>—</td><td class='n'>—</td><td><span class='usuario'>sin asistencia</span></td></tr>`;
      const p = ids.filter(id => por.get(id) === 'Presente').length;
      const cont = c ? (c.contados === c.marcados ? `<span class='ok-t'>contaron ${c.contados}: coincide</span>` : `<span class='av-t'>contaron ${c.contados}, había ${c.marcados} marcados</span>`) + ` <span class='usuario'>· ${hhmm(c.hora)}</span>`
        : '<span class="usuario">sin confirmar</span>';
      return `<tr><td>${nombreSala(s.codigo)}</td><td class='n'>${p}</td><td class='n'>${ids.length - p}</td><td>${cont}</td></tr>`;
    });
    const grupos = new Map();
    por.forEach((v, id) => {
      const a = POR_ID[id]; if (!a) return;
      const k = a.curso + ' · paralelo ' + a.paralelo;
      if (!grupos.has(k)) grupos.set(k, { p: 0, aus: [] });
      if (v === 'Presente') grupos.get(k).p++; else grupos.get(k).aus.push(a);
    });
    const ks = [...grupos.keys()].sort((x, y) => x.localeCompare(y, 'es', { numeric: true }));
    const nAus = ks.reduce((t, k) => t + grupos.get(k).aus.length, 0);
    return `<div class='tarjeta asis-res'>
      <div class='inicio-cab'><div><h2>Asistencia</h2><p>La marcan los ayudantes en su teléfono, revisando el carnet de cada alumno en su puesto.</p></div><button type='button' class='btn' id='btnAsisAct'>Actualizar</button></div>
      <div class='asis-grid'>
        <table class='tabla-asis'><thead><tr><th>Sala</th><th class='n'>Presentes</th><th class='n'>Ausentes</th><th>Certámenes contados</th></tr></thead><tbody>${filasSala.join('')}</tbody></table>
        <table class='tabla-asis'><thead><tr><th>Curso y paralelo</th><th class='n'>Presentes</th><th class='n'>Ausentes</th></tr></thead><tbody>${ks.map(k => `<tr><td>${esc(k)}</td><td class='n'>${grupos.get(k).p}</td><td class='n'>${grupos.get(k).aus.length}</td></tr>`).join('')}</tbody></table>
      </div>
      ${nAus ? `<details class='asis-aus'><summary>Ver ausentes (${nAus})</summary>${ks.filter(k => grupos.get(k).aus.length).map(k => `<h3>${esc(k)}</h3><ul>${grupos.get(k).aus.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map(a => `<li>${esc(a.nombre)}</li>`).join('')}</ul>`).join('')}</details>` : ''}
      <p class='ayuda-res'>La lista en Excel trae una columna con la asistencia de cada alumno.</p>
    </div>`;
  }

  async function clicPuesto(pid) {
    const asig = asignacionDe(RES_SALA);
    if (!SEL) {
      if (!asig[pid]) { toast('Primero haz clic en un alumno.'); return; }
      SEL = { codigo: RES_SALA, pid }; pintarResultado(); return;
    }
    if (SEL.codigo === RES_SALA && SEL.pid === pid) { SEL = null; pintarResultado(); return; }
    const o = SEL;
    SEL = null;
    await mover(o, { codigo: RES_SALA, pid });
  }

  // Mueve al alumno del puesto o al puesto d; si d estaba ocupado, los dos se intercambian.
  async function mover(o, d) {
    const asig = asignacionDe(d.codigo), origen = asignacionDe(o.codigo);
    if (o.codigo === d.codigo && o.pid === d.pid) { pintarResultado(); return; }
    const ev = S.evaluar(S.modelo(d.codigo), OPC.get(d.codigo)).porId[d.pid];
    if (!asig[d.pid] && ev.motivo === 'manual') { pintarResultado(); toast('Esa silla la bloqueaste a mano en el paso Salas.'); return; }
    const a = origen[o.pid], b = asig[d.pid];
    if (!a) { pintarResultado(); return; }
    asig[d.pid] = a;
    if (b) origen[o.pid] = b; else delete origen[o.pid];
    EV.manual = true;
    S.medirResultado(EV.resultado, POR_ID, HIST);
    await guardar(true);
    pintarResultado();
    toast(b ? `Se intercambiaron ${corto(POR_ID[a])} y ${corto(POR_ID[b])}` : `${POR_ID[a].nombre} cambió de puesto`);
  }


  // ---------- arrastrar a un alumno a otro puesto ----------
  // Se suelta sobre otro puesto (si está ocupado, los dos se intercambian). Para llevarlo a otra sala,
  // se deja un momento sobre la pestaña de esa sala. El clic en un alumno y luego en otro puesto sigue sirviendo.
  let ARR = null, sinClicHasta = 0;
  function prepararArrastre() {
    const lz = $('#lienzoRes'); if (!lz) return;
    lz.onpointerdown = e => {
      if (e.button !== 0 || ARR) return;
      const p = e.target.closest('.puesto.nombre'); if (!p) return;
      ARR = { codigo: RES_SALA, pid: p.dataset.id, x0: e.clientX, y0: e.clientY, activo: false, el: null, destino: null, tab: null };
    };
  }
  function limpiarMarcasArrastre() { document.querySelectorAll('#lienzoRes .destino, #lienzoRes .origen-arr').forEach(x => x.classList.remove('destino', 'origen-arr')); }
  document.addEventListener('pointermove', e => {
    if (!ARR) return;
    if (!ARR.activo) {
      if (Math.hypot(e.clientX - ARR.x0, e.clientY - ARR.y0) < 6) return;
      const a = POR_ID[asignacionDe(ARR.codigo)[ARR.pid]]; if (!a) { ARR = null; return; }
      ARR.activo = true;
      if (SEL) { SEL = null; const h = $('#ayudaSel'); if (h) h.textContent = ''; document.querySelectorAll('#lienzoRes .sel-origen').forEach(x => x.classList.remove('sel-origen')); }
      const g = document.createElement('div'); g.className = 'arrastre-fantasma'; g.textContent = a.nombre; document.body.appendChild(g); ARR.el = g;
      document.body.classList.add('arrastrando');
      const o = document.querySelector(`#lienzoRes .puesto[data-id="${ARR.pid}"]`); if (o) o.classList.add('origen-arr');
    }
    e.preventDefault();
    ARR.el.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 12}px)`;
    const bajo = document.elementFromPoint(e.clientX, e.clientY);
    const p = bajo && bajo.closest('#lienzoRes .puesto');
    const dest = p && !(ARR.codigo === RES_SALA && p.dataset.id === ARR.pid) ? p.dataset.id : null;
    if (dest !== ARR.destino) { limpiarMarcasArrastre(); if (dest) p.classList.add('destino'); if (ARR.codigo === RES_SALA) { const o = document.querySelector(`#lienzoRes .puesto[data-id="${ARR.pid}"]`); if (o) o.classList.add('origen-arr'); } ARR.destino = dest; }
    const tab = bajo && bajo.closest('#pestRes [data-sala]');
    if (tab && tab.dataset.sala !== RES_SALA) {
      if (!ARR.tab || ARR.tab.sala !== tab.dataset.sala) {
        if (ARR.tab) clearTimeout(ARR.tab.t);
        const sala = tab.dataset.sala;
        ARR.tab = { sala, t: setTimeout(() => { if (ARR && ARR.activo) { RES_SALA = sala; ARR.destino = null; ARR.tab = null; pintarResultado(); } }, 450) };
      }
    } else if (ARR.tab) { clearTimeout(ARR.tab.t); ARR.tab = null; }
  }, { passive: false });
  function terminarArrastre(soltar) {
    const A = ARR; ARR = null;
    if (!A) return;
    if (A.tab) clearTimeout(A.tab.t);
    if (!A.activo) return;
    sinClicHasta = Date.now() + 350;   // el clic que sigue al soltar no cuenta
    A.el.remove(); document.body.classList.remove('arrastrando'); limpiarMarcasArrastre();
    if (soltar && A.destino) mover({ codigo: A.codigo, pid: A.pid }, { codigo: RES_SALA, pid: A.destino });
  }
  document.addEventListener('pointerup', () => terminarArrastre(true));
  document.addEventListener('pointercancel', () => terminarArrastre(false));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && ARR && ARR.activo) terminarArrastre(false); });

  // ---------- eventos generales ----------
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-ir]');
    if (b && !b.disabled && (b.closest('#paso') || b.closest('#pasos') || b.closest('#asistente'))) ir(b.dataset.ir);
  });
  let tRes = null;
  window.addEventListener('resize', () => { clearTimeout(tRes); tRes = setTimeout(() => { if (EV && PASO === 2) refrescarSalas(); else if (EV && PASO === 5 && EV.resultado) pintarResultado(); }, 150); });

  // Errores de conexión que no se atraparon en otro lado: se avisan sin romper la página.
  window.addEventListener('unhandledrejection', e => { if (e.reason && e.reason.message && e.reason.estado !== 401) toast(e.reason.message); });

  (async () => {
    await S.Sesion.exigir();   // pide usuario y clave si hace falta
    // La misma página sirve a la coordinación: en modo administración se abre ese panel.
    if (S.Sesion.modo() === 'admin') { await S.Admin.iniciar(); return; }
    try { await verInicio(); } catch (e) { toast(e.message); }
  })();
})();
