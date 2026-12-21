/* =====================================================================
   Interpreta listas de curso y de profesores, vengan como vengan.

   S.Importar.interpretarLibro(hojas, nombreArchivo) → [lista por curso]
     Un libro puede traer un curso por hoja, una hoja por paralelo o una
     sola hoja con una columna de curso: devuelve una lista por curso.
     Cada lista: { curso, origenCurso, hojas, alumnos: [{ nombre, apellidos,
       rol, paralelo, clave }], paralelos, avisos, ignoradas, columnas,
       sinParalelo }
   S.Importar.interpretar(hojas, nombreArchivo) → la lista con más alumnos.
   S.Importar.desdeTexto(texto) → hojas (lo pegado desde Excel o una web).
   S.Importar.comparar(existentes, nuevos, soloParalelos) → qué cambia.
   S.Importar.personas(hojas) / personasTexto(texto) → profesores.
   S.Importar.nombrePropio(texto) → «juan PÉREZ» → «Juan Pérez».

   Lo que se reconoce:
   · títulos en cualquier orden y en cualquier fila de las primeras 120;
     sin títulos, las columnas se deducen por su contenido;
   · «Nombre completo», «APELLIDOS, NOMBRES», «PÉREZ SOTO JUAN» o
     columnas separadas (nombres, paterno, materno);
   · rol USM con o sin dígito verificador, en una columna o en dos («ROL» y
     «DV»); se guarda sin el dígito, que sirve para revisar que el rol se
     leyó bien (módulo 11). El RUT se reconoce y se descarta: no se guarda;
   · el curso en una columna, en un título («Asignatura: MATE25- - …»), en el
     nombre de la hoja o en el del archivo («Curso_MAT034-_100 …»);
   · el paralelo en una columna, en un título o en el nombre de la hoja o del
     archivo. En Vitacura los paralelos son 100, 101, 102…: una columna sin
     título solo se toma como paralelo si trae números así (un «DV» de un
     dígito nunca pasa por paralelo);
   · .xlsx, .xls (Excel 97-2003), .csv y tablas copiadas desde una página.
   Todo lo demás (correo, carrera, notas…) se ignora.

   Filtros para que una planilla desordenada no meta basura:
   · celdas sin caracteres invisibles ni espacios duros;
   · una columna «Estado» o «Situación» deja fuera a retirados, bajas y eliminados;
   · a los nombres se les quitan notas como «(R)», «[oyente]» o «*»; no entran
     filas cuyo «nombre» tiene números, dos puntos, @ o una sola palabra
     (firmas, «Profesor: …», «Observaciones», errores como #REF!);
   · un RUT escrito en la columna del rol, o un rol en notación científica
     («2,02467E+08», que ya perdió dígitos), no se guarda como rol;
   · avisos si el archivo dice un curso y la planilla otro, si un mismo rol
     viene con dos nombres o si hay alumnos en filas ocultas.
   ===================================================================== */
