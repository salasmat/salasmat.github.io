/* =====================================================================
   Capa de datos en línea. Si js/config.js tiene la dirección de
   Supabase, reemplaza a la de prueba (datos.js) con la misma forma:
   las pantallas no notan la diferencia.
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Salas;
  if (!S || !S.Nube || !S.Nube.activa) return;
  const N = S.Nube;

  // Lo que va en columnas propias; todo lo demás de la evaluación va en «datos».
  const COLUMNAS = ['id', 'nombre', 'fecha', 'horaInicio', 'horaTermino', 'estado', 'codigo', 'actualizado', 'autor', 'publicada', 'creado'];
  const hora = h => (h ? String(h).slice(0, 5) : '');

  function aFila(ev) {
    const datos = {};
    Object.keys(ev).forEach(k => { if (!COLUMNAS.includes(k) && ev[k] !== undefined) datos[k] = ev[k]; });
    return {
      nombre: String(ev.nombre || '').trim() || 'Sin nombre',
      fecha: ev.fecha || null,
      hora_inicio: ev.horaInicio || null,
      hora_termino: ev.horaTermino || null,
      estado: ev.estado === 'publicada' ? 'publicada' : 'borrador',
      datos
    };
  }
  function deFila(f) {
    return Object.assign({}, f.datos || {}, {
      id: f.id, nombre: f.nombre, fecha: f.fecha || '', horaInicio: hora(f.hora_inicio), horaTermino: hora(f.hora_termino),
      estado: f.estado, codigo: f.codigo || null, actualizado: f.actualizado, creado: f.creado
    });
  }

  let PERFIL = null;
  const seleccionCursos = sel => Object.keys(sel || {}).filter(c => (sel[c] || []).length);
  const lista = l => l.map(x => '"' + String(x).replace(/"/g, '') + '"').join(',');

  S.Datos = {
    modo: 'nube',
    MINUTOS_ANTES: 15,

    // { usuario, nombre, rol, debeCambiar, activo, semestre }
    async perfil(recargar) {
      if (!PERFIL || recargar) {
        const r = await N.rpc('mi_perfil');
        const p = Array.isArray(r) ? r[0] : r;
        if (!p) throw new N.ErrorNube('La cuenta no tiene perfil. Pide ayuda al administrador.', 403);
        PERFIL = { usuario: p.usuario, nombre: p.nombre, rol: p.rol, debeCambiar: p.debe_cambiar_clave, activo: p.activo, semestre: p.semestre };
        S.Datos.MINUTOS_ANTES = p.minutos_antes || 15;
      }
      return PERFIL;
    },
    olvidarPerfil() { PERFIL = null; },

    async usuario() { const p = await this.perfil(); return { usuario: p.usuario, nombre: p.nombre, rol: p.rol }; },

    async cursos() {
      const filas = await N.rpc('resumen_cursos');
      const por = new Map();
      filas.forEach(f => {
        if (!por.has(f.codigo)) por.set(f.codigo, { codigo: f.codigo, paralelos: [], total: 0 });
        const c = por.get(f.codigo);
        c.paralelos.push({ paralelo: f.paralelo, n: f.n });
        c.total += f.n;
      });
      return [...por.values()];
    },

    async alumnos(seleccion) {
      const cursos = seleccionCursos(seleccion);
      if (!cursos.length) return [];
      const p = await this.perfil();
      const filas = await N.leer('alumnos',
        `select=id,nombre,apellidos,rol,curso,paralelo&activo=eq.true&semestre=eq.${encodeURIComponent(p.semestre)}&curso=in.(${encodeURIComponent(lista(cursos))})&order=id`);
      const elegidos = filas.filter(a => seleccion[a.curso].includes(a.paralelo))
        .map(a => ({ id: a.id, nombre: a.nombre, apellidos: a.apellidos && a.apellidos.length ? a.apellidos : null, rol: a.rol || '', curso: a.curso, paralelo: a.paralelo }));
      // Problemáticos: se guardan por rol (sin dígito verificador), para todos los cursos y semestres.
      const marcas = elegidos.length ? await N.rpc('problematicos_de', { p_claves: [...new Set(elegidos.map(S.claveAlumno))] }) : [];
      const por = new Map((marcas || []).map(m => [m.clave, { por: m.por, fecha: m.fecha }]));
      elegidos.forEach(a => { const p = por.get(S.claveAlumno(a)); a.problematico = !!p; a.marcaProb = p || null; });
      return elegidos;
    },

    async marcarProblematico(a, marcar) {
      const r = await N.rpc('marcar_problematico', { p_clave: S.claveAlumno(a), p_marcar: !!marcar, p_nombre: a.nombre || null });
      return marcar ? (r || { por: (await this.perfil()).nombre, fecha: new Date().toISOString() }) : null;
    },

    async evaluaciones() {
      // Solo las del semestre actual: las de semestres anteriores quedan guardadas.
      const p = await this.perfil();
      const filas = await N.leer('evaluaciones', 'select=*&order=actualizado.desc&semestre=eq.' + encodeURIComponent(p.semestre));
      return filas.map(deFila);
    },

    async evaluacion(id) {
      const filas = await N.leer('evaluaciones', 'select=*&id=eq.' + encodeURIComponent(id));
      return filas[0] ? deFila(filas[0]) : null;
    },

    async guardar(ev) {
      const fila = aFila(ev);
      const r = ev.id ? await N.cambiar('evaluaciones', 'id=eq.' + encodeURIComponent(ev.id), fila)
        : await N.insertar('evaluaciones', fila);
      return deFila(r);
    },

    // El código del link lo genera el servidor al publicar.
    async publicar(ev) {
      return this.guardar(Object.assign({}, ev, { estado: 'publicada' }));
    },

    async eliminar(id) {
      await N.borrar('evaluaciones', 'id=eq.' + encodeURIComponent(id));
    },

    async historial(seleccion, excluirId) {
      const cursos = seleccionCursos(seleccion);
      if (!cursos.length) return [];
      const repartos = await N.rpc('historial_repartos', { p_cursos: cursos, p_excluir: excluirId || null });
      const out = [];
      (repartos || []).forEach(r => { try { out.push(...S.paresDeVecinos(r)); } catch (e) { /* sala que ya no existe en el catálogo */ } });
      return out;
    },

    // Panel de administración (el servidor revisa que la cuenta sea de administración).
    admin: {
      resumen: () => N.rpc('admin_resumen'),
      crearProfesor: (usuario, nombre, clave) => N.rpc('admin_crear_profesor', { p_usuario: usuario, p_nombre: nombre, p_clave: clave }),
      restablecer: (usuario, clave) => N.rpc('admin_restablecer_clave', { p_usuario: usuario, p_clave: clave }),
      activar: (usuario, activo) => N.rpc('admin_activar', { p_usuario: usuario, p_activo: !!activo }),
      semestre: s => N.rpc('admin_semestre', { p_semestre: s }),
      semestres: () => N.rpc('admin_semestres'),
      eliminarSemestre: s => N.rpc('admin_eliminar_semestre', { p_semestre: s }),
      eliminarCuenta: u => N.rpc('admin_eliminar_cuenta', { p_usuario: u }),
      problematicos: () => N.rpc('admin_problematicos'),
      quitarProblematico: clave => N.rpc('admin_quitar_problematico', { p_clave: clave }),
      // Todos los alumnos del curso (también los dados de baja), para comparar con una lista nueva.
      alumnosCurso: (semestre, codigo) => N.leer('alumnos', 'select=id,nombre,apellidos,rol,paralelo,clave,activo&semestre=eq.' +
        encodeURIComponent(semestre) + '&curso=eq.' + encodeURIComponent(codigo)),
      cargarCurso: (codigo, alumnos) => N.rpc('admin_cargar_curso', { p_codigo: codigo, p_alumnos: alumnos })
    },

    // Asistencia de una evaluación (para el profesor): { presentes: [id], salas: { codigo: { marcados, contados, hora } } }.
    async asistencia(id) {
      if (!id) return { presentes: [], salas: {} };
      return (await N.rpc('asistencia_evaluacion', { p_ev: id })) || { presentes: [], salas: {} };
    },

    // Teléfono del ayudante: marca o desmarca a un alumno por su puesto; responde los puestos presentes de la sala.
    marcarAsistencia(codigo, sala, pid, presente) {
      return N.rpc('ayudante_marcar', { p_codigo: codigo, p_sala: sala, p_pid: pid, p_presente: !!presente }, true);
    },
    // Teléfono del ayudante: cuántos certámenes contó al terminar.
    confirmarConteo(codigo, sala, contados) {
      return N.rpc('ayudante_confirmar', { p_codigo: codigo, p_sala: sala, p_contados: contados | 0 }, true);
    },

    // Link del ayudante: no usa sesión; el servidor aplica el horario.
    async publicoPorCodigo(codigo) {
      codigo = String(codigo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!codigo) return null;
      return N.rpc('vista_ayudante', { p_codigo: codigo }, true);
    }
  };
})();
