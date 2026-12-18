/* =====================================================================
   Link del ayudante (fase 2c): ayudante.html#CODIGO
   Vista de solo lectura de una evaluación publicada. Muestra cada sala con
   los nombres, la hora actual y la de término (con reloj abatible), un
   buscador de alumnos, modo proyección e impresión de respaldo.
   Se actualiza sola si el profesor cambia algo. Los datos de los alumnos
   solo viven en la memoria de la página: no se guardan en el computador.
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Salas, D = S.Datos;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pad2 = n => String(n).padStart(2, '0');
  const REVISAR_CADA = 20000;   // ms entre revisiones de cambios (en el teléfono, cada 8 s: asistencia de los otros ayudantes)
  const ULTIMOS = 600;          // segundos finales en que se muestra la cuenta regresiva

  let CODIGO = '', V = null, SALA = null, MARCA = null, RELOJ = false, PROY = false;
  let TERM = '', REVISADO = null, SIN_RED = false, tRevisar = null, tReloj = null;
  const COLOR = new Map();

  // ---------- utilidades ----------
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 4200);
  }
  const hhmm = d => pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  const fechaTxt = f => { if (!f) return ''; const [y, m, d] = f.split('-'); return `${d}-${m}-${y}`; };
  const clave = a => a.nombre + '|' + a.curso + '|' + a.paralelo;
  const nombreSala = c => S.porCodigo[c].nombre;
  function partesNombre(a) {
    const t = String(a.nombre).trim().split(/\s+/);
    const ap = a.apellidos && a.apellidos[0] ? a.apellidos[0] : (t.length <= 2 ? t[t.length - 1] : t[t.length - 2]);
    return { nombre: t[0], apellido: t.length > 1 ? ap : '' };
  }
  const variosCursos = () => new Set([...V.salas.flatMap(s => Object.values(s.puestos)), ...V.aparte].map(a => a.curso)).size > 1;
  const grupo = a => a.curso + ' ' + a.paralelo;

  const ubicacion = S.ubicacion;


  // ---------- portada (sin código, código malo, expirado o retirado) ----------
  function portada(msg, conFormulario) {
    V = null; MARCA = null; TOMANDO = false; document.body.classList.remove('tomando'); ASIS.clear(); PEND.clear();
    if ($('#asist')) $('#asist').hidden = true;
    clearInterval(tReloj); clearInterval(tEspera); clearInterval(tRevisar);
    $('#vista').hidden = true; $('#portada').hidden = false;
    $('#portadaMsg').textContent = msg;
    $('#portadaTitulo').textContent = 'Distribución de salas';
    $('#espera').hidden = true;
    $('#formCodigo').hidden = conFormulario === false;
    $('#codigoIn').value = S.codigoLegible(CODIGO);
    // No deja nombres en la página: si se retiró o expiró, se borra todo lo dibujado.
    ['#impresion', '#plano', '#lista', '#resultados', '#leyenda', '#leyendaProy', '#pestanas'].forEach(s => { $(s).innerHTML = ''; });
    $('#buscar').value = '';
    if (PROY) proyectar(false);
    document.title = 'Distribución de salas · Ayudantes';
  }
  $('#formCodigo').addEventListener('submit', e => {
    e.preventDefault();
    const c = $('#codigoIn').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!c) { $('#codigoIn').focus(); return; }
    if (location.hash.slice(1) === c) iniciar(); else location.hash = c;
  });

  // ---------- espera: el link abre 15 minutos antes del inicio ----------
  let tEspera = null;
  // Diferencia entre el reloj del servidor y el de este computador: la cuenta
  // regresiva usa la hora del servidor, así un reloj adelantado no abre antes.
  let DESFASE = 0;
  const ahoraServidor = () => new Date(Date.now() + DESFASE);
  function espera(v) {
    portada('', false);
    const abre = new Date(v.abre);
    if (v.ahora) DESFASE = Date.parse(v.ahora) - Date.now();
    $('#portadaTitulo').textContent = v.nombre;
    $('#portadaMsg').textContent = `La distribución se abre el ${fechaTxt(v.fecha)} a las ${hhmm(abre)}, ${D.MINUTOS_ANTES} minutos antes del inicio (${v.horaInicio}).`;
    $('#espera').hidden = false;
    const tic = () => {
      const seg = Math.ceil((abre - ahoraServidor()) / 1000);
      if (seg <= 0) {
        clearInterval(tEspera);
        // Si el servidor aún no abre (relojes casi iguales), reintenta en unos segundos sin insistir.
        if (Date.now() - (espera.ultimo || 0) < 5000) { setTimeout(iniciar, 5000); return; }
        espera.ultimo = Date.now(); iniciar(); return;
      }
      const h = Math.floor(seg / 3600), m = Math.floor(seg % 3600 / 60), s = seg % 60;
      $('#esperaCuenta').textContent = h ? `${h} h ${pad2(m)} min` : `${pad2(m)}:${pad2(s)}`;
    };
    tic(); tEspera = setInterval(tic, 1000);
    // Por si el profesor cambia la fecha u hora mientras se espera.
    tRevisar = setInterval(async () => {
      try { const n = await D.publicoPorCodigo(CODIGO); if (!n || !n.antes || n.abre !== v.abre) iniciar(); } catch (e) { /* se reintenta */ }
    }, 60000);
  }

  // ---------- carga ----------
  const leerCodigo = () => decodeURIComponent(location.hash.slice(1)).toUpperCase().replace(/[^A-Z0-9]/g, '');

  async function iniciar() {
    CODIGO = leerCodigo();
    SALA = null; MARCA = null;
    if (!CODIGO) return portada('Escribe el código que te envió el profesor.');
    let v;
    try { v = await D.publicoPorCodigo(CODIGO); } catch (e) { return portada('No se pudo conectar. Revisa la conexión y vuelve a intentar.'); }
    if (!v) return portada('No hay ninguna evaluación publicada con ese código. Revisa el link o pide uno nuevo al profesor.');
    if (v.expirada) return portada(`El link de «${v.nombre}» ya expiró: funciona hasta el día siguiente a la evaluación.`);
    if (v.antes) return espera(v);
    $('#portada').hidden = true; $('#vista').hidden = false;
    cargar(v);
    TERM = terminoGuardado() || V.horaTermino || '';
    $('#termino').value = TERM;
    reloj();
    clearInterval(tReloj); tReloj = setInterval(reloj, 500);
    REVISADO = new Date(); SIN_RED = false; pintarEstado();
    clearInterval(tRevisar); tRevisar = setInterval(revisar, TELEFONO ? 8000 : REVISAR_CADA);
  }

  function cargar(v) {
    V = v;
    if (TELEFONO) { prepararTelefono(); tomarAsistencia(v); }
    V.salas.forEach(s => { s.m = S.modelo(s.codigo); s.ev = S.evaluar(s.m, S.opcionesBase()); });
    const grupos = [...new Set([...V.salas.flatMap(s => Object.values(s.puestos)), ...V.aparte].map(grupo))].sort();
    COLOR.clear(); grupos.forEach((g, i) => COLOR.set(g, S.PALETA[i % S.PALETA.length]));
    if (!SALA || !V.salas.some(s => s.codigo === SALA)) SALA = V.salas[0] ? V.salas[0].codigo : null;
    if (MARCA) {   // si el profesor movió al alumno marcado, la vista lo sigue a su sala nueva
      const donde = V.salas.find(s => Object.values(s.puestos).some(a => clave(a) === MARCA));
      if (donde) SALA = donde.codigo; else MARCA = null;
    }
    document.title = V.nombre + ' · Ayudantes';
    $('#tNombre').textContent = V.nombre;
    $('#tSub').textContent = `${fechaTxt(V.fecha)} · ${V.horaInicio}–${V.horaTermino} · ${V.salas.map(s => nombreSala(s.codigo)).join(', ')}`;
    pintar();
  }

  // ---------- dibujo ----------
  function pintar() {
    if (!V) return;
    $('#pestanas').innerHTML = V.salas.length > 1 ? V.salas.map(s =>
      `<button type="button" data-sala="${s.codigo}" aria-selected="${s.codigo === SALA}">${nombreSala(s.codigo)} <span>${Object.keys(s.puestos).length}</span></button>`).join('') : '';
    $('#pestanas').hidden = V.salas.length < 2;
    pintarPlano();
    pintarLista();
    buscar();
    if (TELEFONO) pintarAsist();
  }

  function salaActual() { return V ? V.salas.find(s => s.codigo === SALA) : null; }

  function etiquetas(s) {
    const varios = variosCursos(), et = new Map(), pres = TELEFONO ? presentesDe(s.codigo) : null;
    Object.entries(s.puestos).forEach(([pid, a]) => {
      const p = partesNombre(a), u = ubicacion(s.m, pid);
      et.set(pid, {
        l1: p.nombre, l2: p.apellido, l3: varios ? a.curso + ' · ' + a.paralelo : a.paralelo,
        color: COLOR.get(grupo(a)), clase: (MARCA === clave(a) ? 'marcado' : '') + (pres && pres.has(pid) ? ' presente' : ''),
        titulo: `${a.nombre} · ${a.curso} paralelo ${a.paralelo} · ${u.largo}`
      });
    });
    return et;
  }

  function pintarPlano() {
    const s = salaActual(); if (!s) return;
    const cont = $('#plano');
    // Al proyectar, la sala completa cabe en la pantalla; en la vista normal se ajusta al ancho.
    // Proyectando: la silla crece hasta que la sala llena el ancho o el alto de la pantalla.
    const alto = PROY ? Math.max(280, window.innerHeight - cont.getBoundingClientRect().top - 6) : 0;
    S.dibujar(cont, s.m, s.ev, { etiquetas: etiquetas(s), maxU: PROY ? 600 : 84, maxAlto: alto, lectura: true,
      ancho: PROY ? document.documentElement.clientWidth - 16 : undefined, estirar: PROY ? 2.6 : 1, compacto: PROY, sinTercera: PROY });
    const presentes = [...new Set(Object.values(s.puestos).map(grupo))].sort();
    $('#leyenda').innerHTML = presentes.map(g => `<span><i style="background:${COLOR.get(g)};border-color:${COLOR.get(g)}"></i>${esc(g)}</span>`).join('');
    // Proyectando, la tercera línea (curso y paralelo) no se dibuja: la leyenda de colores va junto al título.
    $('#leyendaProy').innerHTML = presentes.length > 1 ? presentes.map(g => `<span><i style="background:${COLOR.get(g)}"></i>${esc(g)}</span>`).join('') : '';
  }

  function pintarLista() {
    const s = salaActual(); if (!s) return;
    const cab = document.querySelector('.lista-ay thead tr');
    if (TOMANDO) {
      cab.innerHTML = '<th class="n">Fila</th><th class="n">Silla</th><th>Alumno</th><th class="n">Presente</th>';
      const filas = filasAsistencia(s);
      $('#lista').innerHTML = filas.map(x => `<tr data-pid="${x.pid}" class="fila-as${x.p ? ' si' : ''}"><td class="n">${x.u.fila}</td><td class="n">${esc(x.u.silla)}</td><td>${esc(x.a.nombre)}</td>` +
        `<td class="n"><button type="button" class="as-tog" aria-pressed="${x.p}" aria-label="${esc(x.a.nombre)}: ${x.p ? 'presente' : 'sin marcar'}">${CHECK_AS}</button></td></tr>`).join('') ||
        `<tr><td colspan="4" class="vacio-as">${FILTRO_AS === 'faltan' ? 'No falta nadie por marcar.' : 'Nadie coincide.'}</td></tr>`;
      return;
    }
    cab.innerHTML = '<th>Alumno</th><th class="n">Fila</th><th class="n">Silla</th>';
    $('#lista').innerHTML = Object.entries(s.puestos).map(([pid, a]) => ({ pid, a, u: ubicacion(s.m, pid) }))
      .sort((x, y) => x.a.nombre.localeCompare(y.a.nombre, 'es'))
      .map(x => `<tr data-pid="${x.pid}" class="${MARCA === clave(x.a) ? 'sel' : ''}"><td>${esc(x.a.nombre)}</td><td class="n">${x.u.fila}</td><td class="n">${esc(x.u.silla)}</td></tr>`).join('');
  }

  // Marca a un alumno (por su nombre, curso y paralelo, así sigue marcado si el profesor lo cambia de puesto).
  function marcar(codigoSala, pid, centrar) {
    const s = V.salas.find(x => x.codigo === codigoSala), a = s && s.puestos[pid];
    if (!a) return;
    const k = clave(a);
    MARCA = MARCA === k && codigoSala === SALA ? null : k;
    SALA = codigoSala;
    pintar();
    if (MARCA && centrar) {
      const el = $(`#plano .puesto[data-id="${pid}"]`);
      if (el) el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    }
  }

  // ---------- buscador ----------
  function buscar() {
    const q = S.normalizar($('#buscar').value).split(/\s+/).filter(Boolean);
    const box = $('#resultados');
    if (TOMANDO) { box.innerHTML = ''; return; }
    if (!q.length) { box.innerHTML = ''; return; }
    const coincide = a => { const n = S.normalizar(a.nombre); return q.every(t => n.includes(t)); };
    const hall = [];
    V.salas.forEach(s => Object.entries(s.puestos).forEach(([pid, a]) => { if (coincide(a)) hall.push({ s, pid, a }); }));
    const aparte = V.aparte.filter(coincide);
    hall.sort((x, y) => x.a.nombre.localeCompare(y.a.nombre, 'es'));
    const mostrar = hall.slice(0, 8);
    box.innerHTML = (mostrar.map(x => {
      const u = ubicacion(x.s.m, x.pid);
      return `<button type="button" class="res${MARCA === clave(x.a) ? ' sel' : ''}" data-sala="${x.s.codigo}" data-pid="${x.pid}">
        <b>${esc(x.a.nombre)}</b><span class="donde">${esc(nombreSala(x.s.codigo))} · ${esc(u.largo)}</span><span class="curso">${esc(x.a.curso)} · paralelo ${esc(x.a.paralelo)}</span></button>`;
    }).join('') +
      (hall.length > 8 ? `<p class="nota">y ${hall.length - 8} más: escribe también el apellido.</p>` : '') +
      aparte.map(a => `<div class="res aparte"><b>${esc(a.nombre)}</b><span class="donde">Rinde en otro lugar: consulta al profesor.</span></div>`).join('')) ||
      '<p class="nota">No está en esta evaluación. Revisa cómo se escribe o consulta al profesor.</p>';
  }
  $('#buscar').addEventListener('input', () => { if (TOMANDO) pintarLista(); else buscar(); });
  $('#buscar').addEventListener('keydown', e => {
    if (e.key === 'Enter') { const b = $('#resultados button.res'); if (b) { e.preventDefault(); b.click(); } }
    if (e.key === 'Escape') { $('#buscar').value = ''; MARCA = null; pintar(); }
  });
  $('#resultados').addEventListener('click', e => { const b = e.target.closest('button.res'); if (b) { MARCA = null; marcar(b.dataset.sala, b.dataset.pid, true); } });
  $('#plano').addEventListener('click', e => { const p = e.target.closest('.puesto.nombre'); if (!p) return; if (TOMANDO) marcarPresente(SALA, p.dataset.id); else marcar(SALA, p.dataset.id, false); });
  $('#lista').addEventListener('click', e => { const r = e.target.closest('[data-pid]'); if (!r) return; if (TOMANDO) marcarPresente(SALA, r.dataset.pid); else marcar(SALA, r.dataset.pid, true); });
  $('#pestanas').addEventListener('click', e => { const b = e.target.closest('[data-sala]'); if (b) { SALA = b.dataset.sala; pintar(); } });

  // ---------- hora y término ----------
  const claveTermino = () => 'salas-usm-termino-' + CODIGO;
  function terminoGuardado() {
    try { const o = JSON.parse(localStorage.getItem(claveTermino()) || 'null'); if (o && V && o.d === V.fecha && /^\d\d:\d\d$/.test(o.t)) return o.t; } catch (e) { /* nada */ }
    return '';
  }
  function guardarTermino(t) {
    try { if (t && t !== V.horaTermino) localStorage.setItem(claveTermino(), JSON.stringify({ d: V.fecha, t })); else localStorage.removeItem(claveTermino()); } catch (e) { /* sin almacenamiento */ }
  }
  function leerHora(txt) {
    const s = String(txt).trim().toLowerCase().replace(/[.h]/g, ':').replace(/\s+/g, '');
    let m, h, mi;
    if ((m = s.match(/^(\d{1,2}):(\d{1,2})$/))) { h = +m[1]; mi = +m[2]; }
    else if ((m = s.match(/^(\d{3,4})$/))) { const v = m[1].padStart(4, '0'); h = +v.slice(0, 2); mi = +v.slice(2); }
    else if ((m = s.match(/^(\d{1,2}):?$/))) { h = +m[1]; mi = 0; }
    else return null;
    if (h > 23 || mi > 59) return null;
    return pad2(h) + ':' + pad2(mi);
  }
  function fijarTermino() {
    const inp = $('#termino'), txt = inp.value.trim();
    const t = txt ? leerHora(txt) : (V.horaTermino || '');
    if (!t && txt) { $('#terminoBox').classList.add('mal'); inp.value = TERM; setTimeout(() => $('#terminoBox').classList.remove('mal'), 1200); return; }
    TERM = t; inp.value = t; guardarTermino(t); reloj();
  }
  $('#termino').addEventListener('change', fijarTermino);
  $('#termino').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); fijarTermino(); e.target.blur(); } });
  $('#terminoReset').addEventListener('click', () => { $('#termino').value = V.horaTermino; fijarTermino(); toast('Se volvió a la hora de término del profesor.'); });

  function restante(ahora) {
    if (!TERM) return null;
    const [h, m] = TERM.split(':').map(Number);
    let fin = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), h, m, 0, 0);
    return Math.ceil((fin - ahora) / 1000);
  }
  function textoRestante(seg) {
    if (seg === null) return '';
    if (seg <= 0) return 'Tiempo cumplido';
    if (seg <= ULTIMOS) return 'Quedan ' + Math.floor(seg / 60) + ':' + pad2(seg % 60);
    const min = Math.ceil(seg / 60);
    if (min < 60) return `Faltan ${min} minutos`;
    const h = Math.floor(min / 60), r = min % 60;
    return `Faltan ${h} h${r ? ' ' + r + ' min' : ''}`;
  }

  // Reloj abatible: cuatro tarjetas por reloj; cada dígito se da vuelta al cambiar.
  function tarjeta(i) {
    const d = document.createElement('div'); d.className = 'fd'; d.style.setProperty('--i', i);
    d.innerHTML = '<div class="h t"><span></span></div><div class="h b"><span></span></div><div class="h t fl"><span></span></div><div class="h b fl"><span></span></div>';
    return d;
  }
  function crearReloj(id, i0) {
    const raiz = $('#' + id); let i = i0;
    const par = () => { const g = document.createElement('div'); g.className = 'fgrp'; g.append(tarjeta(i++), tarjeta(i++)); return g; };
    const pts = document.createElement('div'); pts.className = 'fcol'; pts.innerHTML = '<i></i><i></i>';
    raiz.append(par(), pts, par());
  }
  function ponerDigito(card, ch, animar) {
    const sp = card.querySelectorAll('span'), antes = card.dataset.v;
    if (antes === ch) return;
    clearTimeout(card._t);
    if (card.classList.contains('go')) { card.classList.remove('go'); sp[1].textContent = antes; }
    card.dataset.v = ch;
    if (!animar || antes === undefined) { sp.forEach(x => { x.textContent = ch; }); return; }
    sp[0].textContent = ch; sp[2].textContent = antes; sp[3].textContent = ch;
    void card.offsetWidth; card.classList.add('go');
    card._t = setTimeout(() => { sp[1].textContent = ch; card.classList.remove('go'); }, 640);
  }
  const sinMovimiento = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  function ponerReloj(id, txt, animar) { const c = $('#' + id).querySelectorAll('.fd'); for (let i = 0; i < 4; i++) ponerDigito(c[i], txt[i], animar); }
  crearReloj('fAhora', 0); crearReloj('fTermino', 4);

  function reloj() {
    if (!V) return;
    const d = new Date(), seg = restante(d), txt = textoRestante(seg);
    $('#ahora').textContent = hhmm(d);
    const r = $('#restante'); r.textContent = txt;
    r.classList.toggle('urgente', seg !== null && seg <= ULTIMOS);
    $('#rlResta').textContent = txt || 'Escribe la hora de término arriba';
    $('#rlResta').classList.toggle('urgente', seg !== null && seg <= ULTIMOS);
    $('#terminoReset').hidden = !TERM || TERM === V.horaTermino;
    $('#terminoBox').classList.toggle('propio', !!TERM && TERM !== V.horaTermino);
    const anim = RELOJ && !sinMovimiento();
    ponerReloj('fAhora', pad2(d.getHours()) + pad2(d.getMinutes()), anim);
    ponerReloj('fTermino', TERM ? TERM.replace(':', '') : '----', anim);
    if (TELEFONO && seg !== null && seg <= 0 && !PROY) avisoConteo(false);
  }

  function verReloj(on) {
    RELOJ = on;
    $('#escenario').classList.toggle('con-reloj', on);
    $('#reloj').setAttribute('aria-hidden', String(!on));
    const b = $('#btnReloj'); b.setAttribute('aria-pressed', String(on)); b.querySelector('span').textContent = on ? 'Ver sala' : 'Reloj';
  }
  $('#btnReloj').addEventListener('click', () => verReloj(!RELOJ));

  // ---------- proyección ----------
  function proyectar(on) {
    PROY = on;
    document.body.classList.toggle('proyectando', on);
    const b = $('#btnProyectar'); b.setAttribute('aria-pressed', String(on)); b.querySelector('span').textContent = on ? 'Salir de proyección' : 'Proyectar';
    const el = document.documentElement;
    if (on && el.requestFullscreen && !document.fullscreenElement) { try { const p = el.requestFullscreen(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* sin pantalla completa */ } }
    if (!on && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    setTimeout(pintarPlano, 60);
  }
  // Con el mouse, el botón no se queda con el anillo de foco encima de la proyección.
  $('#btnProyectar').addEventListener('click', e => { proyectar(!PROY); if (e.detail > 0) e.currentTarget.blur(); });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && PROY) proyectar(false); else setTimeout(pintarPlano, 60); });
  document.addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('input')) return;
    if (e.key === 'Escape' && PROY) proyectar(false);
    if ((e.key === 'r' || e.key === 'R') && V && !e.ctrlKey && !e.metaKey) verReloj(!RELOJ);
  });

  // ---------- impresión de respaldo ----------
  function armarImpresion() {
    if (!V) return;
    const imp = $('#impresion');
    imp.innerHTML = V.salas.map((s, i) => {
      const filas = Object.entries(s.puestos).map(([pid, a]) => ({ a, u: ubicacion(s.m, pid) })).sort((x, y) => x.a.nombre.localeCompare(y.a.nombre, 'es'));
      return `<section class="hoja"><h2>${esc(V.nombre)} · Sala ${esc(nombreSala(s.codigo))}</h2>
          <p>${fechaTxt(V.fecha)} · ${esc(V.horaInicio)}–${esc(V.horaTermino)} · ${filas.length} alumnos</p>
          <div class="plano-imp" data-i="${i}"></div></section>
        <section class="hoja"><h2>${esc(V.nombre)} · Sala ${esc(nombreSala(s.codigo))} · lista alfabética</h2>
          <ol class="lista-imp">${filas.map(x => `<li><span>${esc(x.a.nombre)}</span><span>${esc(x.a.paralelo)}</span><b>F${x.u.fila} · ${esc(x.u.silla)}</b></li>`).join('')}</ol></section>`;
    }).join('');
    imp.querySelectorAll('.plano-imp').forEach(c => {
      const s = V.salas[+c.dataset.i];
      S.dibujar(c, s.m, s.ev, { etiquetas: etiquetas(s), maxU: 80, ancho: 1000, maxAlto: 650, lectura: true });
    });
  }
  $('#btnImprimir').addEventListener('click', () => { armarImpresion(); window.print(); });
  window.addEventListener('beforeprint', armarImpresion);
  window.addEventListener('afterprint', () => { $('#impresion').innerHTML = ''; });


  // ---------- asistencia y conteo: solo en el teléfono del ayudante ----------
  // En el computador que proyecta no se dibuja nada de esto (ni el panel ni el aviso de conteo).
  // Se marca por puesto; el servidor lo guarda por alumno y lo comparte con los otros ayudantes de la sala.
  const TELEFONO = !!(window.matchMedia && matchMedia('(hover: none) and (pointer: coarse)').matches);
  const ASIS = new Map();      // sala -> { presentes: Set(pid), conteo }
  const PEND = new Map();      // 'sala|pid' -> { v, n }: marcas aún no confirmadas por el servidor
  let TOMANDO = false, FILTRO_AS = 'todos', nPend = 0;
  const POSPONER = new Map();  // sala -> hora (ms) hasta la que no se vuelve a mostrar el aviso de conteo

  function tomarAsistencia(v) {
    (v.salas || []).forEach(s => ASIS.set(s.codigo, { presentes: new Set(s.presentes || []), conteo: s.conteo || null }));
  }
  function presentesDe(codigo) {
    const a = ASIS.get(codigo), out = new Set(a ? a.presentes : []);
    PEND.forEach((p, k) => { const [c, pid] = k.split('|'); if (c === codigo) { if (p.v) out.add(pid); else out.delete(pid); } });
    const s = V && V.salas.find(x => x.codigo === codigo);
    return s ? new Set([...out].filter(pid => s.puestos[pid])) : out;
  }

  async function enviarMarca(codigo, pid) {
    const k = codigo + '|' + pid, p = PEND.get(k); if (!p) return;
    const n = p.n;
    try {
      const r = await D.marcarAsistencia(CODIGO, codigo, pid, p.v);
      const a = ASIS.get(codigo); if (a && Array.isArray(r)) a.presentes = new Set(r);
      if (PEND.get(k) && PEND.get(k).n === n) PEND.delete(k);
      if (SIN_RED) { SIN_RED = false; pintarEstado(); }
    } catch (e) {
      if (e && e.estado && (e.estado < 500 || /^P0/.test(e.codigo))) { PEND.delete(k); toast(e.message || 'No se pudo marcar.'); }
      else if (!SIN_RED) { SIN_RED = true; pintarEstado(); toast('Sin conexión: las marcas quedan en este teléfono y se envían al volver la señal.'); }
    }
    pintarAsist();
  }
  function marcarPresente(codigo, pid) {
    if (!V) return;
    const ya = presentesDe(codigo).has(pid);
    PEND.set(codigo + '|' + pid, { v: !ya, n: ++nPend });
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) { /* nada */ } }
    pintarPlano(); pintarLista(); pintarAsist();
    enviarMarca(codigo, pid);
  }
  // Reenvía las marcas pendientes (por ejemplo, al volver la señal).
  function reenviar() { [...PEND.keys()].forEach(k => { const [c, pid] = k.split('|'); enviarMarca(c, pid); }); }

  function filasAsistencia(s) {
    const pres = presentesDe(s.codigo);
    const q = S.normalizar($('#buscar').value).split(/\s+/).filter(Boolean);
    return Object.entries(s.puestos).map(([pid, a]) => ({ pid, a, u: ubicacion(s.m, pid), p: pres.has(pid) }))
      .filter(x => (FILTRO_AS === 'todos' || (FILTRO_AS === 'faltan' ? !x.p : x.p)) && q.every(t => S.normalizar(x.a.nombre).includes(t)))
      .sort((x, y) => (x.u.fila - y.u.fila) || (s.m.porId[x.pid].si - s.m.porId[y.pid].si) || (s.m.porId[x.pid].col - s.m.porId[y.pid].col));
  }

  const hora = iso => { const d = new Date(iso); return isNaN(d) ? '' : hhmm(d); };
  function pintarAsist() {
    const box = $('#asist');
    if (!box) return;
    const s = salaActual();
    if (!s) { box.hidden = true; return; }
    box.hidden = false;
    const total = Object.keys(s.puestos).length, n = presentesDe(s.codigo).size;
    const a = ASIS.get(s.codigo) || {}, c = a.conteo;
    const pendientes = [...PEND.keys()].filter(k => k.startsWith(s.codigo + '|')).length;
    let estado = '';
    if (c) {
      const igual = c.contados === c.marcados, cambio = c.marcados !== n;
      estado = `<p class="as-conf ${igual && !cambio ? 'ok' : 'av'}">${igual && !cambio ? CHECK_AS : ''}<span>Conteo confirmado a las ${hora(c.hora)}: contaste <b>${c.contados}</b> certámenes${igual ? '' : ` y había <b>${c.marcados}</b> presentes marcados`}.` +
        `${cambio ? ' La asistencia cambió después: vuelve a contar.' : ''}</span></p>`;
    }
    box.innerHTML = `
      <div class="as-cab">
        <div class="as-num"><span class="rotulo">Asistencia${V.salas.length > 1 ? ' · ' + esc(nombreSala(s.codigo)) : ''}</span>
          <b><span class="as-n">${n}</span> de ${total} presentes</b>${pendientes ? `<span class="as-pend">${pendientes} sin enviar</span>` : ''}</div>
        <button type="button" class="btn ${TOMANDO ? '' : 'prim'}" id="asModo" aria-pressed="${TOMANDO}">${TOMANDO ? 'Listo' : 'Tomar asistencia'}</button>
      </div>
      <div class="as-barra" aria-hidden="true"><i style="width:${total ? (100 * n / total).toFixed(1) : 0}%"></i></div>
      ${TOMANDO ? `${n ? '' : '<p class="as-ayuda">Pasa por cada puesto, revisa el carnet y toca al alumno para marcarlo presente. Otro toque lo desmarca. Si hay otro ayudante en la sala, ve tus marcas y tú las suyas.</p>'}
      <div class="as-filtro" role="group" aria-label="Mostrar">${[['todos', 'Todos'], ['faltan', 'Faltan ' + (total - n)], ['presentes', 'Presentes ' + n]].map(([v, t]) => `<button type="button" data-fas="${v}" aria-pressed="${FILTRO_AS === v}">${t}</button>`).join('')}</div>` : ''}
      ${estado}
      <button type="button" class="btn as-contar" id="asContar">${c ? 'Contar de nuevo' : 'Contar certámenes'}</button>`;
  }
  const CHECK_AS = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>';

  function modoAsistencia(on) {
    TOMANDO = on;
    document.body.classList.toggle('tomando', on);
    $('#resultados').innerHTML = '';
    pintar();
    window.scrollTo({ top: on ? Math.max(0, $('#asist').getBoundingClientRect().top + scrollY) : 0, behavior: sinMovimiento() ? 'auto' : 'smooth' });
  }

  // Aviso de conteo: al cumplirse el tiempo (con la hora de término de esta pantalla).
  function avisoConteo(forzar) {
    const s = salaActual(), dlg = $('#dlgConteo');
    if (!s || !dlg || dlg.open) return;
    const a = ASIS.get(s.codigo);
    if (!forzar && ((a && a.conteo) || (POSPONER.get(s.codigo) || 0) > Date.now())) return;
    const n = presentesDe(s.codigo).size;
    dlg.dataset.sala = s.codigo; dlg.dataset.n = n;
    dlg.innerHTML = `<form method="dialog" class="dlg-c">
      <p class="rotulo">${forzar ? 'Conteo' : 'Tiempo cumplido'} · Sala ${esc(nombreSala(s.codigo))}</p>
      ${n ? `<h2>Cuenta los certámenes</h2>
        <p class="dlg-txt">Deben ser</p><p class="dlg-n">${n}</p><p class="dlg-txt">los alumnos que marcaste presentes.</p>
        <div class="dlg-acc"><button class="btn prim" value="ok">Conté ${n}</button><button class="btn" value="otro" type="button" id="dlgOtro">Conté otra cantidad</button></div>
        <div class="dlg-otro" hidden><label class="rotulo" for="dlgCant">¿Cuántos certámenes contaste?</label>
          <input id="dlgCant" type="number" inputmode="numeric" min="0" max="2000">
          <p class="dlg-nota">Si no coincide, revisa la lista: puede faltar marcar a alguien, o alguien se fue sin entregar.</p>
          <button class="btn prim" value="guardar">Guardar</button></div>`
      : `<h2>No hay presentes marcados</h2><p class="dlg-txt">Marca la asistencia de la sala antes de contar los certámenes.</p>
        <div class="dlg-acc"><button class="btn prim" value="tomar">Tomar asistencia</button></div>`}
      <button class="btn-mini dlg-luego" value="luego">Ahora no</button></form>`;
    const otro = dlg.querySelector('#dlgOtro');
    if (otro) otro.onclick = () => { dlg.querySelector('.dlg-otro').hidden = false; dlg.querySelector('.dlg-acc').hidden = true; const i = dlg.querySelector('#dlgCant'); i.focus(); };
    try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); }
    if (!forzar && navigator.vibrate) { try { navigator.vibrate([180, 90, 180]); } catch (e) { /* nada */ } }
  }
  async function cerrarConteo() {
    const dlg = $('#dlgConteo'), r = dlg.returnValue, sala = dlg.dataset.sala;
    if (r === 'luego') { POSPONER.set(sala, Date.now() + 3 * 60000); toast('Te lo recuerdo en 3 minutos.'); return; }
    if (r === 'tomar') { POSPONER.set(sala, Date.now() + 3 * 60000); if (!TOMANDO) modoAsistencia(true); return; }
    let cant = null;
    if (r === 'ok') cant = +dlg.dataset.n;
    if (r === 'guardar') { const v = dlg.querySelector('#dlgCant').value; if (v === '' || isNaN(+v)) { toast('Escribe cuántos certámenes contaste.'); POSPONER.set(sala, Date.now() + 15000); return; } cant = +v; }
    if (cant === null) { POSPONER.set(sala, Date.now() + 3 * 60000); return; }
    try {
      const c = await D.confirmarConteo(CODIGO, sala, cant);
      const a = ASIS.get(sala); if (a) a.conteo = c;
      toast(c.contados === c.marcados ? 'Conteo confirmado: coincide con la asistencia.' : `Conteo guardado: contaste ${c.contados} y hay ${c.marcados} presentes marcados.`);
    } catch (e) { toast(e && e.estado && /^P0/.test(e.codigo) ? e.message : 'No se pudo guardar el conteo. Revisa la conexión y vuelve a intentar.'); POSPONER.set(sala, Date.now() + 20000); }
    pintarAsist();
  }

  function prepararTelefono() {
    if (!TELEFONO || $('#asist')) return;
    const box = document.createElement('section');
    box.className = 'asist'; box.id = 'asist'; box.setAttribute('aria-label', 'Asistencia'); box.hidden = true;
    $('#pestanas').after(box);
    const dlg = document.createElement('dialog');
    dlg.id = 'dlgConteo'; dlg.className = 'dlg-conteo';
    document.body.appendChild(dlg);
    dlg.addEventListener('close', cerrarConteo);
    box.addEventListener('click', e => {
      if (e.target.closest('#asModo')) modoAsistencia(!TOMANDO);
      else if (e.target.closest('#asContar')) avisoConteo(true);
      else { const f = e.target.closest('[data-fas]'); if (f) { FILTRO_AS = f.dataset.fas; pintarAsist(); pintarLista(); } }
    });
  }

  // ---------- cambios del profesor ----------
  function pintarEstado() {
    const e = $('#estado');
    if (!V) { e.textContent = ''; return; }
    const act = V.actualizado ? new Date(V.actualizado) : null;
    e.classList.toggle('sin-red', SIN_RED);
    e.textContent = SIN_RED
      ? `Sin conexión: se muestra la versión de las ${act ? hhmm(act) : '—'}. Se vuelve a intentar sola.`
      : `En vivo · última modificación del profesor ${act ? hhmm(act) : '—'} · revisado ${REVISADO ? hhmm(REVISADO) : '—'}`;
  }
  async function revisar() {
    if (!V || !CODIGO) return;
    let v;
    try { v = await D.publicoPorCodigo(CODIGO); } catch (e) { SIN_RED = true; pintarEstado(); return; }
    SIN_RED = false; REVISADO = new Date();
    if (TELEFONO && v && !v.antes && !v.expirada) { tomarAsistencia(v); if (PEND.size) reenviar(); }
    if (!v) { clearInterval(tRevisar); return portada('El profesor retiró esta distribución. Si necesitas verla, pídele el link nuevo.'); }
    if (v.expirada) { clearInterval(tRevisar); return portada(`El link de «${v.nombre}» ya expiró: funciona hasta el día siguiente a la evaluación.`); }
    if (v.antes) { clearInterval(tRevisar); return espera(v); }   // el profesor movió la evaluación más tarde
    if (v.actualizado !== V.actualizado) {
      const terminoAntes = V.horaTermino;
      cargar(v);
      if (TERM === terminoAntes || !TERM) { TERM = terminoGuardado() || V.horaTermino; $('#termino').value = TERM; }
      reloj();
      toast('El profesor actualizó la distribución: ya se muestra la versión nueva.');
    } else if (TELEFONO) { pintarPlano(); if (TOMANDO) pintarLista(); pintarAsist(); }
    pintarEstado();
  }
  // Hoy los datos viven en este navegador: el aviso de otra pestaña llega al instante.
  window.addEventListener('storage', e => { if (!e.key || e.key.indexOf('salas-usm-demo') === 0) revisar(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) revisar(); });
  window.addEventListener('online', revisar);

  // ---------- generales ----------
  let tRes = null;
  window.addEventListener('resize', () => { clearTimeout(tRes); tRes = setTimeout(pintarPlano, 120); });
  window.addEventListener('hashchange', iniciar);
  iniciar();
})();
