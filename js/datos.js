/* =====================================================================
   Capa de datos.
   Hoy: cursos y alumnos ficticios, y evaluaciones guardadas en este
   navegador (localStorage). En la fase 3 este mismo archivo pasa a leer
   y escribir en la base de datos en línea; las pantallas no cambian,
   porque todo ya funciona con promesas (async).
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Salas = window.Salas || {};
  const CLAVE = 'salas-usm-demo-evaluaciones';

  /* Rol USM sin el dígito verificador: «202173016-5», «202.173.016-5» y «2021730165»
     quedan como «202173016». El dígito no se guarda (no hace falta para distinguirlos). */
  S.rolBase = function (rol) {
    let t = String(rol == null ? '' : rol).trim().toUpperCase().replace(/[.\s]/g, '');
    if (!t) return '';
    const m = t.match(/^(\d{5,11})-?[\dK]$/);
    if (t.includes('-') && m) return m[1];
    if (/^\d{10}$/.test(t) || /^\d{9}K$/.test(t)) return t.slice(0, 9);
    return t.replace(/[^\dK]/g, '');
  };
  // Clave para recordar a un alumno entre cursos y semestres: su rol; si no tiene, su nombre.
  S.claveAlumno = a => { const r = S.rolBase(a.rol); return r ? 'r:' + r : 'n:' + S.normalizar(a.nombre).replace(/\s+/g, ' '); };

  // Problemáticos (modo de prueba: en este navegador). Se recuerdan entre cursos y semestres.
  const CLAVE_PROB = 'salas-usm-demo-problematicos';
  const leerProb = () => { try { return JSON.parse(localStorage.getItem(CLAVE_PROB) || '{}'); } catch (e) { return {}; } };

  const CURSOS_DEMO = [
    ['MAT021', { 100: 52, 101: 48, 102: 45, 103: 40 }],
    ['MAT022', { 200: 44, 201: 38 }],
    ['MAT023', { 300: 35, 301: 33 }],
    ['MAT024', { 400: 30 }],
    ['MAT061', { 100: 45, 101: 44 }],
    ['MAT070', { 100: 28, 101: 26 }],
    ['MAT00225', { 100: 25, 101: 20 }],
    ['MAT03325', { 100: 42, 101: 39 }],
    ['MAT70725', { 100: 55, 101: 50, 102: 30 }]
  ].map(([codigo, paralelos]) => ({ codigo, paralelos }));

  // Panel de administración en modo de prueba: lo cargado queda en este navegador.
  const CLAVE_ADMIN = 'salas-usm-demo-admin';
  function leerAdmin() {
    let a = null;
    try { a = JSON.parse(localStorage.getItem(CLAVE_ADMIN)); } catch (e) { /* vacío */ }
    return a || { semestre: '2027-1', profesores: [{ usuario: 'p.prueba', nombre: 'Profesor de prueba', rol: 'profesor', pendiente: false, activo: true, ultimo: null }], cursos: {} };
  }
  function escribirAdmin(a) {
    try { localStorage.setItem(CLAVE_ADMIN, JSON.stringify(a)); } catch (e) { throw new Error('No cabe en este navegador: en modo de prueba hay poco espacio.'); }
  }

  let FICTICIOS = null;
  function alumnos() {
    if (!FICTICIOS) FICTICIOS = S.alumnosFicticios(CURSOS_DEMO, 'departamento');
    const cargados = leerAdmin().cursos;
    const reales = Object.keys(cargados).flatMap(c => cargados[c].alumnos.filter(a => a.activo).map(a =>
      ({ id: 'c:' + c + ':' + a.clave, rol: a.rol || '', nombre: a.nombre, apellidos: a.apellidos, curso: c, paralelo: a.paralelo })));
    return FICTICIOS.filter(a => !cargados[a.curso]).concat(reales);
  }
  function codigosCursos() {
    return [...new Set(CURSOS_DEMO.map(c => c.codigo).concat(Object.keys(leerAdmin().cursos)))].sort();
  }

  function leer() {
    try { return JSON.parse(localStorage.getItem(CLAVE)) || []; } catch (e) { return []; }
  }
  function escribir(lista) {
    try { localStorage.setItem(CLAVE, JSON.stringify(lista)); return true; } catch (e) { return false; }
  }
  const copia = o => JSON.parse(JSON.stringify(o));
  const ALF = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  function codigoLink() {
    const v = new Uint32Array(8); crypto.getRandomValues(v);
    return [...v].map(x => ALF[x % ALF.length]).join('');
  }

  const CLAVE_ASIST = 'salas-usm-demo-asistencia';
  const leerAsist = () => { try { return JSON.parse(localStorage.getItem(CLAVE_ASIST) || '{}'); } catch (e) { return {}; } };
  const escribirAsist = o => { try { localStorage.setItem(CLAVE_ASIST, JSON.stringify(o)); } catch (e) { /* sin almacenamiento */ } };
  function presentesDe(e, sala) {
    const t = leerAsist()[e.id], s = e.resultado.salas.find(x => x.codigo === sala);
    if (!t || !s) return [];
    const p = new Set(t.presentes);
    return Object.keys(s.asignacion).filter(pid => p.has(s.asignacion[pid]));
  }
  function evAbierta(codigo) {
    codigo = String(codigo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const e = leer().find(x => x.codigo === codigo && x.estado === 'publicada' && x.resultado);
    if (!e) throw new Error('No hay ninguna evaluación publicada con ese código.');
    return e;
  }

  S.Datos = {
    modo: 'prueba',
    MINUTOS_ANTES: 15,   // el link del ayudante abre esta cantidad de minutos antes del inicio

    async usuario() { return { usuario: 'p.prueba', nombre: 'Profesor de prueba' }; },

    // [{ codigo, paralelos: [{ paralelo, n }], total }]
    async cursos() {
      const al = alumnos();
      return codigosCursos().map(codigo => {
        const pars = [...new Set(al.filter(a => a.curso === codigo).map(a => a.paralelo))].sort((x, y) => x.localeCompare(y, 'es', { numeric: true }));
        const paralelos = pars.map(p => ({ paralelo: p, n: al.filter(a => a.curso === codigo && a.paralelo === p).length }));
        return { codigo, paralelos, total: paralelos.reduce((x, y) => x + y.n, 0) };
      }).filter(c => c.total);
    },

    // seleccion: { MAT021: ['100', '101'], ... }
    async alumnos(seleccion) {
      const pr = leerProb();
      return alumnos().filter(a => (seleccion[a.curso] || []).includes(a.paralelo)).map(a => {
        const p = pr[S.claveAlumno(a)];
        return Object.assign({}, a, { problematico: !!p, marcaProb: p || null });
      });
    },

    // Marca o desmarca a un alumno como problemático (para todos los cursos y semestres).
    async marcarProblematico(a, marcar) {
      const pr = leerProb(), k = S.claveAlumno(a);
      if (marcar) pr[k] = { por: 'Profesor de prueba', fecha: new Date().toISOString(), nombre: a.nombre }; else delete pr[k];
      try { localStorage.setItem(CLAVE_PROB, JSON.stringify(pr)); } catch (e) { throw new Error('No se pudo guardar en este navegador.'); }
      return marcar ? pr[k] : null;
    },

    async evaluaciones() {
      return leer().sort((a, b) => String(b.actualizado).localeCompare(String(a.actualizado)));
    },

    async evaluacion(id) {
      const e = leer().find(x => x.id === id);
      return e ? copia(e) : null;
    },

    async guardar(ev) {
      const lista = leer();
      const e = copia(ev);
      if (!e.id) e.id = 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      e.actualizado = new Date().toISOString();
      e.autor = (await this.usuario()).nombre;
      const i = lista.findIndex(x => x.id === e.id);
      if (i >= 0) lista[i] = e; else lista.push(e);
      if (!escribir(lista)) throw new Error('No se pudo guardar en este navegador.');
      return copia(e);
    },

    async publicar(ev) {
      const e = copia(ev);
      e.estado = 'publicada';
      if (!e.codigo) e.codigo = codigoLink();
      e.publicada = new Date().toISOString();
      return this.guardar(e);
    },

    /* Vista del ayudante: busca una evaluación publicada por su código y entrega
       solo lo necesario para ubicar a los alumnos: nombre, curso y paralelo de
       cada puesto. Sin rol, sin marcas (problemáticos, movilidad) y sin datos del profesor.
       El link abre 15 minutos antes de la hora de inicio y vale hasta el fin del
       día siguiente a la evaluación. Antes de abrir no entrega ningún alumno.
       Respuestas: null (no existe o se retiró), { expirada: true, nombre },
       { antes: true, abre: ISO, nombre, fecha, horaInicio } o la vista.
       En la fase 3 esto será una función del servidor que solo responde por código
       y que aplica el mismo horario con la hora del servidor. */
    async publicoPorCodigo(codigo) {
      codigo = String(codigo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const e = leer().find(x => x.codigo === codigo && x.estado === 'publicada' && x.resultado);
      if (!e) return null;
      const [y, m, d] = String(e.fecha || '').split('-').map(Number);
      const ahora = new Date();
      if (y && ahora > new Date(y, m - 1, d + 2)) return { expirada: true, nombre: e.nombre, fecha: e.fecha };
      const [hh, mm] = String(e.horaInicio || '00:00').split(':').map(Number);
      const abre = y ? new Date(y, m - 1, d, hh || 0, (mm || 0) - S.Datos.MINUTOS_ANTES) : null;
      if (abre && ahora < abre) return { antes: true, abre: abre.toISOString(), nombre: e.nombre, fecha: e.fecha, horaInicio: e.horaInicio };
      const por = new Map(alumnos().map(a => [a.id, a]));
      const ficha = a => ({ nombre: a.nombre, apellidos: a.apellidos || null, curso: a.curso, paralelo: a.paralelo });
      return {
        codigo: e.codigo, nombre: e.nombre, fecha: e.fecha, horaInicio: e.horaInicio, horaTermino: e.horaTermino,
        actualizado: e.actualizado,
        salas: e.resultado.salas.map(s => {
          const sala = (e.salas || []).find(x => x.codigo === s.codigo);
          const puestos = {};
          Object.entries(s.asignacion).forEach(([pid, aid]) => { const a = por.get(aid); if (a) puestos[pid] = ficha(a); });
          const t = leerAsist()[e.id];
          return { codigo: s.codigo, opciones: sala ? sala.opciones : null, puestos, presentes: presentesDe(e, s.codigo), conteo: t && t.salas[s.codigo] || null };
        }),
        aparte: (e.excluidos || []).map(id => por.get(id)).filter(Boolean).map(ficha)
      };
    },

    // Mismas operaciones que el panel en línea (ver datos-nube.js).
    admin: {
      async resumen() {
        const a = leerAdmin();
        return {
          semestre: a.semestre, profesores: a.profesores,
          cursos: Object.keys(a.cursos).sort().map(c => {
            const act = a.cursos[c].alumnos.filter(x => x.activo), paralelos = {};
            act.forEach(x => { paralelos[x.paralelo] = (paralelos[x.paralelo] || 0) + 1; });
            return { codigo: c, cargas: a.cursos[c].cargas, actualizado: a.cursos[c].actualizado, alumnos: act.length, paralelos };
          })
        };
      },
      async crearProfesor(usuario, nombre) {
        const a = leerAdmin(); usuario = String(usuario).trim().toLowerCase();
        if (!/^[a-z0-9][a-z0-9._-]{1,40}$/.test(usuario)) throw new Error('Usuario no válido: ' + usuario);
        if (a.profesores.some(p => p.usuario === usuario)) throw new Error('El usuario ' + usuario + ' ya existe');
        a.profesores.push({ usuario, nombre: String(nombre).trim(), rol: 'profesor', pendiente: true, activo: true, ultimo: null });
        a.profesores.sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
        escribirAdmin(a);
      },
      async restablecer(usuario) {
        const a = leerAdmin(), p = a.profesores.find(x => x.usuario === usuario);
        if (!p) throw new Error('No existe el usuario ' + usuario);
        p.pendiente = true; escribirAdmin(a);
      },
      async activar(usuario, activo) {
        const a = leerAdmin(), p = a.profesores.find(x => x.usuario === usuario);
        if (p) { p.activo = activo; escribirAdmin(a); }
      },
      // Modo de prueba: un solo semestre en el navegador (en línea se guardan todos).
      async semestre(s) {
        s = String(s || '').trim().replace(/\s+/g, ' ').toUpperCase();
        if (!/^\d{4}-[12]( [A-Z]{2,10})?$/.test(s)) throw new Error('Escribe el semestre como 2027-1, 2027-2 o 2026-2 PAE');
        const a = leerAdmin(); a.semestre = s; a.cursos = {}; escribirAdmin(a);
      },
      async semestres() {
        const a = leerAdmin();
        return [{ nombre: a.semestre, actual: true, cursos: Object.keys(a.cursos).length, alumnos: 0, evaluaciones: 0 }];
      },
      async eliminarSemestre() { throw new Error('En el modo de prueba hay un solo semestre.'); },
      async problematicos() {
        const pr = leerProb();
        return Object.keys(pr).map(k => ({ clave: k, rol: k.startsWith('r:') ? k.slice(2) : null, nombre: pr[k].nombre || k.slice(2),
          cursos: [], por: pr[k].por, usuario: null, fecha: pr[k].fecha })).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
      },
      async quitarProblematico(clave) {
        const pr = leerProb(); delete pr[clave];
        try { localStorage.setItem(CLAVE_PROB, JSON.stringify(pr)); } catch (e) { throw new Error('No se pudo guardar en este navegador.'); }
      },
      async eliminarCuenta(usuario) {
        const a = leerAdmin(); a.profesores = a.profesores.filter(p => p.usuario !== usuario); escribirAdmin(a);
        return { evaluaciones: 0 };
      },
      async alumnosCurso(semestre, codigo) {
        const c = leerAdmin().cursos[String(codigo).toUpperCase()];
        return c ? c.alumnos.map(x => Object.assign({}, x, { id: 'c:' + codigo + ':' + x.clave })) : [];
      },
      async cargarCurso(codigo, lista) {
        const a = leerAdmin(); codigo = String(codigo).trim().toUpperCase();
        const prev = a.cursos[codigo];
        const antes = new Map((prev ? prev.alumnos : []).map(x => [x.clave, x]));
        const usadas = new Set();
        let nuevos = 0, cambios = 0, reingresos = 0;
        const activos = lista.map(x => {
          // El id de prueba es «c:CURSO:clave»: un alumno que ya estaba conserva su clave.
          const previa = x.id && String(x.id).startsWith('c:' + codigo + ':') ? String(x.id).slice(codigo.length + 3) : null;
          const ant = previa && antes.get(previa);
          if (ant) { usadas.add(previa); if (!ant.activo) reingresos++; else if (ant.paralelo !== x.paralelo) cambios++; }
          else nuevos++;
          const r = { nombre: x.nombre, apellidos: x.apellidos, rol: x.rol, paralelo: x.paralelo, clave: ant ? previa : x.clave, activo: true };
          return r;
        });
        let bajas = 0;
        const resto = [...antes.values()].filter(x => !usadas.has(x.clave) && !activos.some(y => y.clave === x.clave))
          .map(x => { if (x.activo) bajas++; return Object.assign({}, x, { activo: false }); });
        a.cursos[codigo] = { cargas: (prev ? prev.cargas : 0) + 1, actualizado: new Date().toISOString(), alumnos: activos.concat(resto) };
        escribirAdmin(a);
        return { curso: codigo, semestre: a.semestre, total: activos.length, nuevos, bajas, cambios, reingresos };
      }
    },

    async eliminar(id) {
      escribir(leer().filter(x => x.id !== id));
    },

    // Asistencia (modo de prueba: en este navegador). Se marca por alumno, como en línea.
    async asistencia(id) {
      const t = leerAsist()[id] || {};
      return { presentes: t.presentes || [], salas: t.salas || {} };
    },
    async marcarAsistencia(codigo, sala, pid, presente) {
      const e = evAbierta(codigo), s = e.resultado.salas.find(x => x.codigo === sala), aid = s && s.asignacion[pid];
      if (!aid) throw new Error('Ese puesto ya no tiene alumno: el profesor cambió la distribución.');
      const todo = leerAsist(), t = todo[e.id] = todo[e.id] || { presentes: [], salas: {} };
      t.presentes = t.presentes.filter(x => x !== aid); if (presente) t.presentes.push(aid);
      escribirAsist(todo);
      return presentesDe(e, sala);
    },
    async confirmarConteo(codigo, sala, contados) {
      const e = evAbierta(codigo), todo = leerAsist(), t = todo[e.id] = todo[e.id] || { presentes: [], salas: {} };
      t.salas[sala] = { marcados: presentesDe(e, sala).length, contados: contados | 0, hora: new Date().toISOString() };
      escribirAsist(todo);
      return t.salas[sala];
    },

    // Pares de vecinos de evaluaciones publicadas que comparten algún curso con la selección.
    async historial(seleccion, excluirId) {
      const cursos = Object.keys(seleccion).filter(c => (seleccion[c] || []).length);
      const out = [];
      leer().filter(e => e.estado === 'publicada' && e.id !== excluirId && e.resultado &&
        Object.keys(e.cursos || {}).some(c => cursos.includes(c)))
        .forEach(e => out.push(...S.paresDeVecinos(e.resultado)));
      return out;
    }
  };
})();
