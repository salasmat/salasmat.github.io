/* =====================================================================
   Panel de administración (dentro de profesor.html, modo #admin):
   listas de curso, cuentas de profesores, problemáticos y semestre. Las planillas se leen en el navegador; a la base solo
   llegan nombre, apellidos, rol y paralelo.
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Salas, D = S.Datos, A = D.admin;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const sinTilde = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const pad2 = n => String(n).padStart(2, '0');
  const fechaHora = iso => { if (!iso) return '—'; const d = new Date(iso); return `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
  const ordenPar = (a, b) => a.localeCompare(b, 'es', { numeric: true });
  const RE_CURSO = /^[A-Z]{2,4}\d{2,6}$/;

  let RES = { semestre: '', profesores: [], cursos: [] };
  let REV = [];     // listas de curso por cargar
  let REVP = [];    // profesores por crear

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 4800);
  }
  async function recargar() {
    RES = await A.resumen();
    $('#semCursos').textContent = 'Semestre ' + RES.semestre;
    pintarCursos(); pintarProfes(); pintarRevision();
    cargarProb();
    try { pintarSemestres(await A.semestres()); } catch (e) { $('#tablaSem').innerHTML = `<p class="mal-t">${esc(e.message)}</p>`; }
  }

  // ---------- pestañas ----------
  $('#admPest').addEventListener('click', e => {
    const b = e.target.closest('[data-ver]'); if (!b) return;
    document.querySelectorAll('#admPest [data-ver]').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    document.querySelectorAll('.adm-vista').forEach(v => { v.hidden = v.id !== 'v-' + b.dataset.ver; });
  });

  // ---------- arrastrar y soltar ----------
  function zonaSoltar(zona, alSoltar) {
    ['dragenter', 'dragover'].forEach(ev => zona.addEventListener(ev, e => { e.preventDefault(); zona.classList.add('encima'); }));
    ['dragleave', 'drop'].forEach(ev => zona.addEventListener(ev, e => { e.preventDefault(); zona.classList.remove('encima'); }));
    zona.addEventListener('drop', e => { if (e.dataTransfer.files.length) alSoltar([...e.dataTransfer.files]); });
  }

  // =====================================================================
  // Listas de curso
  // =====================================================================
  async function agregarListas(listas, origen) {
    REV = REV.filter(x => x.origen !== origen);
    for (const r of listas) {
      const item = { origen, archivo: origen, curso: r.curso || '', r, error: '', soloPar: true, parTodos: '', cmp: null, cargando: false };
      REV.push(item);
    }
    pintarRevision();
    await Promise.all(REV.filter(x => x.origen === origen).map(prepararComparacion));
  }
  async function leerArchivos(archivos) {
    for (const f of archivos) {
      try { await agregarListas(S.Importar.interpretarLibro(await S.leerPlanilla(f), f.name), f.name); }
      catch (e) { REV = REV.filter(x => x.origen !== f.name); REV.push({ origen: f.name, archivo: f.name, error: e.message }); pintarRevision(); }
    }
  }
  $('#archivos').addEventListener('change', e => { leerArchivos([...e.target.files]); e.target.value = ''; });
  zonaSoltar($('#soltar'), leerArchivos);
  let nPegado = 0;
  $('#btnLeerPegado').addEventListener('click', async () => {
    const txt = $('#textoLista').value;
    if (!txt.trim()) { $('#textoLista').focus(); return; }
    const cursoEscrito = $('#cursoPegado').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    try {
      const listas = S.Importar.interpretarLibro(S.Importar.desdeTexto(txt), cursoEscrito);
      listas.forEach(l => { if (l.origenCurso === 'archivo') l.origenCurso = 'escrito'; });
      await agregarListas(listas, 'Lista pegada ' + (++nPegado));
      $('#textoLista').value = ''; $('#cursoPegado').value = '';
    } catch (e) { toast(e.message); }
  });

  const RE_CURSO_OK = c => RE_CURSO.test(c);
  // Compara con la lista que ya está cargada (si el curso existe este semestre).
  async function prepararComparacion(it) {
    if (it.error || !it.r) return;
    it.cmp = null;
    const existe = RE_CURSO_OK(it.curso) && RES.cursos.some(c => c.codigo === it.curso);
    if (!existe) { pintarRevision(); return; }
    it.cargando = true; pintarRevision();
    try {
      const ex = await A.alumnosCurso(RES.semestre, it.curso);
      it.existentes = ex;
      recomparar(it);
    } catch (e) { it.errCmp = e.message; }
    it.cargando = false; pintarRevision();
  }
  const alumnosDe = it => it.r.alumnos.map(a => a.paralelo ? a : Object.assign({}, a, { paralelo: it.parTodos }));
  function recomparar(it) {
    if (!it.existentes) return;
    const parsNuevos = [...new Set(alumnosDe(it).map(a => a.paralelo).filter(Boolean))];
    const parsAntes = [...new Set(it.existentes.filter(e => e.activo).map(e => e.paralelo))];
    it.parcial = parsAntes.some(p => !parsNuevos.includes(p)) ? { trae: parsNuevos.sort(ordenPar), faltan: parsAntes.filter(p => !parsNuevos.includes(p)).sort(ordenPar) } : null;
    it.cmp = S.Importar.comparar(it.existentes, alumnosDe(it), it.parcial && it.soloPar ? parsNuevos : null);
  }

  function estadoCurso(codigo) {
    const c = RES.cursos.find(x => x.codigo === codigo);
    if (!c) return { tipo: 'nuevo', txt: 'Curso nuevo este semestre' };
    return { tipo: 'act', txt: `Actualiza la lista cargada el ${fechaHora(c.actualizado)}` };
  }

  function listo(item) {
    if (item.error || !item.r || item.cargando) return false;
    if (!RE_CURSO_OK(item.curso)) return false;
    if (item.r.sinParalelo && !/^\d{1,3}$/.test(item.parTodos)) return false;
    if (estadoCurso(item.curso).tipo === 'act' && !item.cmp) return false;
    return REV.filter(x => x.curso === item.curso && !x.error).length === 1;
  }

  const nombres = (l, f) => l.map(f || (x => x.nombre)).sort((a, b) => a.localeCompare(b, 'es'));
  function bloqueCambios(it) {
    if (it.cargando) return '<p class="rev-est act">Comparando con la lista cargada…</p>';
    if (it.errCmp) return `<p class="rev-est tope">No se pudo comparar con la lista cargada: ${esc(it.errCmp)}</p>`;
    const c = it.cmp; if (!c) return '';
    const activosAntes = it.existentes.filter(e => e.activo).length;
    const lista = (t, xs, cls) => xs.length ? `<details class="rev-det"><summary class="${cls || ''}">${t}</summary><ul class="rev-nombres">${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>` : '';
    const nada = !c.nuevos.length && !c.bajas.length && !c.cambios.length && !c.reingresos.length;
    const muchas = c.bajas.length > Math.max(5, activosAntes * 0.3);
    return `<div class="rev-cmp">
      <p class="rev-cmp-t">${nada ? 'Es igual a la lista cargada: no cambia nada.' :
        [c.nuevos.length && `<b class="ok-t">${c.nuevos.length}</b> ${c.nuevos.length === 1 ? 'nuevo' : 'nuevos'}`, c.bajas.length && `<b class="mal-t">${c.bajas.length}</b> ya no ${c.bajas.length === 1 ? 'está' : 'están'}`,
         c.cambios.length && `<b>${c.cambios.length}</b> ${c.cambios.length === 1 ? 'cambia' : 'cambian'} de paralelo`, c.reingresos.length && `<b>${c.reingresos.length}</b> ${c.reingresos.length === 1 ? 'vuelve' : 'vuelven'}`,
         `${c.iguales} sin cambios`].filter(Boolean).join(' · ')}</p>
      ${it.parcial ? `<label class="check rev-forzar"><input type="checkbox" data-solopar="${REV.indexOf(it)}"${it.soloPar ? ' checked' : ''}>
        Este archivo trae solo ${it.parcial.trae.length === 1 ? 'el paralelo' : 'los paralelos'} ${esc(it.parcial.trae.join(', '))}: actualizar solo ${it.parcial.trae.length === 1 ? 'ese' : 'esos'} y dejar como están ${it.parcial.faltan.length === 1 ? 'el' : 'los'} ${esc(it.parcial.faltan.join(', '))}</label>` : ''}
      ${muchas ? `<p class="rev-est tope">Ojo: ${c.bajas.length} de ${activosAntes} alumnos dejarían de estar en la lista. Revisa que sea el archivo correcto y que traiga todos los paralelos.</p>` : ''}
      ${lista(`Nuevos (${c.nuevos.length})`, nombres(c.nuevos, x => `${x.nombre} · par. ${x.paralelo}`))}
      ${lista(`Ya no están (${c.bajas.length})`, nombres(c.bajas, x => `${x.nombre} · par. ${x.paralelo}`))}
      ${lista(`Cambian de paralelo (${c.cambios.length})`, nombres(c.cambios, x => `${x.nombre} · ${x.de} → ${x.a}`))}
      ${lista(`Vuelven a la lista (${c.reingresos.length})`, nombres(c.reingresos, x => `${x.nombre} · par. ${x.paralelo}`))}
    </div>`;
  }

  function pintarRevision() {
    const caja = $('#revision');
    if (!REV.length) { caja.innerHTML = ''; return; }
    const tarjeta = (it, i) => {
      if (it.error) return `<article class="rev rev-error"><header><b class="mono">${esc(it.archivo)}</b><button type="button" class="btn fantasma" data-quitar="${i}">Quitar</button></header><p class="rev-msg">${esc(it.error)}</p></article>`;
      const r = it.r, est = RE_CURSO_OK(it.curso) ? estadoCurso(it.curso) : null;
      const dup = REV.filter(x => x.curso === it.curso && !x.error).length > 1;
      const pars = Object.keys(r.paralelos).sort(ordenPar);
      const muestra = r.alumnos.slice(0, 300);
      const origen = { archivo: 'curso tomado del nombre del archivo', 'título': 'curso tomado del título de la planilla', hoja: 'curso tomado del nombre de la hoja', columna: 'curso tomado de la columna de cursos', escrito: 'curso escrito junto a la lista' }[r.origenCurso];
      return `<article class="rev${listo(it) ? '' : ' rev-pend'}">
        <header>
          <div class="rev-curso">
            <label for="cur${i}">Curso</label>
            <input id="cur${i}" data-curso="${i}" value="${esc(it.curso)}" placeholder="MAT021" maxlength="10" spellcheck="false" autocomplete="off">
          </div>
          ${r.sinParalelo ? `<div class="rev-curso">
            <label for="par${i}">Paralelo</label>
            <input id="par${i}" data-partodos="${i}" value="${esc(it.parTodos)}" placeholder="200" maxlength="3" inputmode="numeric" autocomplete="off">
          </div>` : ''}
          <div class="rev-arch"><span class="mono">${esc(it.archivo)}</span><span>${origen ? esc(origen) : '<b class="mal-t">no se encontró el curso: escríbelo</b>'}</span>
            ${r.sinParalelo ? `<span><b class="mal-t">${r.sinParalelo === r.alumnos.length ? 'no se encontró el paralelo: escríbelo' : r.sinParalelo + ' alumnos sin paralelo: escribe cuál es'}</b></span>` : ''}</div>
          <button type="button" class="btn fantasma" data-quitar="${i}">Quitar</button>
        </header>
        <div class="rev-datos">
          <div class="rev-total"><b>${r.alumnos.length}</b> alumnos</div>
          <div class="rev-pars">${pars.map(p => `<span class="chip-par"><span>Par. ${esc(p)}</span><b>${r.paralelos[p]}</b></span>`).join('')}</div>
        </div>
        <p class="rev-col">Columnas usadas: ${esc(r.columnas)}. Lo demás se ignora.</p>
        ${est ? `<p class="rev-est ${est.tipo}">${esc(est.txt)}</p>` : ''}
        ${bloqueCambios(it)}
        ${dup ? '<p class="rev-est tope">Hay dos listas para este curso: quita una.</p>' : ''}
        ${r.avisos.length ? `<ul class="rev-avisos">${r.avisos.map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
        ${r.ignoradas.length ? `<details class="rev-det"><summary>${r.ignoradas.length} ${r.ignoradas.length === 1 ? 'fila no se usó' : 'filas no se usaron'}</summary><ul>${r.ignoradas.slice(0, 50).map(x => `<li>${x.hoja ? 'Hoja «' + esc(x.hoja) + '», fila ' : 'Fila '}${x.fila}: ${esc(x.motivo)}</li>`).join('')}</ul></details>` : ''}
        <details class="rev-det"><summary>Ver los alumnos</summary>
          <table class="rev-tabla"><thead><tr><th>Nombre</th><th>Apellidos</th><th>Rol</th><th>Paralelo</th></tr></thead>
          <tbody>${muestra.map(a => `<tr><td>${esc(a.nombre)}</td><td>${esc(a.apellidos.join(' · '))}</td><td class="mono">${esc(a.rol || '—')}</td><td class="n">${esc(a.paralelo || it.parTodos || '—')}</td></tr>`).join('')}</tbody></table>
          ${r.alumnos.length > muestra.length ? `<p class="rev-col">… y ${r.alumnos.length - muestra.length} más.</p>` : ''}
        </details>
      </article>`;
    };
    const n = REV.filter(listo).length, pend = REV.length - n;
    caja.innerHTML = `<div class="rev-lista">${REV.map(tarjeta).join('')}</div>
      <div class="rev-pie">
        <span>${n ? `${n} ${n === 1 ? 'lista revisada' : 'listas revisadas'}, sin problemas` : 'Nada listo para cargar todavía'}${pend ? ` · <span class="av-t">${pend} con algo por resolver</span>` : ''}</span>
        <div class="der"><button type="button" class="btn" id="btnLimpiar">Descartar todo</button>
        <button type="button" class="btn prim" id="btnCargar"${n ? '' : ' disabled'}>Cargar ${n || ''} ${n === 1 ? 'lista' : 'listas'}</button></div>
      </div>`;
    caja.querySelectorAll('[data-quitar]').forEach(b => b.onclick = () => { REV.splice(+b.dataset.quitar, 1); pintarRevision(); });
    caja.querySelectorAll('[data-curso]').forEach(inp => inp.onchange = () => {
      const it = REV[+inp.dataset.curso];
      it.curso = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      it.existentes = null; it.errCmp = '';
      prepararComparacion(it);
    });
    caja.querySelectorAll('[data-partodos]').forEach(inp => inp.onchange = () => {
      const it = REV[+inp.dataset.partodos];
      it.parTodos = String(+inp.value.replace(/\D/g, '') || '') ;
      if (it.parTodos === '0') it.parTodos = '';
      recomparar(it); pintarRevision();
    });
    caja.querySelectorAll('[data-solopar]').forEach(c => c.onchange = () => { const it = REV[+c.dataset.solopar]; it.soloPar = c.checked; recomparar(it); pintarRevision(); });
    $('#btnLimpiar').onclick = () => { REV = []; pintarRevision(); };
    $('#btnCargar').onclick = cargar;
  }

  async function cargar() {
    const items = REV.filter(listo);
    const b = $('#btnCargar'); b.disabled = true;
    const hechos = [], errores = [];
    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      b.textContent = `Cargando ${k + 1} de ${items.length}…`;
      try {
        const envio = it.cmp ? it.cmp.envio : alumnosDe(it);
        hechos.push(await A.cargarCurso(it.curso, envio));
        REV = REV.filter(x => x !== it);
      } catch (e) { errores.push(`${it.curso}: ${e.message}`); }
    }
    await recargar();
    const msg = hechos.map(r => {
      const pl = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
      const det = [r.nuevos && r.nuevos !== r.total && pl(r.nuevos, 'nuevo', 'nuevos'), r.bajas && pl(r.bajas, 'ya no está', 'ya no están'), r.cambios && pl(r.cambios, 'cambia de paralelo', 'cambian de paralelo'), r.reingresos && pl(r.reingresos, 'vuelve', 'vuelven')].filter(Boolean);
      return `${r.curso}: ${r.total} alumnos${det.length ? ' (' + det.join(', ') + ')' : ''}`;
    }).join(' · ');
    toast((hechos.length ? 'Cargado. ' + msg : '') + (errores.length ? (hechos.length ? ' — ' : '') + 'No se pudo: ' + errores.join(' · ') : ''));
  }

  function pintarCursos() {
    const c = RES.cursos;
    const veces = n => n <= 1 ? '<span class="estado">Original</span>' : `<span class="estado pub">Actualizada${n > 2 ? ' ' + (n - 1) + ' veces' : ''}</span>`;
    $('#tablaCursos').innerHTML = c.length ? `<table class="adm-tabla">
      <thead><tr><th>Curso</th><th class="n">Alumnos</th><th>Paralelos</th><th>Lista</th><th>Última carga</th></tr></thead>
      <tbody>${c.map(x => `<tr><td><b class="mono">${esc(x.codigo)}</b></td><td class="n">${x.alumnos}</td>
        <td><div class="rev-pars">${Object.keys(x.paralelos || {}).sort(ordenPar).map(p => `<span class="chip-par"><span>${esc(p)}</span><b>${x.paralelos[p]}</b></span>`).join('')}</div></td>
        <td>${veces(x.cargas)}</td>
        <td class="nw">${fechaHora(x.actualizado)}</td></tr>`).join('')}</tbody></table>`
      : `<div class="vacio"><p><b>Todavía no hay listas este semestre.</b></p><p>Carga los Excel de los cursos arriba.</p></div>`;
  }

  // =====================================================================
  // Profesores
  // =====================================================================
  const slug = s => sinTilde(s).toLowerCase().replace(/[^a-z]/g, '');
  function usuarioPara(p, ocupados) {
    const ini = slug(p.nombres).charAt(0) || 'x';
    const ap1 = slug(p.apellidos[0] || ''), ap2 = slug(p.apellidos[1] || '');
    const base = ap1 ? ini + '.' + ap1 : slug(p.nombres);
    const opciones = [base];
    if (ap2) opciones.push(base + ap2.charAt(0));
    for (const u of opciones) if (!ocupados.has(u)) return u;
    let k = 2; while (ocupados.has(base + k)) k++;
    return base + k;
  }

  function revisarProfes(lista) {
    const ocupados = new Set(RES.profesores.map(p => p.usuario));
    const yaNombres = new Set(RES.profesores.map(p => slug(p.nombre)));
    REVP = lista.map(p => {
      const nombre = [p.nombres].concat(p.apellidos).join(' ').replace(/\s+/g, ' ').trim();
      const usuario = usuarioPara(p, ocupados);
      ocupados.add(usuario);
      return { nombre, usuario, clave: usuario, existe: yaNombres.has(slug(nombre)), crear: !yaNombres.has(slug(nombre)) };
    });
    pintarRevProf();
  }

  async function leerProfes(archivos) {
    try {
      const lista = S.Importar.personas(await S.leerPlanilla(archivos[0]));
      if (!lista.length) throw new Error('No se encontraron nombres en el archivo.');
      revisarProfes(lista);
    } catch (e) { toast(e.message); }
  }
  $('#archivoProf').addEventListener('change', e => { if (e.target.files.length) leerProfes([...e.target.files]); e.target.value = ''; });
  zonaSoltar($('#soltarProf'), leerProfes);
  $('#btnLeerTexto').addEventListener('click', () => {
    const txt = $('#textoProf').value;
    if (!txt.trim()) { $('#textoProf').focus(); return; }
    const lista = S.Importar.personasTexto(txt);
    if (!lista.length) { toast('No se encontraron nombres en el texto.'); return; }
    revisarProfes(lista);
  });

  function pintarRevProf() {
    const caja = $('#revisionProf');
    if (!REVP.length) { caja.innerHTML = ''; return; }
    const n = REVP.filter(p => p.crear).length;
    caja.innerHTML = `<table class="adm-tabla rev-prof"><thead><tr><th></th><th>Nombre</th><th>Usuario</th><th>Clave inicial</th></tr></thead>
      <tbody>${REVP.map((p, i) => `<tr${p.crear ? '' : ' class="apagada"'}>
        <td><input type="checkbox" data-crear="${i}" aria-label="Crear la cuenta de ${esc(p.nombre)}"${p.crear ? ' checked' : ''}></td>
        <td>${esc(p.nombre)}${p.existe ? ' <span class="av-t">· ya tiene cuenta</span>' : ''}</td>
        <td><input class="mono rev-usuario" data-usuario="${i}" value="${esc(p.usuario)}" spellcheck="false" autocomplete="off" aria-label="Usuario"></td>
        <td class="mono">${esc(p.clave)}</td></tr>`).join('')}</tbody></table>
      <div class="rev-pie"><span>La clave inicial es igual al usuario. Al entrar, el sistema le pide al profesor elegir una propia.</span>
        <div class="der"><button type="button" class="btn" id="btnDescProf">Descartar</button><button type="button" class="btn prim" id="btnCrearProf"${n ? '' : ' disabled'}>Crear ${n} ${n === 1 ? 'cuenta' : 'cuentas'}</button></div></div>`;
    caja.querySelectorAll('[data-crear]').forEach(c => c.onchange = () => { REVP[+c.dataset.crear].crear = c.checked; pintarRevProf(); });
    caja.querySelectorAll('[data-usuario]').forEach(inp => inp.onchange = () => {
      const p = REVP[+inp.dataset.usuario];
      p.usuario = p.clave = inp.value.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
      pintarRevProf();
    });
    $('#btnDescProf').onclick = () => { REVP = []; pintarRevProf(); };
    $('#btnCrearProf').onclick = crearProfes;
  }

  async function crearProfes() {
    const b = $('#btnCrearProf'); b.disabled = true;
    const creados = [], errores = [];
    for (const p of REVP.filter(x => x.crear)) {
      b.textContent = `Creando ${creados.length + errores.length + 1}…`;
      try { await A.crearProfesor(p.usuario, p.nombre, p.clave); creados.push(p); }
      catch (e) { errores.push(`${p.nombre}: ${e.message}`); }
    }
    REVP = [];
    await recargar();
    $('#revisionProf').innerHTML = creados.length ? `<div class="credenciales">
      <p><b>${creados.length} ${creados.length === 1 ? 'cuenta creada' : 'cuentas creadas'}.</b> Entrega a cada profesor su usuario y clave inicial, junto con el link de la página de profesores.</p>
      <table class="adm-tabla"><thead><tr><th>Nombre</th><th>Usuario</th><th>Clave inicial</th></tr></thead>
      <tbody>${creados.map(p => `<tr><td>${esc(p.nombre)}</td><td class="mono">${esc(p.usuario)}</td><td class="mono">${esc(p.clave)}</td></tr>`).join('')}</tbody></table>
      <div class="rev-pie"><span></span><div class="der"><button type="button" class="btn" id="btnCopiar">Copiar la tabla</button><button type="button" class="btn fantasma" id="btnCerrarCred">Listo</button></div></div>
      </div>` : '';
    if (creados.length) {
      $('#btnCopiar').onclick = async () => {
        const txt = 'Nombre\tUsuario\tClave inicial\n' + creados.map(p => `${p.nombre}\t${p.usuario}\t${p.clave}`).join('\n');
        try { await navigator.clipboard.writeText(txt); toast('Copiada: pégala en un correo o en Excel.'); } catch (e) { toast('No se pudo copiar. Selecciona la tabla y cópiala a mano.'); }
      };
      $('#btnCerrarCred').onclick = () => { $('#revisionProf').innerHTML = ''; };
    }
    if (errores.length) toast('No se pudo crear: ' + errores.join(' · '));
    $('#textoProf').value = '';
  }

  function pintarProfes() {
    const ps = RES.profesores;
    const estado = p => !p.activo ? '<span class="estado inactiva">Desactivada</span>' : p.pendiente ? '<span class="estado pend">Clave inicial</span>' : '<span class="estado pub">Activa</span>';
    $('#tablaProfes').innerHTML = `<table class="adm-tabla tabla-ev">
      <thead><tr><th>Nombre</th><th>Usuario</th><th>Estado</th><th>Último ingreso</th><th></th></tr></thead>
      <tbody>${ps.map(p => `<tr><td class="ev-nom"><b>${esc(p.nombre)}</b>${p.rol === 'admin' ? ' <span class="usuario">· administración</span>' : ''}</td>
        <td data-l="Usuario" class="mono">${esc(p.usuario)}</td><td data-l="Estado">${estado(p)}</td><td data-l="Último ingreso" class="nw">${fechaHora(p.ultimo)}</td>
        <td class="ev-acc">${p.rol === 'admin' ? '' : `<div class="acc"><button class="btn" data-rest="${esc(p.usuario)}">Restablecer clave</button>
          <button class="btn" data-act="${esc(p.usuario)}" data-v="${p.activo ? '0' : '1'}">${p.activo ? 'Desactivar' : 'Activar'}</button>
          <button class="btn peligro" data-borrar="${esc(p.usuario)}" data-nombre="${esc(p.nombre)}" data-n="${p.evaluaciones || 0}">Eliminar</button></div>`}</td></tr>`).join('')}</tbody></table>`;
    document.querySelectorAll('[data-rest]').forEach(b => b.onclick = async () => {
      const u = b.dataset.rest;
      if (!confirm(`¿Restablecer la clave de ${u}?\n\nLa clave vuelve a ser «${u}» y deberá elegir una nueva al entrar.`)) return;
      try { await A.restablecer(u, u); toast(`Listo: la clave de ${u} es «${u}» hasta que entre y la cambie.`); await recargar(); } catch (e) { toast(e.message); }
    });
    document.querySelectorAll('[data-borrar]').forEach(b => b.onclick = async () => {
      const u = b.dataset.borrar, n = +b.dataset.n;
      if (!confirm(`¿Eliminar la cuenta de ${b.dataset.nombre} (${u})?\n\n` +
        (n ? `También se borran sus ${n} evaluación${n === 1 ? '' : 'es'} y sus links de ayudantes. ` : '') +
        'No se puede deshacer. Si solo quieres que no entre, usa Desactivar.')) return;
      try { await A.eliminarCuenta(u); toast(`Cuenta ${u} eliminada.`); await recargar(); } catch (e) { toast(e.message); }
    });
    document.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
      const u = b.dataset.act, v = b.dataset.v === '1';
      if (!v && !confirm(`¿Desactivar la cuenta ${u}?\n\nNo podrá entrar. Sus evaluaciones y links publicados se mantienen.`)) return;
      try { await A.activar(u, v); await recargar(); } catch (e) { toast(e.message); }
    });
  }

  // =====================================================================
  // Problemáticos (marcados por los profesores; la marca va con el rol)
  // =====================================================================
  let PROB = [];
  const rolVisible = r => {
    if (!r) return '';
    const I = S.Importar, dv = I && I.digitoVerificador ? I.digitoVerificador(r) : '';
    return dv ? r + '-' + dv : r;
  };
  async function cargarProb() {
    try { PROB = (await A.problematicos()) || []; pintarProb(); }
    catch (e) { $('#tablaProb').innerHTML = `<p class="mal-t">${esc(e.message)}</p>`; }
  }
  function pintarProb() {
    const n = PROB.length;
    $('#nProb').textContent = n ? n + (n === 1 ? ' alumno' : ' alumnos') : '';
    $('#probBuscarCampo').hidden = n < 8;
    const q = sinTilde($('#probBuscar').value).toLowerCase().trim();
    const lista = q ? PROB.filter(p => sinTilde([p.nombre, p.rol, rolVisible(p.rol), p.por, p.usuario].join(' ')).toLowerCase().includes(q)) : PROB;
    if (!n) { $('#tablaProb').innerHTML = '<div class="vacio"><p><b>No hay alumnos marcados como problemáticos.</b></p><p>Los profesores los marcan en el paso Alumnos de una evaluación.</p></div>'; return; }
    if (!lista.length) { $('#tablaProb').innerHTML = `<div class="vacio"><p>Nadie coincide con «${esc($('#probBuscar').value.trim())}».</p></div>`; return; }
    $('#tablaProb').innerHTML = `<table class="adm-tabla tabla-ev tabla-prob">
      <thead><tr><th>Alumno</th><th>Rol</th><th>Marcado por</th><th>Fecha</th><th></th></tr></thead>
      <tbody>${lista.map(p => `<tr><td class="ev-nom"><b>${esc(p.nombre)}</b>${p.cursos && p.cursos.length ? `<span class="usuario">${p.cursos.map(esc).join(' · ')}</span>` : ''}</td>
        <td data-l="Rol" class="mono nw">${p.rol ? esc(rolVisible(p.rol)) : '<span class="usuario">sin rol</span>'}</td>
        <td data-l="Marcado por">${esc(p.por)}${p.usuario ? ` <span class="usuario mono">${esc(p.usuario)}</span>` : ''}</td>
        <td data-l="Fecha" class="nw">${fechaHora(p.fecha)}</td>
        <td class="ev-acc"><div class="acc"><button class="btn" data-quitar-prob="${esc(p.clave)}">Quitar marca</button></div></td></tr>`).join('')}</tbody></table>`;
    document.querySelectorAll('[data-quitar-prob]').forEach(b => b.onclick = async () => {
      const p = PROB.find(x => x.clave === b.dataset.quitarProb); if (!p) return;
      if (!confirm(`¿Quitar la marca de problemático a ${p.nombre}?\n\nLa puso ${p.por} el ${fechaHora(p.fecha)}. Deja de aparecer en rojo en las distribuciones nuevas; las ya publicadas no cambian.`)) return;
      b.disabled = true;
      try { await A.quitarProblematico(p.clave); toast(`Listo: ${p.nombre} ya no está marcado como problemático.`); await cargarProb(); }
      catch (e) { b.disabled = false; toast(e.message); }
    });
  }
  $('#probBuscar').addEventListener('input', pintarProb);

  // =====================================================================
  // Semestre
  // =====================================================================
  let SEMS = [];
  const nSem = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  function pintarSemestres(lista) {
    SEMS = lista || [];
    $('#tablaSem').innerHTML = `<table class="adm-tabla tabla-ev">
      <thead><tr><th>Semestre</th><th class="n">Cursos</th><th class="n">Alumnos</th><th class="n">Evaluaciones</th><th></th></tr></thead>
      <tbody>${SEMS.map(s => `<tr><td class="ev-nom"><b class="sem-nom">${esc(s.nombre)}</b></td>
        <td data-l="Cursos" class="n">${s.cursos}</td><td data-l="Alumnos" class="n">${s.alumnos}</td><td data-l="Evaluaciones" class="n">${s.evaluaciones}</td>
        <td class="ev-acc">${s.actual ? '<span class="estado pub">Actual</span>' : `<div class="acc">
          <button class="btn" data-usar="${esc(s.nombre)}">Usar este semestre</button>
          <button class="btn peligro" data-borrar-sem="${esc(s.nombre)}">Eliminar</button></div>`}</td></tr>`).join('')}</tbody></table>`;
    document.querySelectorAll('[data-usar]').forEach(b => b.onclick = () => cambiarA(b.dataset.usar, false));
    document.querySelectorAll('[data-borrar-sem]').forEach(b => b.onclick = async () => {
      const s = SEMS.find(x => x.nombre === b.dataset.borrarSem);
      if (!confirm(`¿Eliminar el semestre ${s.nombre}?\n\nSe borran para siempre ${nSem(s.cursos, 'lista de curso', 'listas de curso')} (${nSem(s.alumnos, 'alumno', 'alumnos')}) y ${nSem(s.evaluaciones, 'evaluación', 'evaluaciones')}, con sus links de ayudantes. No se puede deshacer.`)) return;
      const escrito = prompt(`Para confirmar, escribe el nombre del semestre: ${s.nombre}`);
      if (escrito == null) return;
      if (escrito.trim().toUpperCase() !== s.nombre) { toast('El nombre no coincide: no se eliminó nada.'); return; }
      try { await A.eliminarSemestre(s.nombre); toast(`Semestre ${s.nombre} eliminado.`); await recargar(); } catch (e) { toast(e.message); }
    });
  }
  const normSem = s => String(s || '').trim().replace(/\s+/g, ' ').toUpperCase();
  async function cambiarA(s, nuevo) {
    const ant = RES.semestre;
    if (!confirm(nuevo
      ? `¿Crear el semestre ${s} y usarlo?\n\nLos profesores pasan a trabajar en ${s} (todavía sin listas). El semestre ${ant} queda guardado con todo lo que tiene.`
      : `¿Usar el semestre ${s}?\n\nLos profesores pasan a ver los cursos y evaluaciones de ${s}. El semestre ${ant} queda guardado.`)) return;
    try {
      await A.semestre(s); $('#semNuevo').value = ''; await recargar();
      toast(`Semestre actual: ${s}. ${ant} quedó guardado; si ya no lo necesitas, puedes eliminarlo en esta lista.`);
    } catch (err) { toast(err.message); }
  }
  $('#fSemestre').addEventListener('submit', e => {
    e.preventDefault();
    const s = normSem($('#semNuevo').value);
    if (!/^\d{4}-[12]( [A-Z]{2,10})?$/.test(s)) { toast('Escribe el semestre como 2027-1, 2027-2 o 2026-2 PAE.'); $('#semNuevo').focus(); return; }
    if (s === RES.semestre) { toast('Ese ya es el semestre actual.'); return; }
    if (SEMS.some(x => x.nombre === s)) { cambiarA(s, false); return; }
    cambiarA(s, true);
  });

  // ---------- arranque ----------
  // Vive en profesor.html; lo arranca profesor.js cuando la página está en modo administración.
  S.Admin = {
    async iniciar() { try { await recargar(); } catch (e) { toast(e.message); } }
  };
})();
