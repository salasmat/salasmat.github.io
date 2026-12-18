/* =====================================================================
   Cliente mínimo de Supabase (sin librerías externas).
   Habla directo con el servicio de cuentas (/auth/v1) y con la base
   (/rest/v1). La sesión se guarda en sessionStorage: se cierra sola al
   cerrar el navegador, pensado para computadores compartidos.
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Salas = window.Salas || {};
  const C = window.SALAS_CONFIG || {};
  const URL_BASE = String(C.url || '').replace(/\/+$/, '');
  const CLAVE_SESION = 'salas-usm-sesion';

  const activa = !!(URL_BASE && C.clave);

  function leerSesion() {
    try { return JSON.parse(sessionStorage.getItem(CLAVE_SESION)); } catch (e) { return null; }
  }
  function guardarSesion(s) {
    try { if (s) sessionStorage.setItem(CLAVE_SESION, JSON.stringify(s)); else sessionStorage.removeItem(CLAVE_SESION); } catch (e) { /* sin almacenamiento */ }
  }
  function aSesion(r) {
    return { token: r.access_token, refresco: r.refresh_token, vence: Date.now() + (Number(r.expires_in) || 3600) * 1000 };
  }

  // Convierte un error del servidor en una frase entendible.
  function mensaje(cuerpo, estado) {
    const m = cuerpo && (cuerpo.message || cuerpo.msg || cuerpo.error_description || cuerpo.error) || '';
    if (/invalid login credentials|invalid_grant/i.test(m)) return 'Usuario o clave incorrectos.';
    if (/JWT expired/i.test(m) || estado === 401) return 'La sesión expiró. Vuelve a entrar.';
    if (/permission denied/i.test(m)) return 'No tienes permiso para hacer esto.';
    if (/row-level security/i.test(m)) return 'No tienes permiso para cambiar esta evaluación.';
    return m || `Error del servidor (${estado}).`;
  }

  class ErrorNube extends Error {
    constructor(msg, estado, codigo) { super(msg); this.estado = estado; this.codigo = codigo || ''; }
  }

  async function pedir(ruta, opciones) {
    let r;
    try { r = await fetch(URL_BASE + ruta, opciones); } catch (e) { throw new ErrorNube('No se pudo conectar. Revisa la conexión a internet.', 0); }
    const texto = await r.text();
    let cuerpo = null;
    if (texto) { try { cuerpo = JSON.parse(texto); } catch (e) { cuerpo = texto; } }
    if (!r.ok) throw new ErrorNube(mensaje(cuerpo, r.status), r.status, cuerpo && cuerpo.code);
    return { cuerpo, r };
  }

  let refrescando = null;
  async function token() {
    const s = leerSesion();
    if (!s) return null;
    if (Date.now() < s.vence - 60000) return s.token;
    if (!refrescando) {
      refrescando = pedir('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST', headers: { apikey: C.clave, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: s.refresco })
      }).then(({ cuerpo }) => { const n = aSesion(cuerpo); guardarSesion(n); return n.token; })
        .catch(e => { guardarSesion(null); throw new ErrorNube('La sesión expiró. Vuelve a entrar.', 401); })
        .finally(() => { refrescando = null; });
    }
    return refrescando;
  }

  async function cabeceras(extra, anonimo) {
    const h = Object.assign({ apikey: C.clave, 'Content-Type': 'application/json' }, extra || {});
    const t = anonimo ? null : await token();
    // La clave publicable (sb_publishable_…) no es un token: va solo en apikey.
    if (t) h.Authorization = 'Bearer ' + t;
    return h;
  }

  S.Nube = {
    activa,
    ErrorNube,
    correo: usuario => String(usuario || '').trim().toLowerCase() + '@' + (C.dominio || 'salas.invalid'),
    haySesion: () => !!leerSesion(),

    async entrar(usuario, clave) {
      const { cuerpo } = await pedir('/auth/v1/token?grant_type=password', {
        method: 'POST', headers: { apikey: C.clave, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: S.Nube.correo(usuario), password: clave })
      });
      guardarSesion(aSesion(cuerpo));
    },

    async salir() {
      const s = leerSesion();
      guardarSesion(null);
      if (s) { try { await fetch(URL_BASE + '/auth/v1/logout', { method: 'POST', headers: { apikey: C.clave, Authorization: 'Bearer ' + s.token } }); } catch (e) { /* igual se borra la sesión local */ } }
    },

    // Llama una función de la base: S.Nube.rpc('mi_perfil', {...})
    async rpc(nombre, args, anonimo) {
      const { cuerpo } = await pedir('/rest/v1/rpc/' + nombre, {
        method: 'POST', headers: await cabeceras(null, anonimo), body: JSON.stringify(args || {})
      });
      return cuerpo;
    },

    // Lectura de una tabla con filtros en la forma de PostgREST: 'curso=in.(MAT021)&activo=eq.true'
    // Trae todo en páginas de 1000 (el límite del servidor).
    async leer(tabla, consulta) {
      const out = [], PAG = 1000;
      for (let desde = 0; ; desde += PAG) {
        const { cuerpo } = await pedir(`/rest/v1/${tabla}?${consulta}&limit=${PAG}&offset=${desde}`, { headers: await cabeceras() });
        out.push(...cuerpo);
        if (cuerpo.length < PAG) return out;
      }
    },

    async insertar(tabla, fila) {
      const { cuerpo } = await pedir(`/rest/v1/${tabla}`, {
        method: 'POST', headers: await cabeceras({ Prefer: 'return=representation' }), body: JSON.stringify(fila)
      });
      return cuerpo[0];
    },

    async cambiar(tabla, filtro, cambios) {
      const { cuerpo } = await pedir(`/rest/v1/${tabla}?${filtro}`, {
        method: 'PATCH', headers: await cabeceras({ Prefer: 'return=representation' }), body: JSON.stringify(cambios)
      });
      if (!cuerpo || !cuerpo.length) throw new ErrorNube('No se encontró el registro o no tienes permiso para cambiarlo.', 404);
      return cuerpo[0];
    },

    async borrar(tabla, filtro) {
      await pedir(`/rest/v1/${tabla}?${filtro}`, { method: 'DELETE', headers: await cabeceras() });
    }
  };
})();
