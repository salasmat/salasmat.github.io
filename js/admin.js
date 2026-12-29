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
  const FUENTES = new Map();   // archivo → { hojas, nombre, columnas }: para leerlo de nuevo con otras columnas
  async function agregarListas(listas, origen) {
    REV = REV.filter(x => x.origen !== origen);
    for (const r of listas) {
      const campus = Object.keys(r.campus || {});
      const item = { origen, archivo: origen, curso: r.curso || '', r, error: '', soloPar: true, parTodos: '', cmp: null, cargando: false, sinPar: new Set(),
        // Con alumnos de varios campus, parte solo con los de Vitacura.
        sinCampus: new Set(campus.length > 1 && campus.includes('Vitacura') ? campus.filter(c => c !== 'Vitacura') : []) };
      REV.push(item);
    }
    pintarRevision();
    await Promise.all(REV.filter(x => x.origen === origen).map(prepararComparacion));
  }
  const falla = (origen, e) => { REV = REV.filter(x => x.origen !== origen); REV.push({ origen, archivo: origen, error: e.message }); pintarRevision(); };
  async function interpretarFuente(origen) {
    const s = FUENTES.get(origen);
    try {
      const listas = S.Importar.interpretarLibro(s.hojas, s.nombre, { columnas: s.columnas });
      if (s.escrito) listas.forEach(l => { if (l.origenCurso === 'archivo') l.origenCurso = 'escrito'; });
      await agregarListas(listas, origen);
    } catch (e) { falla(origen, e); }
  }
  async function leerArchivos(archivos) {
    for (const a of archivos) {
      let sueltos;
      try { sueltos = await S.abrirArchivos([a]); } catch (e) { falla(a.name, e); continue; }   // un .zip con varias listas
      for (const f of sueltos) {
        FUENTES.delete(f.name);
        try { FUENTES.set(f.name, { hojas: await S.leerPlanilla(f), nombre: f.name, columnas: {} }); }
        catch (e) { falla(f.name, e); continue; }
        await interpretarFuente(f.name);
      }
    }
  }
  $('#archivos').addEventListener('change', e => { leerArchivos([...e.target.files]); e.target.value = ''; });
  zonaSoltar($('#soltar'), leerArchivos);
  let nPegado = 0;
  $('#btnLeerPegado').addEventListener('click', async () => {
    const txt = $('#textoLista').value;
    if (!txt.trim()) { $('#textoLista').focus(); return; }
    const cursoEscrito = $('#cursoPegado').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const origen = 'Lista pegada ' + (++nPegado);
    FUENTES.set(origen, { hojas: S.Importar.desdeTexto(txt), nombre: cursoEscrito, columnas: {}, escrito: true });
    await interpretarFuente(origen);
    if (REV.some(x => x.origen === origen && !x.error)) { $('#textoLista').value = ''; $('#cursoPegado').value = ''; }
  });

  // ---------- elegir las columnas a mano ----------
  const TIPOS_COL = [['', 'No usar'], ['completo', 'Nombre completo'], ['nombres', 'Nombres'], ['segundo', 'Segundo nombre'], ['apellidos', 'Apellidos'], ['paterno', 'Apellido paterno'],
    ['materno', 'Apellido materno'], ['rol', 'Rol'], ['dv', 'Dígito verificador'], ['paralelo', 'Paralelo'], ['curso', 'Curso'], ['campus', 'Campus'], ['estado', 'Estado']];
  function elegirColumnas(origen) {
    const s = FUENTES.get(origen); if (!s) return;
    let d = $('#dlgCols');
    if (!d) { d = document.createElement('dialog'); d.id = 'dlgCols'; d.className = 'dlg dlg-ancho'; d.setAttribute('aria-labelledby', 'colsTit'); document.body.appendChild(d); }
    const hojas = s.hojas.filter(h => h.filas.some(f => f.some(Boolean)));
    if (!hojas.length) { toast('El archivo no trae datos.'); return; }
    const plan = {};
    hojas.forEach(h => {
      const antes = s.columnas[h.nombre], det = antes || S.Importar.detectar(h.filas), mapa = Object.assign({}, det.mapa);
      delete mapa.rut;
      plan[h.nombre] = { usar: antes !== null, mapa, desde: det.desde };
    });
    let act = hojas[0].nombre;
    const sirve = p => p.mapa.completo != null || (p.mapa.nombres != null && (p.mapa.apellidos != null || p.mapa.paterno != null));
    const pintar = () => {
      const h = hojas.find(x => x.nombre === act), p = plan[act];
      const ancho = Math.min(40, Math.max(...h.filas.slice(0, 200).map(f => f.length)));
      const cols = [...Array(ancho).keys()].filter(j => h.filas.slice(0, 200).some(f => f[j]));
      const tipoDe = j => Object.keys(p.mapa).find(k => p.mapa[k] === j) || '';
      const ini = Math.max(0, p.desde - 2), usadas = Object.values(plan).filter(x => x.usar), ok = usadas.length && usadas.every(sirve);
      d.innerHTML = `<div class="dlg-cab"><h2 id="colsTit">Elegir las columnas</h2></div>
        <div class="dlg-txt">
          <p>Indica qué trae cada columna de <b>${esc(origen)}</b>. Basta con el nombre; el rol y el paralelo ayudan a actualizar la lista después. El RUT no se usa ni se guarda.</p>
          <div class="cols-op">
            ${hojas.length > 1 ? `<label class="cols-campo"><span>Hoja</span><select id="colHoja">${hojas.map(x => `<option${x.nombre === act ? ' selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select></label>
            <label class="check"><input type="checkbox" id="colUsar"${p.usar ? ' checked' : ''}> Usar esta hoja</label>` : ''}
            <label class="cols-campo"><span>El primer alumno está en la fila</span><input type="number" id="colDesde" min="1" max="${h.filas.length}" value="${p.desde + 1}"></label>
          </div>
          <div class="cols-tabla${p.usar ? '' : ' apagada'}"><table><thead><tr><th></th>${cols.map(j => `<th><span>${S.Importar.letraCol(j)}</span><select data-col="${j}" aria-label="Columna ${S.Importar.letraCol(j)}"${tipoDe(j) ? ' class="puesta"' : ''}>${TIPOS_COL.map(([v, t]) => `<option value="${v}"${tipoDe(j) === v ? ' selected' : ''}>${t}</option>`).join('')}</select></th>`).join('')}</tr></thead>
            <tbody>${h.filas.slice(ini, ini + 9).map((f, i) => `<tr${ini + i < p.desde ? ' class="antes"' : ''}><th>${ini + i + 1}</th>${cols.map(j => `<td>${esc(String(f[j] || '').slice(0, 40))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
          ${ok ? '' : `<p class="rev-est tope">${usadas.length ? 'Falta indicar el nombre: una columna con el nombre completo, o una con los nombres y otra con los apellidos.' : 'Elige al menos una hoja.'}</p>`}
        </div>
        <div class="dlg-pie">${Object.keys(s.columnas).length ? '<button type="button" class="btn fantasma" id="colAuto">Volver a lo automático</button>' : ''}<button type="button" class="btn" id="colNo">Cancelar</button><button type="button" class="btn prim" id="colSi"${ok ? '' : ' disabled'}>Leer con estas columnas</button></div>`;
      if ($('#colHoja')) { $('#colHoja').onchange = e => { act = e.target.value; pintar(); }; $('#colUsar').onchange = e => { p.usar = e.target.checked; pintar(); }; }
      $('#colDesde').onchange = e => { p.desde = Math.min(h.filas.length, Math.max(1, Math.round(+e.target.value) || 1)) - 1; pintar(); };
      d.querySelectorAll('[data-col]').forEach(x => x.onchange = () => {
        const j = +x.dataset.col, v = x.value;
        Object.keys(p.mapa).forEach(k => { if (p.mapa[k] === j) delete p.mapa[k]; });
        if (v) { p.mapa[v] = j; if (v === 'completo') ['nombres', 'segundo', 'apellidos', 'paterno', 'materno'].forEach(k => delete p.mapa[k]); else if (['nombres', 'apellidos', 'paterno'].includes(v)) delete p.mapa.completo; }
        pintar(); const n = d.querySelector(`[data-col="${j}"]`); if (n) n.focus();
      });
      $('#colNo').onclick = () => d.close();
      if ($('#colAuto')) $('#colAuto').onclick = () => { s.columnas = {}; d.close(); interpretarFuente(origen); };
      $('#colSi').onclick = () => { s.columnas = {}; hojas.forEach(x => { const q = plan[x.nombre]; s.columnas[x.nombre] = q.usar ? { mapa: q.mapa, desde: q.desde } : null; }); d.close(); interpretarFuente(origen); };
    };
    pintar(); d.showModal();
  }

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
  // Los que se van a cargar: sin los campus ni los paralelos que se dejaron fuera.
  const delCampus = it => it.r.alumnos.filter(a => !it.sinCampus.has(a.campus || ''));
  const elegidos = it => delCampus(it).filter(a => !it.sinPar.has(a.paralelo || ''));
  const alumnosDe = it => elegidos(it).map(a => { const x = Object.assign({}, a, { paralelo: a.paralelo || it.parTodos }); delete x.campus; return x; });
  const sinParalelo = it => elegidos(it).filter(a => !a.paralelo).length;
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
    if (!elegidos(item).length) return false;
    if (sinParalelo(item) && !/^\d{1,3}$/.test(item.parTodos)) return false;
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
      if (it.error) return `<article class="rev rev-error"><header><b class="mono">${esc(it.archivo)}</b><button type="button" class="btn fantasma" data-quitar="${i}">Quitar</button></header><p class="rev-msg">${esc(it.error)}</p>${FUENTES.has(it.origen) ? `<p><button type="button" class="btn" data-columnas="${i}">Elegir las columnas a mano</button></p>` : ''}</article>`;
      const r = it.r, est = RE_CURSO_OK(it.curso) ? estadoCurso(it.curso) : null;
      const dup = REV.filter(x => x.curso === it.curso && !x.error).length > 1;
      const cuantos = {}, van = elegidos(it), faltaPar = sinParalelo(it), campus = Object.keys(r.campus || {}).sort();
      delCampus(it).forEach(a => { if (a.paralelo) cuantos[a.paralelo] = (cuantos[a.paralelo] || 0) + 1; });
      const pars = Object.keys(cuantos).sort(ordenPar);
      const chip = (tipo, v, n, fuera) => `<button type="button" class="chip-par" data-${tipo}="${esc(v)}" data-i="${i}" aria-pressed="${!fuera}"><span>${tipo === 'par' ? 'Par. ' : ''}${esc(v)}</span><b>${n}</b></button>`;
      const muestra = van.slice(0, 300);
      const origen = { archivo: 'curso tomado del nombre del archivo', 'título': 'curso tomado del título de la planilla', hoja: 'curso tomado del nombre de la hoja', columna: 'curso tomado de la columna de cursos', escrito: 'curso escrito junto a la lista' }[r.origenCurso];
      return `<article class="rev${listo(it) ? '' : ' rev-pend'}">
        <header>
          <div class="rev-curso">
            <label for="cur${i}">Curso</label>
            <input id="cur${i}" data-curso="${i}" value="${esc(it.curso)}" placeholder="MAT021" maxlength="10" spellcheck="false" autocomplete="off">
          </div>
          ${faltaPar ? `<div class="rev-curso">
            <label for="par${i}">Paralelo</label>
            <input id="par${i}" data-partodos="${i}" value="${esc(it.parTodos)}" placeholder="100" maxlength="3" inputmode="numeric" autocomplete="off">
          </div>` : ''}
          <div class="rev-arch"><span class="mono">${esc(it.archivo)}</span><span>${origen ? esc(origen) : '<b class="mal-t">no se encontró el curso: escríbelo</b>'}</span>
            ${faltaPar ? `<span><b class="mal-t">${faltaPar === van.length ? 'no se encontró el paralelo: escríbelo' : faltaPar === 1 ? 'un alumno sin paralelo: escribe cuál es' : faltaPar + ' alumnos sin paralelo: escribe cuál es'}</b></span>` : ''}</div>
          <button type="button" class="btn fantasma" data-quitar="${i}">Quitar</button>
        </header>
        <div class="rev-datos">
          <div class="rev-total"><b>${van.length}</b> ${van.length === 1 ? 'alumno' : 'alumnos'}${van.length < r.alumnos.length ? ` de ${r.alumnos.length}` : ''}</div>
          <div class="rev-pars">${pars.length > 1 ? pars.map(p => chip('par', p, cuantos[p], it.sinPar.has(p))).join('') : pars.map(p => `<span class="chip-par"><span>Par. ${esc(p)}</span><b>${cuantos[p]}</b></span>`).join('')}</div>
        </div>
        ${campus.length > 1 ? `<div class="rev-datos rev-campus"><span class="rev-total">Campus</span><div class="rev-pars">${campus.map(c => chip('campus', c, r.campus[c], it.sinCampus.has(c))).join('')}</div></div>` : ''}
        ${pars.length > 1 || campus.length > 1 ? `<p class="rev-col">Toca un paralelo${campus.length > 1 ? ' o un campus' : ''} para dejarlo fuera o volver a incluirlo.</p>` : ''}
        <p class="rev-col">Columnas usadas: ${esc(r.columnas)}. Lo demás se ignora. ${FUENTES.has(it.origen) ? `<button type="button" class="enlace" data-columnas="${i}">Corregir las columnas</button>` : ''}</p>
        ${est ? `<p class="rev-est ${est.tipo}">${esc(est.txt)}</p>` : ''}
        ${bloqueCambios(it)}
        ${dup ? '<p class="rev-est tope">Hay dos listas para este curso: quita una.</p>' : ''}
        ${r.avisos.length ? `<ul class="rev-avisos">${r.avisos.map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
        ${r.ignoradas.length ? `<details class="rev-det"><summary>${r.ignoradas.length} ${r.ignoradas.length === 1 ? 'fila no se usó' : 'filas no se usaron'}</summary><ul>${r.ignoradas.slice(0, 50).map(x => `<li>${x.hoja ? 'Hoja «' + esc(x.hoja) + '», fila ' : 'Fila '}${x.fila}: ${esc(x.motivo)}</li>`).join('')}</ul></details>` : ''}
        <details class="rev-det"><summary>Ver los alumnos</summary>
          <table class="rev-tabla"><thead><tr><th>Nombre</th><th>Apellidos</th><th>Rol</th><th>Paralelo</th></tr></thead>
          <tbody>${muestra.map(a => `<tr><td>${esc(a.nombre)}</td><td>${esc(a.apellidos.join(' · '))}</td><td class="mono">${esc(a.rol || '—')}</td><td class="n">${esc(a.paralelo || it.parTodos || '—')}</td></tr>`).join('')}</tbody></table>
          ${van.length > muestra.length ? `<p class="rev-col">… y ${van.length - muestra.length} más.</p>` : ''}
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
    caja.querySelectorAll('[data-columnas]').forEach(b => b.onclick = () => elegirColumnas(REV[+b.dataset.columnas].origen));
    caja.querySelectorAll('.chip-par[data-i]').forEach(b => b.onclick = () => {
      const it = REV[+b.dataset.i], tipo = b.dataset.par != null ? 'par' : 'campus', v = b.dataset[tipo], fuera = tipo === 'par' ? it.sinPar : it.sinCampus;
      fuera.has(v) ? fuera.delete(v) : fuera.add(v);
      recomparar(it); pintarRevision();
      const n = [...document.querySelectorAll(`#revision [data-${tipo}][data-i="${b.dataset.i}"]`)].find(x => x.dataset[tipo] === v); if (n) n.focus();
    });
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
    $('#btnLimpiar').onclick = () => { REV = []; FUENTES.clear(); pintarRevision(); };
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
      <thead><tr><th>Curso</th><th class="n">Alumnos</th><th>Paralelos</th><th>Lista</th><th>Última carga</th><th></th></tr></thead>
      <tbody>${c.map(x => `<tr><td><b class="mono">${esc(x.codigo)}</b></td><td class="n">${x.alumnos}</td>
        <td><div class="rev-pars">${Object.keys(x.paralelos || {}).sort(ordenPar).map(p => `<span class="chip-par"><span>${esc(p)}</span><b>${x.paralelos[p]}</b></span>`).join('')}</div></td>
        <td>${veces(x.cargas)}</td>
        <td class="nw">${fechaHora(x.actualizado)}</td>
        <td class="ev-acc"><button type="button" class="btn" data-verlista="${esc(x.codigo)}" aria-expanded="${!!VER && VER.codigo === x.codigo}">${VER && VER.codigo === x.codigo ? 'Cerrar' : 'Ver y corregir'}</button></td></tr>`).join('')}</tbody></table>`
      : `<div class="vacio"><p><b>Todavía no hay listas este semestre.</b></p><p>Carga los Excel de los cursos arriba.</p></div>`;
    document.querySelectorAll('[data-verlista]').forEach(b => b.onclick = () => (VER && VER.codigo === b.dataset.verlista ? cerrarLista() : verLista(b.dataset.verlista)));
    if (VER && !c.some(x => x.codigo === VER.codigo)) cerrarLista();
  }

  // ---------- la lista de un curso: buscar, filtrar, corregir a mano y descargar ----------
  let VER = null;   // { codigo, todos, q, par, bajas }
  function cerrarLista() { VER = null; $('#verLista').innerHTML = ''; pintarCursos(); }
  async function verLista(codigo) {
    VER = { codigo, todos: null, q: '', par: '', bajas: false };
    pintarCursos();
    $('#verLista').innerHTML = '<p class="usuario">Cargando la lista…</p>';
    try { await traerLista(); marcoLista(); $('#verLista').scrollIntoView({ block: 'nearest' }); $('#lsBuscar').focus({ preventScroll: true }); }
    catch (e) { $('#verLista').innerHTML = `<p class="mal-t">${esc(e.message)}</p>`; }
  }
  async function traerLista() {
    const cod = VER.codigo, l = await A.alumnosCurso(RES.semestre, cod);
    if (!VER || VER.codigo !== cod) return;
    VER.todos = l.sort((a, b) => apellidosDe(a).localeCompare(apellidosDe(b), 'es'));
  }
  const apellidosDe = a => ((a.apellidos || []).join(' ') + ' ' + a.nombre).trim();
  const paralelosDe = () => [...new Set(VER.todos.filter(a => a.activo).map(a => a.paralelo))].sort(ordenPar);
  function marcoLista() {
    $('#verLista').innerHTML = `<div class="ver-lista">
      <div class="inicio-cab"><h3>Lista de <span class="mono">${esc(VER.codigo)}</span></h3><button type="button" class="btn" id="lsExcel">Descargar Excel</button></div>
      <div class="filtros"><input class="buscar" id="lsBuscar" type="search" placeholder="Buscar por nombre o rol" aria-label="Buscar en la lista" autocomplete="off" spellcheck="false"><span id="lsPar" class="filtros-grupo"></span></div>
      <p class="rev-col" id="lsCuenta" role="status"></p>
      <div class="tabla-alumnos"><table class="ls-tabla"><thead><tr><th>Nombre</th><th>Rol</th><th>Paralelo</th><th></th></tr></thead><tbody id="lsFilas"></tbody></table></div>
      <details class="pegar-lista"><summary>Agregar un alumno a mano</summary>
        <form class="ls-form" id="lsForm">
          <div class="campo ls-nombre"><label for="lsNombre">Nombre completo</label><input id="lsNombre" placeholder="Nombres y apellidos" autocomplete="off" spellcheck="false" required></div>
          <div class="campo"><label for="lsRol">Rol</label><input id="lsRol" placeholder="202412345-6" autocomplete="off" inputmode="text"></div>
          <div class="campo"><label for="lsNuevoPar">Paralelo</label><input id="lsNuevoPar" list="lsPars" maxlength="3" inputmode="numeric" autocomplete="off" required><datalist id="lsPars"></datalist></div>
          <button type="submit" class="btn prim">Agregar</button>
        </form></details></div>`;
    $('#lsBuscar').addEventListener('input', e => { VER.q = e.target.value; pintarLista(); });
    $('#lsPar').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.baja) { VER.bajas = !VER.bajas; VER.par = ''; } else { VER.bajas = false; VER.par = b.dataset.p; }
      pintarLista();
    };
    $('#lsExcel').onclick = descargarLista;
    $('#lsForm').onsubmit = e => { e.preventDefault(); agregarUno(); };
    $('#lsFilas').addEventListener('change', e => { const s = e.target.closest('[data-cambiar]'); if (s) cambiarParalelo(VER.todos.find(a => a.id === s.dataset.cambiar), s.value); });
    $('#lsFilas').addEventListener('click', e => { const b = e.target.closest('[data-baja-al]'); if (b) alternarBaja(VER.todos.find(a => a.id === b.dataset.bajaAl)); });
    pintarLista();
  }
  const visiblesLista = () => {
    const q = sinTilde(VER.q).toLowerCase().trim().split(/\s+/).filter(Boolean);
    return VER.todos.filter(a => a.activo === !VER.bajas && (!VER.par || a.paralelo === VER.par) && q.every(w => sinTilde(a.nombre + ' ' + rolVisible(a.rol)).toLowerCase().includes(w)));
  };
  function pintarLista() {
    const pars = paralelosDe(), act = VER.todos.filter(a => a.activo).length, bajas = VER.todos.length - act, l = visiblesLista();
    $('#lsPar').innerHTML = [['', 'Todos']].concat(pars.map(p => [p, 'Par. ' + p])).map(([v, t]) => `<button type="button" data-p="${esc(v)}" aria-pressed="${!VER.bajas && VER.par === v}">${esc(t)}</button>`).join('') +
      (bajas ? `<button type="button" data-baja="1" aria-pressed="${VER.bajas}">Ya no están · ${bajas}</button>` : '');
    $('#lsPars').innerHTML = pars.map(p => `<option value="${esc(p)}">`).join('');
    $('#lsCuenta').textContent = `${l.length} de ${VER.bajas ? bajas : act} ${(VER.bajas ? bajas : act) === 1 ? 'alumno' : 'alumnos'}`;
    $('#lsFilas').innerHTML = l.map(a => `<tr><td>${esc(a.nombre)}</td><td class="mono nw">${a.rol ? esc(rolVisible(a.rol)) : '—'}</td>
      <td>${a.activo ? `<select data-cambiar="${esc(a.id)}" aria-label="Paralelo de ${esc(a.nombre)}">${pars.map(p => `<option${p === a.paralelo ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select>` : esc(a.paralelo)}</td>
      <td><div class="acc"><button type="button" class="btn" data-baja-al="${esc(a.id)}">${a.activo ? 'Sacar de la lista' : 'Volver a la lista'}</button></div></td></tr>`).join('') || '<tr><td colspan="4" class="usuario">Nadie coincide con el filtro.</td></tr>';
  }
  // Guarda la lista completa con un cambio. Antes la vuelve a leer, por si alguien la actualizó entretanto.
  async function corregir(cambio, listoTxt) {
    const cod = VER.codigo;
    try {
      await traerLista();
      const lista = VER.todos.filter(a => a.activo).map(a => ({ id: a.id, nombre: a.nombre, apellidos: a.apellidos || [], rol: a.rol, paralelo: a.paralelo, clave: a.clave }));
      const nueva = cambio(lista);
      if (!nueva.length) throw new Error('El curso no puede quedar sin alumnos.');
      await A.cargarCurso(cod, nueva);
      toast(listoTxt);
      RES = await A.resumen(); await traerLista(); pintarCursos();
      await Promise.all(REV.filter(x => x.curso === cod).map(prepararComparacion));
      if (VER) pintarLista();
      return true;
    } catch (e) { toast(e.message); if (VER && VER.todos) pintarLista(); return false; }
  }
  function cambiarParalelo(a, p) {
    if (!a || p === a.paralelo) return;
    if (!confirm(`¿Pasar a ${a.nombre} del paralelo ${a.paralelo} al ${p}?`)) { pintarLista(); return; }
    corregir(l => l.map(x => (x.id === a.id ? Object.assign(x, { paralelo: p }) : x)), `${a.nombre} quedó en el paralelo ${p}.`);
  }
  function alternarBaja(a) {
    if (!a) return;
    if (!a.activo) { corregir(l => l.concat({ id: a.id, nombre: a.nombre, apellidos: a.apellidos || [], rol: a.rol, paralelo: a.paralelo, clave: a.clave }), `${a.nombre} volvió a la lista.`); return; }
    if (!confirm(`¿Sacar a ${a.nombre} de la lista de ${VER.codigo}?\n\nDeja de estar disponible para las distribuciones nuevas. Puedes devolverlo desde «Ya no están».`)) return;
    corregir(l => l.filter(x => x.id !== a.id), `${a.nombre} ya no está en la lista de ${VER.codigo}.`);
  }
  async function agregarUno() {
    const I = S.Importar, txt = $('#lsNombre').value.replace(/\s+/g, ' ').trim(), par = $('#lsNuevoPar').value.trim(), rolTxt = $('#lsRol').value.trim();
    if (!/^[\p{L}\p{M}][\p{L}\p{M}' .,-]*$/u.test(txt) || txt.split(' ').length < 2) { toast('Escribe el nombre y al menos un apellido, sin números.'); $('#lsNombre').focus(); return; }
    if (!/^\d{1,3}$/.test(par)) { toast('Escribe el paralelo, por ejemplo 100.'); $('#lsNuevoPar').focus(); return; }
    let rol = null;
    if (rolTxt) {
      const r = I.rolDe(rolTxt);
      if (!/^(19|20)\d{7}$/.test(r.rol)) { toast('El rol tiene 9 dígitos y empieza con el año de ingreso, por ejemplo 202412345-6.'); $('#lsRol').focus(); return; }
      if (r.dv && I.digitoVerificador(r.rol) !== r.dv) { toast('El dígito verificador no coincide con ese rol: revísalo.'); $('#lsRol').focus(); return; }
      rol = r.rol;
    }
    const n = I.separarNombre(txt), nombres = I.nombrePropio(n.nombres), apellidos = n.apellidos.map(x => I.nombrePropio(x, true)), nombre = [nombres].concat(apellidos).join(' ').trim();
    const igual = a => (rol && a.rol ? I.rolDe(a.rol).rol === rol : I.claveNombre(a.nombre) === I.claveNombre(nombre));
    const ya = VER.todos.find(a => igual(a) && a.activo) || VER.todos.find(igual);
    if (ya && ya.activo) { toast(`${ya.nombre} ya está en la lista, en el paralelo ${ya.paralelo}.`); return; }
    if (!paralelosDe().includes(par) && !confirm(`El curso ${VER.codigo} no tiene un paralelo ${par}. ¿Crearlo con este alumno?`)) return;
    const bien = await corregir(l => l.concat(ya ? { id: ya.id, nombre, apellidos, rol: rol || ya.rol, paralelo: par, clave: ya.clave } : { nombre, apellidos, rol, paralelo: par, clave: I.claveDe(rol, nombre) }), `${nombre} quedó en el paralelo ${par} de ${VER.codigo}.`);
    if (bien && $('#lsForm')) { $('#lsForm').reset(); $('#lsNombre').focus(); }
  }
  function descargarLista() {
    const l = visiblesLista();
    if (!l.length) { toast('No hay alumnos que descargar con ese filtro.'); return; }
    const deNombres = a => { const ap = (a.apellidos || []).join(' '); return ap && a.nombre.endsWith(ap) ? a.nombre.slice(0, -ap.length).trim() : a.nombre; };
    S.descargarExcel(S.excelTabla({ nombre: VER.codigo, titulo: VER.codigo + (VER.par ? ' · Paralelo ' + VER.par : ''), detalle: `Semestre ${RES.semestre} · ${l.length} ${l.length === 1 ? 'alumno' : 'alumnos'}${VER.bajas ? ' que ya no están en la lista' : ''}`,
      columnas: ['N°', 'Rol', 'Apellidos', 'Nombres', 'Paralelo'], filas: l.map((a, i) => [i + 1, rolVisible(a.rol), (a.apellidos || []).join(' '), deNombres(a), a.paralelo]), anchos: [6, 15, 32, 32, 10] }), `Lista ${VER.codigo}${VER.par ? ' P' + VER.par : ''} ${RES.semestre}`);
    toast('Lista descargada en Excel.');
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
      const lista = S.Importar.personas(await S.leerPlanilla((await S.abrirArchivos(archivos))[0]));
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

  let FILP = 'todas';
  $('#profFiltros').addEventListener('click', e => { const b = e.target.closest('[data-fp]'); if (b) { FILP = b.dataset.fp; pintarProfes(); } });
  $('#profBuscar').addEventListener('input', () => pintarProfes());
  function pintarProfes() {
    const todas = RES.profesores, q = sinTilde($('#profBuscar').value).toLowerCase().trim();
    const TIPO = { todas: () => true, activas: p => p.activo && !p.pendiente, pend: p => p.activo && p.pendiente, inact: p => !p.activo };
    $('#profFiltros').hidden = todas.length < 6;
    $('#profFiltros').querySelectorAll('[data-fp]').forEach(b => { const n = todas.filter(TIPO[b.dataset.fp]).length; b.setAttribute('aria-pressed', String(b.dataset.fp === FILP)); b.hidden = !n && b.dataset.fp !== FILP; b.querySelector('b').textContent = n; });
    const ps = todas.filter(p => TIPO[FILP](p) && (!q || sinTilde(p.nombre + ' ' + p.usuario).toLowerCase().includes(q)));
    if (!ps.length && todas.length) { $('#tablaProfes').innerHTML = '<div class="vacio"><p>Ninguna cuenta coincide con el filtro.</p></div>'; return; }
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