(function () {
  'use strict';
  const S = (typeof window !== 'undefined' ? (window.Salas = window.Salas || {}) : (globalThis.Salas = globalThis.Salas || {}));

  const sinTilde = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  // Celda limpia: sin caracteres invisibles (de copiar desde la web) ni espacios duros.
  const limpia = v => String(v == null ? '' : v).replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '').replace(/[\s\u00A0]+/g, ' ').trim();
  const limpiarFilas = filas => { const out = (filas || []).map(f => (f || []).map(limpia)); out.ocultas = (filas && filas.ocultas) || []; return out; };
  // Nombre sin notas: «Pérez Soto, Juan (R)», «Ana Rojas [oyente]», «Pedro Muñoz*».
  const sinNotas = s => String(s || '').replace(/[’‘`´]/g, "'").replace(/\s*[([{][^)\]}]*[)\]}]\s*/g, ' ').replace(/[*+†‡•·¹²³]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s,.-]+|[\s,-]+$/g, '').trim();
  const nombreValido = s => /^[\p{L}\p{M}][\p{L}\p{M}' .,-]*$/u.test(s) && /\p{L}{2}/u.test(s);
  // Estado de inscripción que significa «ya no está en el curso».
  const RETIRADO = /(retir|baja|elimin|anulad|desinscri|renunci|abandon|suspendid|congelad|no inscrit|inactiv|desert)/i;
  const norm = s => sinTilde(s).toLowerCase().replace(/\s+/g, ' ').trim();

  // ---------- curso ----------
  const RE_CURSO = /(?:^|[^A-Za-z])([A-Za-z]{3,4})[\s_.-]?(\d{2,5})(?!\d)/g;
  const NO_CURSO = new Set(['ROL', 'RUT', 'RUN', 'SEM', 'PAR', 'SEC', 'ANO', 'HOJ', 'HOJA', 'PAG', 'PLAN', 'SALA', 'AULA', 'FONO', 'TEL', 'CEL', 'NRO',
    'NUM', 'HORA', 'FILA', 'COD', 'CODI', 'LIST', 'CURS', 'TOTA', 'GRUP', 'PARA', 'SECC', 'ANIO', 'YEAR', 'CERT', 'NOTA', 'PROM', 'PAES', 'PSU']);
  // Devuelve el código y lo que viene justo después (sirve para «MAT021-200»).
  // Si el texto dice «Asignatura:», «Sigla:» o «Curso:», manda lo que viene ahí;
  // entre varios códigos, gana el de Matemática (MAT…). El guion final de las
  // siglas nuevas («MATE25-») no es parte del código.
  function cursoYResto(texto) {
    const t = sinTilde(texto);
    const etiqueta = /(?:asignatura|sigla|curso|ramo|codigo)\s*:\s*/i.exec(t);
    const buscar = desde => {
      const sub = t.slice(desde), out = [];
      RE_CURSO.lastIndex = 0;
      let m;
      while ((m = RE_CURSO.exec(sub))) {
        const letras = m[1].toUpperCase();
        if (NO_CURSO.has(letras)) continue;
        if (/^(19|20)\d\d$/.test(m[2]) && m[2].length === 4) continue;   // un año, no un curso
        if (m[2].length === 2 && !/^MAT/.test(letras)) continue;           // dos dígitos solo en siglas de Matemática
        out.push({ curso: letras + m[2], resto: sub.slice(m.index + m[0].length), mat: /^MAT/.test(letras) });
      }
      return out;
    };
    let c = etiqueta ? buscar(etiqueta.index + etiqueta[0].length).slice(0, 1) : [];
    if (!c.length) c = buscar(0);
    return c.find(x => x.mat) || c[0] || null;
  }
  const cursoDe = texto => { const r = cursoYResto(texto); return r ? r.curso : null; };

  // ---------- rol, RUT y paralelo ----------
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

  // Rol sin dígito verificador. dvCol: el valor de una columna «DV», si la hay.
  // → { rol, dv } (dv: el dígito que venía, o '' si no venía).
  function rolDe(v, dvCol) {
    const t = String(v || '').trim().toUpperCase().replace(/[.\s]/g, '');
    if (!t) return { rol: '', dv: '' };
    let m = /^(\d{5,11})-([\dK])$/.exec(t);
    if (m) return { rol: m[1], dv: m[2] };
    const d = soloDigitos(t);
    if (dvCol != null && String(dvCol).trim() !== '') return { rol: d.replace(/K$/, ''), dv: String(dvCol).trim().toUpperCase() };
    if (/^(19|20)\d{8}$/.test(d) || /^(19|20)\d{7}K$/.test(d)) return { rol: d.slice(0, -1), dv: d.slice(-1) };   // 10 caracteres: trae el dígito pegado
    if (/^\d{9}K$/.test(d)) return { rol: d.slice(0, -1), dv: 'K' };
    return { rol: d, dv: '' };
  }
  // Dígito verificador (módulo 11, el mismo del RUT).
  function digitoVerificador(n) {
    let suma = 0, mult = 2;
    for (const c of String(n).split('').reverse()) { suma += +c * mult; mult = mult === 7 ? 2 : mult + 1; }
    const r = 11 - (suma % 11);
    return r === 11 ? '0' : r === 10 ? 'K' : String(r);
  }

  // Paralelo de una celda. estricto: solo números de tres cifras (en Vitacura, 100, 101, 102…).
  function paraleloDe(v, estricto) {
    const t = sinTilde(String(v || '')).trim();
    if (!t) return '';
    let m = /^(?:p(?:ar(?:alelo)?)?\.?\s*|sec(?:c(?:ion)?)?\.?\s*|grupo\s*)?(\d{1,3})(?:[.,]0+)?$/i.exec(t);
    if (!m) m = /(?:^|[^a-z0-9])(?:p|par|paralelo|sec|seccion)\.?\s*[-:]?\s*(\d{1,3})$/i.exec(t);
    if (!m) m = /^(\d{3})(?=\s*[-(/,]|\s+[a-z])/i.exec(t) || /(?:^|[^a-z0-9])(?:paralelo|par|p|seccion|sec)\.?\s*[-:]?\s*(\d{3})(?!\d)/i.exec(t);
    if (!m) return '';
    const p = String(+m[1]);
    return estricto && !/^\d{3}$/.test(p) ? '' : p;   // sin título, solo números de tres cifras (100, 101…): nunca un dígito suelto
  }
  // Paralelo en un título o en el nombre de una hoja o archivo: «Paralelo: 100 (Modalidad PAE)», «P101», «_102».
  function paraleloDeTitulo(t) {
    const s = sinTilde(String(t || ''));
    const m = /paralelo\s*:?\s*(\d{1,3})(?!\d)/i.exec(s) || /(?:^|[^a-z0-9])(?:p|par|sec|seccion)\.?\s*-?\s*(\d{3})(?!\d)/i.exec(s) || /^\s*(\d{3})\s*$/.exec(s) || /^\s*(1\d\d)(?!\d)/.exec(s);
    return m ? String(+m[1]) : '';
  }

  // ---------- nombres ----------
  const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'san', 'van', 'von', 'da', 'di', 'dos', 'do', 'mc', 'le']);
  // Nombres de pila frecuentes: deciden si «Juan Pablo Rojas» tiene dos nombres
  // o dos apellidos, y si la lista viene «Apellidos Nombres» o al revés.
  const NOMBRES = new Set(('abigail adolfo adrian adriana agustin agustina aida alan alberto alejandra alejandro alexander alexandra alexis alfonso alfredo alicia ' +
    'alonso alvaro amalia amanda amaro ambar ana anahi anais andrea andres angel angela angelica angelo anibal antonella antonia antonio araceli aracely ariel ' +
    'arturo axel barbara bastian beatriz belen benjamin benjamín bernardo bernardita blanca boris brandon brayan bruno bryan camila camilo carla carlos carmen ' +
    'carolina catalina cecilia cesar christian christopher clara claudia claudio constanza cristian cristina cristobal cristopher damian daniel daniela dante ' +
    'dario david denisse diana diego dominga domingo eduardo elena elias elisa emilia emiliano emilio emma enrique erick ernesto esteban eva evelyn fabian fabiola ' +
    'facundo federico felipe felix fernanda fernando florencia francisca francisco franco gabriel gabriela gaspar gerardo german gianluca gilberto giovanni ' +
    'gloria gonzalo guillermo gustavo hans hector hernan hugo ian ignacia ignacio ines ingrid irene isaac isabel isabella isidora ismael ivan ivon jaime javier ' +
    'javiera jean jeremy jesus joaquin joaquina jonathan jordan jorge jose josefa josefina josue juan juana julian julieta julio karen karina katherine kevin ' +
    'laura leandro leonardo leon leonel lorena lorenzo lucas lucia luciano luis luisa macarena magdalena maite manuel manuela marcela marcelo marco marcos ' +
    'margarita maria mariana mariano marisol mario marta martin martina mateo matias matilde mauricio maximiliano maximo melany mia miguel milagros millaray ' +
    'monica monserrat montserrat nadia natalia nelson nicolas nicole noelia octavio olivia omar orlando oscar pablo pamela patricia patricio paula paulina paz ' +
    'pedro pia rafael ramon raul rebeca renata renato ricardo roberto rocio rodolfo rodrigo romina rosa ruben samuel sandra santiago sara scarlett sebastian ' +
    'sergio silvia simon sofia solange sonia stephanie tamara teresa tomas trinidad ulises valentin valentina valeria vanessa vania vicente victor victoria ' +
    'violeta walter william ximena yasna yerko yolanda zoe').split(' ').map(sinTilde));
  const esNombre = w => NOMBRES.has(norm(w));

  // Mayúscula inicial solo en las palabras que vienen todas en MAYÚSCULAS o en
  // minúsculas: «McDonald» o «DiCaprio» se respetan.
  function nombrePropio(s, enMedio) {
    let i = 0;
    return String(s || '').replace(/\s+/g, ' ').trim().split(/(\s+|-)/).map(p => {
      if (/^(\s+|-)$/.test(p) || !p) return p;
      const primera = i++ === 0 && !enMedio;
      const bajo = p.toLowerCase();
      if (!primera && PARTICULAS.has(bajo)) return bajo;
      if (p !== p.toUpperCase() && p !== bajo) return p;
      return bajo.replace(/(^|')(\p{L})/gu, (m, a, l) => a + l.toUpperCase());
    }).join('');
  }

  // Agrupa partículas con la palabra siguiente: «de la Fuente» es un solo apellido.
  function palabras(s) {
    const t = String(s).trim().split(/\s+/).filter(Boolean), out = [];
    let pend = [];
    t.forEach(w => { if (PARTICULAS.has(w.toLowerCase()) && w.toLowerCase() !== 'y') pend.push(w); else { out.push(pend.concat(w).join(' ')); pend = []; } });
    if (pend.length) { if (out.length) out[out.length - 1] += ' ' + pend.join(' '); else out.push(pend.join(' ')); }
    return out;
  }

  // «Nombres Apellido1 Apellido2» (o, con apellidosPrimero, «Apellido1 Apellido2 Nombres») → { nombres, apellidos[] }
  function separarNombre(completo, apellidosPrimero) {
    const s = String(completo).replace(/\s+/g, ' ').trim();
    if (s.includes(',')) {   // «Apellidos, Nombres»
      const i = s.indexOf(',');
      return { nombres: s.slice(i + 1).trim(), apellidos: palabras(s.slice(0, i)) };
    }
    const p = palabras(s);
    if (p.length <= 1) return { nombres: s, apellidos: [] };
    if (apellidosPrimero) {
      if (p.length === 2) return { nombres: p[1], apellidos: [p[0]] };
      if (p.length === 3 && esNombre(p[1]) && !esNombre(p[0])) return { nombres: p[1] + ' ' + p[2], apellidos: [p[0]] };
      return { nombres: p.slice(2).join(' '), apellidos: [p[0], p[1]] };
    }
    if (p.length === 2) return { nombres: p[0], apellidos: [p[1]] };
    if (p.length === 3) {
      const segundoEsNombre = esNombre(p[1]) && !esNombre(p[2]);
      return segundoEsNombre ? { nombres: p[0] + ' ' + p[1], apellidos: [p[2]] } : { nombres: p[0], apellidos: [p[1], p[2]] };
    }
    return { nombres: p.slice(0, -2).join(' '), apellidos: p.slice(-2) };
  }

  // ¿La columna viene «PÉREZ SOTO JUAN» en vez de «Juan Pérez Soto»?
  function apellidosPrimero(valores) {
    let adelante = 0, atras = 0;
    valores.forEach(v => {
      if (!v || v.includes(',')) return;
      const p = palabras(v);
      if (p.length < 2) return;
      const ini = esNombre(p[0]), fin = esNombre(p[p.length - 1]);
      if (ini && !fin) adelante++;
      else if (fin && !ini) atras++;
    });
    return atras >= 2 && atras > adelante * 1.5;
  }

  // Clave de comparación: las palabras del nombre, sin tildes y en orden alfabético.
  const claveNombre = s => sinTilde(s).toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');

  // ---------- columnas ----------
  const TITULOS = [
    ['completo', /^(nombre\s*(y|e|\/|completo|del? (alumno|estudiante))|nombres?\s+y\s+apellidos?|apellidos?\s+y\s+nombres?|apellidos?,?\s+nombres?|alumnos?|estudiantes?|nombre alumno|nombre estudiante)/],
    ['paterno', /(paterno|primer apellido|apellido\s*1|apellido1|ap\.?\s*pat)/],
    ['materno', /(materno|segundo apellido|apellido\s*2|apellido2|ap\.?\s*mat)/],
    ['apellidos', /^apellidos?$/],
    ['nombres', /^(nombres?|primer nombre|nombre\(s\)|nombres? de pila)$/],
    ['rol', /(^|\s)(rol( usm)?|n\.?\s*(°|º|o)?\s*rol|rol estudiante|rol alumno)(\s|$)/],
    ['rut', /(^|\s)(rut|run|r\.u\.t\.?|r\.u\.n\.?)(\s|$)/],
    ['dv', /^(dv|d\.\s*v\.?|d\.?v\.?|digito( verificador)?|dig\.?\s*verif\w*\.?|verificador)$/],
    ['estado', /^(estado|situacion|condicion)( (de )?(la )?(inscripcion|alumno|estudiante|academica|matricula|del alumno|del estudiante))?$/],
    ['paralelo', /(paralelo|seccion|^par\.?$|^sec\.?$|^grupo$)/],
    ['curso', /^(sigla|asignatura|curso|ramo|cod(igo)?\.?\s*(de\s*)?(la\s*)?(asignatura|curso|ramo)|sigla\s*(de\s*)?(la\s*)?asignatura)$/],
    ['otro', /(^n\.?\s*(°|º|o)?$|^#$|^nro|^numero$|correo|mail|carrera|plan|sede|campus|telefono|celular|estado|nota|ingreso|semestre|nombre (del )?(curso|ramo|asignatura)|profesor|horario|sala|jornada|genero|sexo|fecha|edad)/]
  ];
  function tituloDe(celda) {
    const t = norm(celda).replace(/[:]/g, '').trim();
    if (!t || t.length > 40) return null;
    for (const [k, re] of TITULOS) if (re.test(t)) return k;
    if (t === 'nombre') return 'completo';
    return null;
  }

  // ¿Es una fila de títulos repetida (por ejemplo, al cambiar de página)? Se exige que al
  // menos dos celdas sean títulos: un alumno que se apellida Salas, Carrera o Plana, o que se
  // llama Rut, no es un título.
  const esFilaTitulos = f => (f || []).filter(c => c && tituloDe(c)).length >= 2;

  function buscarTitulos(filas) {
    for (let i = 0; i < Math.min(filas.length, 120); i++) {   // hay planillas con una portada larga antes de la tabla
      const mapa = {};
      let reconocidos = 0;
      const titulados = new Set();
      (filas[i] || []).forEach((c, j) => { const k = tituloDe(c); if (k) { reconocidos++; titulados.add(j); } if (k && k !== 'otro' && mapa[k] == null) mapa[k] = j; });
      const tieneNombre = mapa.completo != null || mapa.nombres != null || mapa.paterno != null || mapa.apellidos != null;
      if (tieneNombre && reconocidos >= 2) {
        if (mapa.nombres != null && mapa.paterno == null && mapa.apellidos == null && mapa.completo == null) { mapa.completo = mapa.nombres; delete mapa.nombres; }
        return { fila: i, mapa, titulados };
      }
    }
    return null;
  }

  const pareceNombre = v => /^[\p{L}][\p{L}' .,-]*$/u.test(v) && /\p{L}{2}/u.test(v);
  // Sin títulos (o para completar los que faltan): deduce las columnas por su contenido.
  function deducirColumnas(filas, usadas) {
    usadas = usadas || new Set();
    const datos = filas.filter(f => f && f.some(Boolean));
    const ancho = Math.max(0, ...datos.map(f => f.length));
    const mapa = {}, textos = [];
    for (let j = 0; j < ancho; j++) {
      if (usadas.has(j)) continue;
      const vals = datos.map(f => f[j] || '').filter(Boolean);
      if (vals.length < Math.max(1, datos.length * 0.5)) continue;
      const frac = fn => vals.filter(fn).length / vals.length;
      const nums = vals.map(v => +v);
      const correlativo = vals.length >= 2 && vals.every(v => /^\d+$/.test(v)) && nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
      if (correlativo) continue;
      // Nueve dígitos que empiezan con un año: un rol sin su verificador… o un RUT con el
      // verificador pegado. Si el último dígito calza como verificador de los otros ocho, es RUT.
      if (frac(v => /^(19|20)\d{7}$/.test(v)) > 0.8) {
        const rut = frac(v => digitoVerificador(v.slice(0, -1)) === v.slice(-1)) > 0.8;
        if (rut) { if (mapa.rut == null) mapa.rut = j; } else if (mapa.rol == null) mapa.rol = j;
        continue;
      }
      if (frac(v => tipoId(v) === 'rol') > 0.8) { if (mapa.rol == null) mapa.rol = j; continue; }
      if (frac(v => tipoId(v) === 'rut') > 0.8) { if (mapa.rut == null) mapa.rut = j; continue; }
      if (frac(v => cursoDe(v)) > 0.8) { if (mapa.curso == null) mapa.curso = j; continue; }
      // Un dígito suelto justo a la derecha del rol es su verificador, no un paralelo.
      if (mapa.rol === j - 1 && frac(v => /^[\dkK]$/.test(v)) > 0.9) { if (mapa.dv == null) mapa.dv = j; continue; }
      if (frac(v => paraleloDe(v, true)) > 0.9 && new Set(vals).size <= Math.max(12, vals.length / 3)) { if (mapa.paralelo == null) mapa.paralelo = j; continue; }
      if (frac(pareceNombre) > 0.8) {
        // Una carrera o un estado se repite mucho; los nombres casi no.
        if (vals.length >= 8 && new Set(vals.map(norm)).size < vals.length * 0.4) continue;
        textos.push({ j, pila: frac(v => esNombre(palabras(v)[0] || '')), palabras: vals.reduce((s, v) => s + palabras(v).length, 0) / vals.length });
      }
    }
    if (textos.length === 1) mapa.completo = textos[0].j;
    else if (textos.length >= 2) {
      // Si una columna trae nombre y apellidos completos, esa es la del nombre.
      const larga = textos.find(t => t.palabras >= 2.5);
      if (larga) mapa.completo = larga.j;
      else {
        const pila = textos.slice().sort((a, b) => b.pila - a.pila)[0];
        const resto = textos.filter(t => t !== pila);
        mapa.nombres = pila.j;
        if (resto.length === 1) mapa.apellidos = resto[0].j;
        else { mapa.paterno = resto[0].j; mapa.materno = resto[1].j; }
      }
    }
    return mapa;
  }

  // ---------- una hoja ----------
  // ctx: { archivo, hoja } → alumnos con su curso (de la fila) o sin él.
  function leerHoja(filas, ctx) {
    filas = limpiarFilas(filas);
    const ocultas = new Set(filas.ocultas);
    const avisos = [], ignoradas = [];
    const t = buscarTitulos(filas);
    let mapa, desde;
    if (t) {
      mapa = t.mapa; desde = t.fila + 1;
      // Columnas sin título claro: revisa su contenido (rol, RUT, curso o paralelo).
      const extra = deducirColumnas(filas.slice(desde), t.titulados);
      ['rol', 'rut', 'curso', 'paralelo', 'dv'].forEach(k => { if (mapa[k] == null && extra[k] != null) mapa[k] = extra[k]; });
      // «DV» sin título, a la derecha del rol.
      if (mapa.rol != null && mapa.dv == null && !t.titulados.has(mapa.rol + 1)) {
        const vals = filas.slice(desde).map(f => String((f || [])[mapa.rol + 1] || '').trim()).filter(Boolean);
        if (vals.length && vals.every(v => /^[\dkK]$/.test(v))) mapa.dv = mapa.rol + 1;
      }
    } else { mapa = deducirColumnas(filas); desde = 0; }
    // Una columna titulada «Rol» que en realidad trae RUT sin guion (el último dígito calza
    // como verificador de los demás en casi todas las filas, cosa que con roles pasa 1 de cada 11 veces).
    let rutComoRol = false;
    if (mapa.rol != null && mapa.dv == null) {
      const vals = filas.slice(desde).map(f => String((f || [])[mapa.rol] || '')).filter(v => /^\d{8,9}$/.test(v));
      if (vals.length >= 3 && vals.filter(v => digitoVerificador(v.slice(0, -1)) === v.slice(-1)).length > vals.length * 0.8) {
        if (mapa.rut == null) mapa.rut = mapa.rol;
        delete mapa.rol; rutComoRol = true;
      }
    }

    // Curso y paralelo de la hoja: títulos sobre la tabla, nombre de la hoja.
    const cabecera = filas.slice(0, t ? t.fila : 0).map(f => (f || []).join(' ')).join(' ');
    let cursoHoja = cursoDe(cabecera), origen = cursoHoja ? 'título' : null;
    if (!cursoHoja && ctx.hoja) { cursoHoja = cursoDe(ctx.hoja); if (cursoHoja) origen = 'hoja'; }
    let paraleloFijo = paraleloDeTitulo(cabecera) || paraleloDeTitulo(ctx.hoja);
    if (!paraleloFijo) { const r = cursoYResto(ctx.archivo || ''); paraleloFijo = r ? paraleloDeTitulo(r.resto.replace(/^[\s_-]+/, '')) : paraleloDeTitulo(ctx.archivo); }

    // Nombre completo: ¿vienen primero los apellidos?
    const colNombre = mapa.completo != null ? filas.slice(desde).map(f => sinNotas((f || [])[mapa.completo])) : [];
    const alRevés = mapa.completo != null && apellidosPrimero(colNombre);

    const alumnos = [];
    let ajustados = 0, ruts = 0, sinPar = 0, dvMal = 0, sinRol = 0, parRaro = 0, retirados = 0, notas = 0, cientifica = 0, rolRaro = 0, enOcultas = 0;
    const NOMBRE_COLS = ['completo', 'nombres', 'apellidos', 'paterno', 'materno'];
    for (let i = desde; i < filas.length; i++) {
      const f = filas[i] || [];
      const crudoDe = k => (mapa[k] != null ? String(f[mapa[k]] || '').trim() : '');
      const c = k => (NOMBRE_COLS.includes(k) ? sinNotas(crudoDe(k)) : crudoDe(k));
      if (!f.some(Boolean)) continue;
      const ign = motivo => ignoradas.push({ fila: i + 1, hoja: ctx.hoja, motivo });
      let nombres = '', apellidos = [];
      if (mapa.completo != null) ({ nombres, apellidos } = separarNombre(c('completo'), alRevés));
      else {
        nombres = c('nombres');
        apellidos = mapa.apellidos != null ? palabras(c('apellidos')) : [c('paterno'), c('materno')].filter(Boolean);
      }
      const crudo = [nombres].concat(apellidos).join(' ').trim();
      const celdasCrudas = (mapa.completo != null ? crudoDe('completo') : [crudoDe('nombres'), crudoDe('apellidos'), crudoDe('paterno')].join(' ')).trim();
      const celdas = (mapa.completo != null ? c('completo') : [c('nombres'), c('apellidos'), c('paterno')].join(' ')).trim();
      if (!crudo) { if (f.filter(Boolean).length > 1) ign(celdasCrudas ? 'el nombre no parece un nombre' : 'sin nombre'); continue; }
      if (esFilaTitulos(f) || /^(total|subtotal|cantidad|inscritos|resumen|n[°º]? de alumnos)\b/i.test(norm(celdas))) { ign('fila de títulos o totales'); continue; }
      if (!nombreValido(crudo) || /[@\d:_#=]/.test(celdasCrudas.replace(/\s*[([{][^)\]}]*[)\]}]/g, ''))) { ign('el nombre no parece un nombre'); continue; }
      if (crudo.split(/\s+/).length < 2) { ign('el nombre tiene una sola palabra'); continue; }
      if (mapa.estado != null && RETIRADO.test(c('estado'))) { ign('retirado (' + c('estado') + ')'); retirados++; continue; }
      if (NOMBRE_COLS.some(k => mapa[k] != null && /\p{L}/u.test(crudoDe(k)) && c(k) !== crudoDe(k).replace(/\s+/g, ' '))) notas++;
      if (ocultas.has(i)) enOcultas++;
      const n2 = nombrePropio(nombres), a2 = apellidos.map(a => nombrePropio(a, true));
      if (n2 !== nombres || a2.join() !== apellidos.join()) ajustados++;
      nombres = n2; apellidos = a2;

      // Curso de la fila («MAT021» o «MAT021-200», que trae también el paralelo).
      let curso = null, parCurso = '';
      if (mapa.curso != null) {
        const r = cursoYResto(c('curso'));
        if (r) { curso = r.curso; parCurso = paraleloDe(r.resto.replace(/^[\s_.-]+/, '')) || paraleloDeTitulo(r.resto); }
      }
      let paralelo = paraleloDe(c('paralelo')) || parCurso || paraleloFijo;
      if (paralelo && !/^1\d\d$/.test(paralelo)) parRaro++;
      if (!paralelo) sinPar++;

      let rol = '';
      const vr = c('rol');
      if (vr) {
        const d = soloDigitos(vr);
        if (/^\d[.,]\d+e\+?\d+$/i.test(vr)) cientifica++;   // «2,02467E+08»: ya perdió dígitos
        else if (tipoId(vr) === 'rut' && mapa.dv == null && !/^(19|20)/.test(d)) ruts++;
        else if (mapa.dv == null && !/-/.test(vr) && !/^(19|20)\d{7}/.test(d) && /^\d{7,8}[\dK]$/.test(d) && digitoVerificador(d.slice(0, -1)) === d.slice(-1)) ruts++;   // RUT sin puntos ni guion
        else {
          const r = rolDe(vr, mapa.dv != null ? c('dv') : null);
          if (r.rol.length >= 7) {
            rol = r.rol;
            if (r.dv && digitoVerificador(r.rol) !== r.dv) dvMal++;
            if (!/^(19|20)\d{7}$/.test(rol)) rolRaro++;
          }
        }
      }
      if (mapa.rol != null && !rol) sinRol++;
      if (c('rut')) ruts++;
      const nombre = [nombres].concat(apellidos).join(' ').replace(/\s+/g, ' ').trim();
      alumnos.push({ nombre, apellidos, rol: rol || null, paralelo, curso, fila: i + 1, hoja: ctx.hoja });
    }

    if (ajustados) avisos.push(ajustados === 1 ? 'Un nombre venía en MAYÚSCULAS o minúsculas: se escribió con mayúscula inicial.' : `${ajustados} nombres venían en MAYÚSCULAS o minúsculas: se escribieron con mayúscula inicial.`);
    if (alRevés) avisos.push('Los nombres venían con los apellidos primero: se ordenaron como «Nombres Apellidos».');
    if (retirados) avisos.push(`${retirados === 1 ? 'Un alumno figura' : retirados + ' alumnos figuran'} como retirado o dado de baja en la columna Estado: no se carga${retirados === 1 ? '' : 'n'}.`);
    if (rutComoRol) avisos.push('La columna «Rol» trae RUT (el último dígito es su verificador): no se guarda como rol.');
    else if (mapa.rut != null || ruts) avisos.push('La lista trae RUT: se reconoció y no se guarda.');
    if (cientifica) avisos.push(`${cientifica === 1 ? 'Un rol viene' : cientifica + ' roles vienen'} en notación científica (como 2,02467E+08), que ya perdió dígitos: no se guarda${cientifica === 1 ? '' : 'n'}. Abre la planilla original o da a la columna formato de número sin decimales.`);
    if (rolRaro) avisos.push(`${rolRaro === 1 ? 'Un rol no tiene' : rolRaro + ' roles no tienen'} la forma de un rol USM (9 dígitos que empiezan con el año de ingreso): revísalo.`);
    if (notas) avisos.push(`Se quitaron notas o marcas de ${notas === 1 ? 'un nombre' : notas + ' nombres'} («(R)», «*», «[…]»).`);
    if (enOcultas) avisos.push(`${enOcultas === 1 ? 'Un alumno está' : enOcultas + ' alumnos están'} en filas ocultas del Excel y se carg${enOcultas === 1 ? 'ó' : 'aron'} igual. Si l${enOcultas === 1 ? 'o' : 'os'} ocultaste para sacarl${enOcultas === 1 ? 'o' : 'os'} de la lista, bórral${enOcultas === 1 ? 'o' : 'os'} del archivo.`);
    if (paraleloFijo && mapa.paralelo == null && !alumnos.some(a => a.paralelo !== paraleloFijo)) avisos.push(`Sin columna de paralelo: se tomó el ${paraleloFijo} del título, de la hoja o del nombre del archivo.`);
    if (mapa.dv != null) avisos.push('El dígito verificador venía en otra columna: se usó para revisar cada rol y no se guarda.');
    if (dvMal) avisos.push(`Revisa ${dvMal === 1 ? 'un rol' : dvMal + ' roles'}: no ${dvMal === 1 ? 'coincide' : 'coinciden'} con su dígito verificador. Puede ser un error de la planilla.`);
    if (sinRol) avisos.push(`${sinRol === 1 ? 'Un alumno no trae' : sinRol + ' alumnos no traen'} rol.`);
    if (parRaro) avisos.push(`${parRaro === 1 ? 'Un alumno tiene' : parRaro + ' alumnos tienen'} un paralelo que no es de Vitacura (100, 101, 102…): revísalo.`);
    // Si la planilla numera a los alumnos (N°), el último número debe ser la cantidad leída.
    if (t) {
      const jn = (filas[t.fila] || []).findIndex(x => /^(n\.?\s*(°|º|o)?|#|nro\.?|numero)$/.test(norm(x)));
      if (jn >= 0) {
        const nums = filas.slice(desde).map(f => String((f || [])[jn] || '').trim()).filter(v => /^\d+$/.test(v)).map(Number);
        const max = nums.length ? Math.max(...nums) : 0;
        if (max && max !== alumnos.length + retirados) avisos.push(`La planilla numera ${max} alumnos y se leyeron ${alumnos.length + retirados}${retirados ? ' (contando los retirados)' : ''}: revisa las filas que no se tomaron.`);
      }
    }
    const nombresCol = { completo: 'nombre completo', nombres: 'nombres', paterno: 'apellido paterno', materno: 'apellido materno', apellidos: 'apellidos', rol: 'rol', dv: 'dígito verificador (no se guarda)', rut: 'RUT (se descarta)', paralelo: 'paralelo', curso: 'curso', estado: 'estado' };
    const columnas = Object.keys(nombresCol).filter(k => mapa[k] != null).map(k => nombresCol[k] + ' (col. ' + String.fromCharCode(65 + mapa[k]) + ')').join(' · ');
    return { alumnos, avisos, ignoradas, columnas, cursoHoja, origen, tieneRol: mapa.rol != null, sinPar };
  }

  // Ordena y numera una lista de un curso: quita repetidos y arma la clave de cada alumno.
  function cerrarLista(lista) {
    const vistos = new Map(), alumnos = [];
    lista.alumnos.forEach(a => {
      let clave = a.rol ? 'r:' + rolDe(a.rol).rol : 'n:' + norm(a.nombre);
      if (vistos.has(clave)) {
        const prev = vistos.get(clave);
        if (a.rol && claveNombre(prev.nombre) !== claveNombre(a.nombre)) lista.avisos.push(`El rol ${rolDe(a.rol).rol} viene con dos nombres distintos (${prev.nombre} y ${a.nombre}): se dejó el primero. Revisa la planilla.`);
        if (a.rol || prev.paralelo === a.paralelo || !a.paralelo) {
          lista.ignoradas.push({ fila: a.fila, hoja: a.hoja, motivo: `repetido (${prev.hoja && prev.hoja !== a.hoja ? 'hoja ' + prev.hoja + ', ' : ''}fila ${prev.fila})` });
          return;
        }
        let k = 2; while (vistos.has(clave + '#' + k)) k++;
        clave = clave + '#' + k;
      }
      vistos.set(clave, a);
      alumnos.push({ nombre: a.nombre, apellidos: a.apellidos, rol: a.rol, paralelo: a.paralelo, clave });
    });
    lista.alumnos = alumnos;
    lista.paralelos = {};
    alumnos.forEach(a => { if (a.paralelo) lista.paralelos[a.paralelo] = (lista.paralelos[a.paralelo] || 0) + 1; });
    lista.sinParalelo = alumnos.filter(a => !a.paralelo).length;
    lista.avisos = [...new Set(lista.avisos)];
    if (!lista.tieneRol) lista.avisos.push('La lista no trae rol USM: al actualizarla, los alumnos se reconocen por su nombre.');
    delete lista.tieneRol;
    return lista;
  }

  function interpretarLibro(hojas, nombreArchivo) {
    if (!hojas || !hojas.length) throw new Error('El archivo no tiene hojas.');
    const archivo = String(nombreArchivo || '').replace(/\.[a-z0-9]+$/i, '');
    const cursoArchivo = cursoDe(archivo);
    const por = new Map();
    const lista = curso => {
      if (!por.has(curso)) por.set(curso, { curso, origenCurso: null, hojas: [], alumnos: [], avisos: [], ignoradas: [], columnas: [], tieneRol: true });
      return por.get(curso);
    };
    let leidas = 0;
    hojas.forEach(h => {
      let r;
      try { r = leerHoja(h.filas || [], { archivo, hoja: hojas.length > 1 ? h.nombre : '' }); } catch (e) { return; }
      if (!r.alumnos.length) return;
      leidas++;
      if (r.cursoHoja && cursoArchivo && r.cursoHoja !== cursoArchivo && !r.alumnos.some(a => a.curso))
        r.avisos.unshift(`El nombre del archivo dice ${cursoArchivo}, pero la planilla dice ${r.cursoHoja}: se usó ${r.cursoHoja}.`);
      const cursoH = r.cursoHoja || cursoArchivo || '';
      const origenH = r.cursoHoja ? r.origen : cursoArchivo ? 'archivo' : null;
      r.alumnos.forEach(a => {
        const l = lista(a.curso || cursoH);
        if (!l.origenCurso) l.origenCurso = a.curso ? 'columna' : origenH;
        if (hojas.length > 1 && !l.hojas.includes(h.nombre)) l.hojas.push(h.nombre);
        if (!l._hojasVistas) l._hojasVistas = new Set();
        if (!l._hojasVistas.has(h.nombre)) {
          l._hojasVistas.add(h.nombre);
          l.avisos.push(...r.avisos);
          if (r.columnas && !l.columnas.includes(r.columnas)) l.columnas.push(r.columnas);
          l.tieneRol = l.tieneRol && r.tieneRol;
        }
        l.alumnos.push(a);
      });
      r.ignoradas.forEach(x => { const c = r.alumnos[0].curso || cursoH; lista(c).ignoradas.push(x); });
    });
    const listas = [...por.values()].filter(l => l.alumnos.length).map(l => {
      delete l._hojasVistas;
      l.columnas = l.columnas.join(' | ');
      if (l.hojas.length) l.avisos.unshift(l.hojas.length === 1 ? `Hoja «${l.hojas[0]}».` : `Se juntaron ${l.hojas.length} hojas: ${l.hojas.map(x => '«' + x + '»').join(', ')}.`);
      return cerrarLista(l);
    }).sort((a, b) => (a.curso || 'ZZZ').localeCompare(b.curso || 'ZZZ'));
    if (!listas.length) throw new Error(leidas ? 'No se encontraron alumnos.' : 'No se encontraron alumnos. Revisa que la planilla tenga una columna con los nombres.');
    return listas;
  }

  // ---------- texto pegado ----------
  function desdeTexto(texto) {
    const lineas = String(texto || '').replace(/^﻿/, '').split(/\r?\n/);
    const con = c => lineas.filter(l => l.includes(c)).length;
    const n = lineas.filter(l => l.trim()).length || 1;
    let sep = null;
    if (con('\t') >= n * 0.5) sep = /\t/;
    else if (con(';') >= n * 0.5) sep = /;/;
    else if (lineas.filter(l => /\S\s{2,}\S/.test(l)).length >= n * 0.5) sep = /\s{2,}/;
    const filas = lineas.map(l => (sep ? l.split(sep) : [l]).map(c => c.replace(/\s+/g, ' ').trim()));
    return [{ nombre: 'Texto pegado', filas }];
  }

  // ---------- comparar con la lista que ya está cargada ----------
  /* existentes: [{ id, nombre, rol, paralelo, activo }] (todos los del curso, también los dados de baja)
     nuevos: alumnos interpretados. soloParalelos: si se da, los alumnos de otros
     paralelos que ya estaban se mantienen tal cual.
     → { envio: alumnos con id (los que ya estaban), nuevos, bajas, cambios, reingresos, iguales } */
  function comparar(existentes, nuevos, soloParalelos) {
    const libres = new Set(existentes.map(e => e.id));
    // Los roles se comparan por sus dígitos. Una lista cargada antes pudo guardar
    // «20246661-4» (el último dígito del rol tomado como verificador) y la nueva
    // trae «202466614»: es el mismo alumno.
    const dig = r => soloDigitos(r).replace(/K$/, '');
    const mismoRol = (a, b) => { const x = dig(a), y = dig(b); return x === y || (x.length > 6 && y.length > 6 && (x.slice(0, -1) === y || y.slice(0, -1) === x)); };
    const porRol = new Map(), porClave = new Map();
    existentes.forEach(e => {
      if (e.rol) { const d = dig(e.rol); if (!porRol.has(d)) porRol.set(d, e); if (!porRol.has(d.slice(0, -1))) porRol.set(d.slice(0, -1), e); }
      const k = claveNombre(e.nombre);
      if (!porClave.has(k)) porClave.set(k, []);
      porClave.get(k).push(e);
    });
    const mejor = (cands, n) => cands.filter(e => libres.has(e.id) && (!e.rol || !n.rol || mismoRol(e.rol, n.rol)))
      .sort((a, b) => (b.activo - a.activo) || ((b.paralelo === n.paralelo) - (a.paralelo === n.paralelo)))[0];
    const out = { envio: [], nuevos: [], bajas: [], cambios: [], reingresos: [], iguales: 0 };
    const pendientes = [];
    nuevos.forEach(n => {
      let e = n.rol && (porRol.get(dig(n.rol)) || porRol.get(dig(n.rol).slice(0, -1)));
      if (e && !mismoRol(e.rol, n.rol)) e = null;
      if (e && !libres.has(e.id)) e = null;
      if (!e) e = mejor(porClave.get(claveNombre(n.nombre)) || [], n);
      if (e) { libres.delete(e.id); out.envio.push({ n, e }); }
      else pendientes.push(n);
    });
    // Segunda vuelta: el mismo alumno escrito con un nombre de más o de menos
    // («Juan Pablo Pérez Soto» y «Juan Pérez Soto»), si hay uno solo que calce.
    pendientes.forEach(n => {
      const kn = claveNombre(n.nombre).split(' ');
      const cands = existentes.filter(e => libres.has(e.id) && (!e.rol || !n.rol || mismoRol(e.rol, n.rol))).filter(e => {
        const ke = claveNombre(e.nombre).split(' ');
        const [corto, largo] = ke.length <= kn.length ? [ke, kn] : [kn, ke];
        return corto.length >= 3 && corto.every(w => largo.includes(w));
      });
      if (cands.length === 1) { libres.delete(cands[0].id); out.envio.push({ n, e: cands[0] }); }
      else out.envio.push({ n, e: null });
    });
    out.envio = out.envio.map(({ n, e }) => {
      if (!e) { out.nuevos.push(n); return Object.assign({}, n); }
      if (!e.activo) out.reingresos.push(n);
      else if (e.paralelo !== n.paralelo) out.cambios.push({ nombre: n.nombre, de: e.paralelo, a: n.paralelo });
      else out.iguales++;
      return Object.assign({}, n, { id: e.id });
    });
    existentes.forEach(e => {
      if (!e.activo || !libres.has(e.id)) return;
      if (soloParalelos && !soloParalelos.includes(e.paralelo)) {
        out.envio.push({ id: e.id, nombre: e.nombre, apellidos: e.apellidos || [], rol: e.rol, paralelo: e.paralelo, clave: e.clave });
      } else out.bajas.push(e);
    });
    return out;
  }

  // ---------- profesores ----------
  const TRATAMIENTO = /^(dr|dra|prof|profa|profesora?|sr|sra|srta|mg|msc|mag|phd|ing|lic)\.?\s+/i;
  function persona(nombres, apellidos) {
    nombres = String(nombres || '').replace(TRATAMIENTO, '').replace(TRATAMIENTO, '');
    return { nombres: nombrePropio(nombres), apellidos: apellidos.filter(Boolean).map(a => nombrePropio(a, true)) };
  }
  function personasDeFilas(filas) {
    filas = limpiarFilas(filas);
    const t = buscarTitulos(filas);
    const mapa = t ? t.mapa : deducirColumnas(filas);
    const desde = t ? t.fila + 1 : 0;
    const col = mapa.completo != null ? filas.slice(desde).map(f => String((f || [])[mapa.completo] || '').replace(TRATAMIENTO, '').trim()) : [];
    const alRevés = mapa.completo != null && apellidosPrimero(col);
    const out = [], vistos = new Set();
    for (let i = desde; i < filas.length; i++) {
      const f = filas[i] || [];
      const c = k => (mapa[k] != null ? String(f[mapa[k]] || '').trim() : '');
      let nombres, apellidos;
      if (mapa.completo != null) ({ nombres, apellidos } = separarNombre(c('completo').replace(TRATAMIENTO, '').replace(TRATAMIENTO, ''), alRevés));
      else { nombres = c('nombres'); apellidos = mapa.apellidos != null ? palabras(c('apellidos')) : [c('paterno'), c('materno')]; }
      const txt = [nombres].concat(apellidos).join(' ').trim();
      if (!txt || !/\p{L}{2}/u.test(txt) || /@|\d/.test(txt) || esFilaTitulos(f) || txt.split(/\s+/).length < 2) continue;
      const p = persona(nombres, apellidos);
      const k = claveNombre(p.nombres + ' ' + p.apellidos.join(' '));
      if (vistos.has(k)) continue;
      vistos.add(k); out.push(p);
    }
    return out;
  }
  function personas(hojas) {
    let mejor = [];
    (hojas || []).forEach(h => { const r = personasDeFilas(h.filas || []); if (r.length > mejor.length) mejor = r; });
    return mejor;
  }
  const personasTexto = texto => personas(desdeTexto(texto));

  S.Importar = {
    cursoDe, tipoId, rolDe, digitoVerificador, separarNombre, paraleloDe, nombrePropio, claveNombre,
    interpretarLibro, desdeTexto, comparar, personas, personasTexto,
    interpretar(hojas, nombreArchivo) {
      const listas = interpretarLibro(hojas, nombreArchivo);
      return listas.slice().sort((a, b) => b.alumnos.length - a.alumnos.length)[0];
    }
  };
})();
