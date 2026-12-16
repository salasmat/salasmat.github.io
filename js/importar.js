/* =====================================================================
   Interpreta una lista de curso leída de Excel, venga como venga.
   S.Importar.interpretar(hojas, nombreArchivo) →
     { curso, origenCurso, hoja, alumnos: [{ nombre, apellidos, rol, paralelo, clave }],
       avisos: [texto], ignoradas: [{ fila, motivo }], columnas: texto }

   Acepta, entre otras:
   · una columna «Nombre y Apellido» o columnas separadas (nombres,
     apellido paterno, materno), con o sin títulos;
   · «APELLIDOS, NOMBRES» con coma; nombres en MAYÚSCULAS;
   · rol USM, RUT o ambos (el RUT se reconoce y se descarta: no se guarda);
   · el curso en el nombre del archivo o en una fila de título;
   · el paralelo en una columna o en el título («Paralelo 200»).
   ===================================================================== */
(function () {
  'use strict';
  const S = (typeof window !== 'undefined' ? (window.Salas = window.Salas || {}) : (globalThis.Salas = globalThis.Salas || {}));

  const sinTilde = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const norm = s => sinTilde(s).toLowerCase().replace(/\s+/g, ' ').trim();

  // ---------- códigos ----------
  const RE_CURSO = /(?:^|[^A-Za-z])([A-Za-z]{3,4})[\s_-]?(\d{3,5})(?!\d)/;
  function cursoDe(texto) {
    const m = RE_CURSO.exec(sinTilde(texto));
    if (!m) return null;
    const letras = m[1].toUpperCase();
    if (['ROL', 'RUT', 'SEM', 'PAR', 'SEC', 'ANO', 'HOJ', 'PAG'].includes(letras)) return null;
    return letras + m[2];
  }
  const soloDigitos = s => String(s || '').replace(/[^\dkK]/g, '').toUpperCase();
  // Rol USM: 9 dígitos + verificador, empieza con 19 o 20 (año de ingreso). RUT: 7-8 dígitos + verificador.
  function tipoId(v) {
    const t = String(v || '').trim();
    if (!t || /[a-jl-z]/i.test(t.replace(/k$/i, ''))) return null;
    const d = soloDigitos(t);
    if (/^(19|20)\d{8}$/.test(d) && (/-/.test(t) || d.length === 10)) return 'rol';
    if (/^(19|20)\d{7}[\dK]$/.test(d)) return 'rol';
    if (/^\d{7,8}[\dK]$/.test(d) && (/[.-]/.test(t) || /K$/.test(d))) return 'rut';
    return null;
  }
  const formatoRol = v => { const d = soloDigitos(v); return d.slice(0, -1) + '-' + d.slice(-1); };

  function paraleloDe(v) {
    const t = String(v || '').trim();
    if (!t) return '';
    const m = /^(?:p(?:aralelo)?\.?\s*|sec(?:ci[oó]n)?\.?\s*)?(\d{1,3})(?:[.,]0+)?$/i.exec(t);
    return m ? String(+m[1]) : '';
  }

  // ---------- nombres ----------
  const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'san', 'van', 'von', 'da', 'di', 'dos', 'do', 'mc']);
  // Nombres de pila frecuentes: sirven para decidir si «Juan Pablo Rojas» tiene dos nombres o dos apellidos.
  const NOMBRES = new Set(('agustin agustina alejandra alejandro alonso amanda ana andrea andres angel angela antonia antonio ariel bastian beatriz belen benjamin ' +
    'bruno camila camilo carla carlos carolina catalina cesar clara claudia constanza cristian cristobal daniel daniela david diego eduardo elena elias ' +
    'emilia emilio enrique esteban eva fabian felipe fernanda fernando florencia francisca francisco gabriel gabriela gaspar gonzalo gustavo hector ' +
    'ignacia ignacio ines isabel isidora ivan javiera javier jesus joaquin jorge jose josefa josefina juan julian julieta julio laura leon leonardo lucas ' +
    'lucia luis luciano lukas manuel manuela marcela marcelo maria mariana mario martin martina mateo matias maximiliano maximo mia miguel monserrat ' +
    'nicolas nicole oscar pablo paula paz pedro rafael raul renata ricardo roberto rocio rodrigo rosa samuel santiago sebastian sergio simon sofia ' +
    'tamara tomas trinidad valentina valentin vicente victor victoria ximena yolanda').split(' '));

  // enMedio: la palabra no va al comienzo del nombre completo («Ana de la Fuente»).
  function tituloCase(s, enMedio) {
    return String(s).toLowerCase().split(/(\s+|-)/).map((p, i) =>
      ((i > 0 || enMedio) && PARTICULAS.has(p)) ? p : p.charAt(0).toUpperCase() + p.slice(1)).join('');
  }
  const enMayusculas = s => /[A-ZÁÉÍÓÚÑ]/.test(s) && s === s.toUpperCase() && /[A-ZÁÉÍÓÚÑ]{3}/.test(s);

  // Agrupa partículas con la palabra siguiente: «de la Fuente» es un solo apellido.
  function palabras(s) {
    const t = String(s).trim().split(/\s+/).filter(Boolean), out = [];
    let pend = [];
    t.forEach(w => { if (PARTICULAS.has(w.toLowerCase()) && w.toLowerCase() !== 'y') pend.push(w); else { out.push(pend.concat(w).join(' ')); pend = []; } });
    if (pend.length) { if (out.length) out[out.length - 1] += ' ' + pend.join(' '); else out.push(pend.join(' ')); }
    return out;
  }

  // «Nombres Apellido1 Apellido2» → { nombres, apellidos[] }
  function separarNombre(completo) {
    const s = String(completo).trim();
    if (s.includes(',')) {   // «Apellidos, Nombres»
      const [ap, no] = s.split(',');
      const apellidos = palabras(ap);
      return { nombres: no.trim(), apellidos };
    }
    const p = palabras(s);
    if (p.length <= 1) return { nombres: s, apellidos: [] };
    if (p.length === 2) return { nombres: p[0], apellidos: [p[1]] };
    if (p.length === 3) {
      const segundoEsNombre = NOMBRES.has(norm(p[1])) && !NOMBRES.has(norm(p[2]));
      return segundoEsNombre ? { nombres: p[0] + ' ' + p[1], apellidos: [p[2]] } : { nombres: p[0], apellidos: [p[1], p[2]] };
    }
    return { nombres: p.slice(0, -2).join(' '), apellidos: p.slice(-2) };
  }

  // ---------- columnas ----------
  const TITULOS = [
    ['completo', /^(nombre\s*(y|e|\/|completo|del? (alumno|estudiante))|nombres?\s+y\s+apellidos?|apellidos?\s+y\s+nombres?|alumnos?|estudiantes?|nombre alumno|nombre estudiante)/],
    ['paterno', /(paterno|primer apellido|apellido\s*1|apellido1|ap\.?\s*pat)/],
    ['materno', /(materno|segundo apellido|apellido\s*2|apellido2|ap\.?\s*mat)/],
    ['apellidos', /^apellidos?$/],
    ['nombres', /^(nombres?|primer nombre|nombre\(s\))$/],
    ['rol', /(^|\s)(rol( usm)?|n\.?\s*(°|º|o)?\s*rol|rol estudiante)(\s|$)/],
    ['rut', /(^|\s)(rut|run|r\.u\.t\.?)(\s|$)/],
    ['paralelo', /(paralelo|seccion|^par\.?$|^sec\.?$)/],
    ['otro', /(^n\.?\s*(°|º|o)?$|^#$|^nro|^numero$|correo|mail|carrera|plan|sede|campus|telefono|estado|nota|ingreso|semestre|asignatura|sigla)/]
  ];
  function tituloDe(celda) {
    const t = norm(celda).replace(/[:]/g, '').trim();
    if (!t || t.length > 40) return null;
    for (const [k, re] of TITULOS) if (re.test(t)) return k;
    if (t === 'nombre') return 'completo';
    return null;
  }

  function buscarTitulos(filas) {
    for (let i = 0; i < Math.min(filas.length, 25); i++) {
      const mapa = {};
      (filas[i] || []).forEach((c, j) => { const k = tituloDe(c); if (k && k !== 'otro' && mapa[k] == null) mapa[k] = j; });
      const tieneNombre = mapa.completo != null || mapa.nombres != null || mapa.paterno != null || mapa.apellidos != null;
      if (tieneNombre && Object.keys(mapa).length >= 2) {
        if (mapa.nombres != null && mapa.paterno == null && mapa.apellidos == null && mapa.completo == null) { mapa.completo = mapa.nombres; delete mapa.nombres; }
        return { fila: i, mapa };
      }
    }
    return null;
  }

  // Sin títulos: deduce las columnas por su contenido.
  function deducirColumnas(filas) {
    const datos = filas.filter(f => f && f.filter(Boolean).length >= 2);
    const ancho = Math.max(0, ...datos.map(f => f.length));
    const mapa = {}, textos = [];
    for (let j = 0; j < ancho; j++) {
      const vals = datos.map(f => f[j] || '').filter(Boolean);
      if (vals.length < Math.max(2, datos.length * 0.5)) continue;
      const frac = fn => vals.filter(fn).length / vals.length;
      const nums = vals.map(v => +v);
      const correlativo = vals.every(v => /^\d+$/.test(v)) && nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
      if (correlativo) continue;
      if (frac(v => tipoId(v) === 'rol') > 0.8) { if (mapa.rol == null) mapa.rol = j; continue; }
      if (frac(v => tipoId(v) === 'rut') > 0.8) { if (mapa.rut == null) mapa.rut = j; continue; }
      if (frac(v => paraleloDe(v)) > 0.9 && new Set(vals).size <= Math.max(12, vals.length / 3)) { if (mapa.paralelo == null) mapa.paralelo = j; continue; }
      if (frac(v => /^[\p{L}][\p{L}' .,-]*$/u.test(v)) > 0.8) textos.push(j);
    }
    if (textos.length === 1) mapa.completo = textos[0];
    else if (textos.length === 2) { mapa.nombres = textos[0]; mapa.apellidos = textos[1]; }
    else if (textos.length >= 3) { mapa.nombres = textos[0]; mapa.paterno = textos[1]; mapa.materno = textos[2]; }
    return mapa;
  }

  // ---------- interpretación de una hoja ----------
  function interpretarHoja(filas, nombreArchivo) {
    const avisos = [], ignoradas = [];
    const t = buscarTitulos(filas);
    let mapa, desde;
    if (t) { mapa = t.mapa; desde = t.fila + 1; }
    else { mapa = deducirColumnas(filas); desde = 0; }

    // Si hay columnas con títulos que no reconocimos, revisa su contenido (rol o RUT sin título claro).
    if (t && (mapa.rol == null || mapa.rut == null)) {
      const extra = deducirColumnas(filas.slice(desde));
      if (mapa.rol == null && extra.rol != null && !Object.values(mapa).includes(extra.rol)) mapa.rol = extra.rol;
      if (mapa.rut == null && extra.rut != null && !Object.values(mapa).includes(extra.rut)) mapa.rut = extra.rut;
      if (mapa.paralelo == null && extra.paralelo != null && !Object.values(mapa).includes(extra.paralelo)) mapa.paralelo = extra.paralelo;
    }

    // Curso y paralelo en las filas de título (antes de los datos).
    const cabecera = filas.slice(0, t ? t.fila : 0).map(f => (f || []).join(' ')).join(' ');
    let curso = cursoDe(String(nombreArchivo || '').replace(/\.[a-z]+$/i, '')), origenCurso = curso ? 'archivo' : null;
    if (!curso) { curso = cursoDe(cabecera); if (curso) origenCurso = 'título'; }
    let paraleloFijo = '';
    const mp = /paralelo\s*:?\s*(\d{1,3})/i.exec(sinTilde(cabecera)) || /(?:^|[^a-z])p(?:aralelo)?[\s_-]?(\d{3})(?!\d)/i.exec(sinTilde(String(nombreArchivo || '')));
    if (mp) paraleloFijo = String(+mp[1]);

    const alumnos = [], claves = new Map();
    let mayus = 0, ruts = 0;
    for (let i = desde; i < filas.length; i++) {
      const f = filas[i] || [];
      const c = k => (mapa[k] != null ? String(f[mapa[k]] || '').trim() : '');
      if (!f.some(Boolean)) continue;
      let nombres = '', apellidos = [];
      if (mapa.completo != null) {
        const sep = separarNombre(c('completo'));
        nombres = sep.nombres; apellidos = sep.apellidos;
      } else {
        nombres = c('nombres');
        apellidos = mapa.apellidos != null ? palabras(c('apellidos')) : [c('paterno'), c('materno')].filter(Boolean);
      }
      const completoTxt = [nombres].concat(apellidos).join(' ').trim();
      if (!completoTxt) { ignoradas.push({ fila: i + 1, motivo: 'sin nombre' }); continue; }
      if (tituloDe(completoTxt) || /^(total|subtotal|cantidad)/i.test(norm(completoTxt))) { ignoradas.push({ fila: i + 1, motivo: 'fila de títulos o totales' }); continue; }
      if (!/\p{L}{2}/u.test(completoTxt)) { ignoradas.push({ fila: i + 1, motivo: 'el nombre no parece un nombre' }); continue; }
      if (enMayusculas(completoTxt) || completoTxt === completoTxt.toLowerCase()) {
        mayus++;
        nombres = tituloCase(nombres); apellidos = apellidos.map(a => tituloCase(a, true));
      }
      const paralelo = paraleloDe(c('paralelo')) || paraleloFijo;
      if (!paralelo) { ignoradas.push({ fila: i + 1, motivo: 'sin paralelo' }); continue; }
      let rol = '';
      const vr = c('rol');
      if (vr) { if (tipoId(vr) === 'rut') ruts++; else if (soloDigitos(vr).length >= 8) rol = formatoRol(vr); }
      if (c('rut')) ruts++;
      const nombre = [nombres].concat(apellidos).join(' ').replace(/\s+/g, ' ').trim();
      let clave = rol ? 'r:' + rol : 'n:' + norm(nombre);
      if (claves.has(clave)) {
        const prev = claves.get(clave);
        if (rol || prev.paralelo === paralelo) { ignoradas.push({ fila: i + 1, motivo: 'repetido (fila ' + prev.fila + ')' }); continue; }
        let k = 2; while (claves.has(clave + '#' + k)) k++;
        clave = clave + '#' + k;
      }
      claves.set(clave, { fila: i + 1, paralelo });
      alumnos.push({ nombre, apellidos, rol: rol || null, paralelo, clave });
    }

    if (mayus) avisos.push(`${mayus} nombres venían en MAYÚSCULAS o minúsculas: se escribieron con mayúscula inicial.`);
    if (mapa.rut != null || ruts) avisos.push('La lista trae RUT: se reconoció y no se guarda.');
    if (mapa.rol == null) avisos.push('La lista no trae rol USM: los alumnos se reconocen por su nombre al actualizar la lista.');
    if (paraleloFijo && mapa.paralelo == null) avisos.push(`Sin columna de paralelo: se usó el paralelo ${paraleloFijo} del título.`);
    const por = {}; alumnos.forEach(a => { por[a.paralelo] = (por[a.paralelo] || 0) + 1; });
    const desc = ['completo', 'nombres', 'paterno', 'materno', 'apellidos', 'rol', 'rut', 'paralelo']
      .filter(k => mapa[k] != null).map(k => ({ completo: 'nombre completo', nombres: 'nombres', paterno: 'apellido paterno', materno: 'apellido materno', apellidos: 'apellidos', rol: 'rol', rut: 'RUT (se descarta)', paralelo: 'paralelo' })[k] + ' (col. ' + String.fromCharCode(65 + mapa[k]) + ')');
    return { curso, origenCurso, alumnos, paralelos: por, avisos, ignoradas, columnas: desc.join(' · '), titulos: !!t };
  }

  // Lista de personas (profesores): solo nombres. → [{ nombres, apellidos[] }]
  function personas(hojas) {
    let mejor = [];
    (hojas || []).forEach(h => {
      const filas = h.filas;
      const t = buscarTitulos(filas);
      const mapa = t ? t.mapa : deducirColumnas(filas);
      const out = [];
      for (let i = t ? t.fila + 1 : 0; i < filas.length; i++) {
        const f = filas[i] || [];
        const c = k => (mapa[k] != null ? String(f[mapa[k]] || '').trim() : '');
        let nombres, apellidos;
        if (mapa.completo != null) ({ nombres, apellidos } = separarNombre(c('completo')));
        else { nombres = c('nombres'); apellidos = mapa.apellidos != null ? palabras(c('apellidos')) : [c('paterno'), c('materno')].filter(Boolean); }
        const txt = [nombres].concat(apellidos).join(' ').trim();
        if (!txt || !/\p{L}{2}/u.test(txt) || tituloDe(txt)) continue;
        if (enMayusculas(txt) || txt === txt.toLowerCase()) { nombres = tituloCase(nombres); apellidos = apellidos.map(a => tituloCase(a, true)); }
        out.push({ nombres, apellidos });
      }
      if (out.length > mejor.length) mejor = out;
    });
    return mejor;
  }

  S.Importar = {
    cursoDe, tipoId, separarNombre, paraleloDe, personas,
    interpretar(hojas, nombreArchivo) {
      if (!hojas || !hojas.length) throw new Error('El archivo no tiene hojas.');
      // Usa la hoja con más alumnos reconocidos.
      let mejor = null;
      hojas.forEach(h => {
        let r;
        try { r = interpretarHoja(h.filas, nombreArchivo); } catch (e) { return; }
        r.hoja = h.nombre;
        if (!mejor || r.alumnos.length > mejor.alumnos.length) mejor = r;
      });
      if (!mejor || !mejor.alumnos.length) throw new Error('No se encontraron alumnos. Revisa que la planilla tenga una columna con nombres y otra con el paralelo.');
      if (hojas.length > 1) mejor.avisos.unshift(`Se usó la hoja «${mejor.hoja}».`);
      return mejor;
    }
  };
})();
