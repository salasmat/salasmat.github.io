/* =====================================================================
   Entrada al sistema (profesores y administración).
   S.Sesion.exigir({ admin }) muestra el formulario de acceso si hace
   falta, obliga a cambiar la clave inicial y entrega el perfil.
   En modo de prueba (sin Supabase) entra directo con un usuario ficticio.
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Salas;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const enLinea = () => !!(S.Nube && S.Nube.activa);

  function mostrar(html) {
    const sec = $('#acceso');
    document.querySelectorAll('main, .acceso-ocultar').forEach(el => { el.hidden = true; });
    sec.innerHTML = `<div class="acceso">${html}</div>`;
    sec.hidden = false;
  }
  function ocultar() {
    const sec = $('#acceso');
    sec.hidden = true; sec.innerHTML = '';
    document.querySelectorAll('main, .acceso-ocultar').forEach(el => { el.hidden = false; });
  }
  function error(msg) {
    const p = $('#acceso .acceso-error');
    p.textContent = msg || ''; p.hidden = !msg;
  }
  function ocupado(form, si, texto) {
    const b = form.querySelector('button[type=submit]');
    b.disabled = si; if (texto) b.textContent = texto;
  }

  // ---------- formulario de acceso ----------
  function pedirAcceso(motivo) {
    return new Promise(listo => {
      mostrar(`<form class="tarjeta acceso-caja" id="fAcceso" novalidate>
        <h2>Entrar</h2>
        <p class="intro">Usa el usuario y la clave que te entregó la coordinación docente.</p>
        <div class="campo"><label for="aUsuario">Usuario</label><input id="aUsuario" name="usuario" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="n.apellido" required></div>
        <div class="campo"><label for="aClave">Clave</label><input id="aClave" name="clave" type="password" autocomplete="current-password" required></div>
        <p class="acceso-error" role="alert"${motivo ? '' : ' hidden'}>${esc(motivo)}</p>
        <button type="submit" class="btn prim">Entrar</button>
        <p class="acceso-nota">¿Olvidaste la clave? Pide a la coordinación docente que la restablezca.</p>
      </form>`);
      const f = $('#fAcceso');
      $('#aUsuario').focus();
      f.addEventListener('submit', async e => {
        e.preventDefault();
        const u = f.usuario.value.trim(), c = f.clave.value;
        if (!u) { error('Escribe tu usuario.'); f.usuario.focus(); return; }
        if (!c) { error('Escribe tu clave.'); f.clave.focus(); return; }
        error(''); ocupado(f, true, 'Entrando…');
        try {
          await S.Nube.entrar(u, c);
          listo();
        } catch (err) {
          ocupado(f, false, 'Entrar');
          error(err.message);
          f.clave.select();
        }
      });
    });
  }

  // ---------- cambio de clave ----------
  function pedirClaveNueva(perfil, voluntario) {
    return new Promise(listo => {
      mostrar(`<form class="tarjeta acceso-caja" id="fClave" novalidate>
        <h2>${voluntario ? 'Cambiar clave' : 'Elige tu clave'}</h2>
        <p class="intro">${voluntario ? 'Escribe la clave nueva dos veces.' :
          `Hola, ${esc(perfil.nombre)}. Es tu primer ingreso (o te restablecieron la clave): elige una clave nueva. La clave inicial deja de funcionar.`}</p>
        <input type="text" name="usuario" value="${esc(perfil.usuario)}" autocomplete="username" hidden>
        <div class="campo"><label for="cNueva">Clave nueva</label><input id="cNueva" name="nueva" type="password" autocomplete="new-password" minlength="8" required>
          <p class="ayuda">Al menos 8 caracteres. Mejor una frase corta que una palabra.</p></div>
        <div class="campo"><label for="cRepite">Repite la clave</label><input id="cRepite" name="repite" type="password" autocomplete="new-password" required></div>
        <label class="check acceso-ver"><input type="checkbox" id="cVer"> Mostrar las claves</label>
        <p class="acceso-error" role="alert" hidden></p>
        <button type="submit" class="btn prim">Guardar clave</button>
        ${voluntario ? '<button type="button" class="btn fantasma" id="cCancelar">Cancelar</button>' : '<button type="button" class="btn fantasma" id="cSalir">Salir</button>'}
      </form>`);
      const f = $('#fClave');
      f.nueva.focus();
      $('#cVer').addEventListener('change', e => { f.nueva.type = f.repite.type = e.target.checked ? 'text' : 'password'; });
      const cancelar = $('#cCancelar');
      if (cancelar) cancelar.addEventListener('click', () => { ocultar(); listo(false); });
      const salirB = $('#cSalir');
      if (salirB) salirB.addEventListener('click', salir);
      f.addEventListener('submit', async e => {
        e.preventDefault();
        const n = f.nueva.value, r = f.repite.value;
        if (n.length < 8) { error('La clave debe tener al menos 8 caracteres.'); f.nueva.focus(); return; }
        if (n.trim().toLowerCase() === perfil.usuario) { error('La clave no puede ser igual a tu usuario.'); f.nueva.focus(); return; }
        if (n !== r) { error('Las dos claves no coinciden.'); f.repite.select(); return; }
        error(''); ocupado(f, true, 'Guardando…');
        try {
          await S.Nube.rpc('cambiar_clave', { p_nueva: n });
          listo(true);
        } catch (err) { ocupado(f, false, 'Guardar clave'); error(err.message); }
      });
    });
  }

  function aviso(msg) {
    const t = $('#toast'); if (!t) return;
    t.textContent = msg; t.hidden = false;
    clearTimeout(aviso.t); aviso.t = setTimeout(() => { t.hidden = true; }, 4200);
  }

  async function salir() {
    if (enLinea()) await S.Nube.salir();
    location.reload();
  }

  // Botones de la cabecera: Cambiar clave, Administración / Profesores, Salir.
  function cabecera(perfil, opciones) {
    const caja = $('#usuario');
    if (!caja) return;
    const enlaces = [];
    if (perfil.rol === 'admin' && !opciones.admin) enlaces.push('<a class="btn fantasma" href="admin.html">Administración</a>');
    if (opciones.admin) enlaces.push('<a class="btn fantasma" href="profesor.html">Distribuciones</a>');
    caja.innerHTML = `<b>${esc(perfil.nombre)}</b>${enLinea() ? '' : '<span class="demo">datos de prueba</span>'}`;
    let menu = $('#menuCuenta');
    if (!menu) { menu = document.createElement('span'); menu.id = 'menuCuenta'; menu.className = 'menu-cuenta'; caja.after(menu); }
    menu.innerHTML = enlaces.join('') + (enLinea() ? '<button type="button" class="btn fantasma" id="btnClave">Cambiar clave</button><button type="button" class="btn fantasma" id="btnSalir">Salir</button>' : '');
    const bc = $('#btnClave'), bs = $('#btnSalir');
    if (bc) bc.onclick = async () => {
      const ok = await pedirClaveNueva(perfil, true);
      ocultar();
      if (ok) aviso('Clave cambiada. Úsala la próxima vez que entres.');
    };
    if (bs) bs.onclick = salir;
  }

  S.Sesion = {
    salir,
    async exigir(opciones) {
      opciones = opciones || {};
      if (!enLinea()) {
        const u = await S.Datos.usuario();
        const perfil = Object.assign({ rol: opciones.admin ? 'admin' : 'profesor' }, u);
        ocultar();
        cabecera(perfil, opciones);
        return perfil;
      }
      let motivo = '', recien = false;
      for (;;) {
        if (!S.Nube.haySesion()) { await pedirAcceso(motivo); recien = true; }
        let perfil;
        try { perfil = await S.Datos.perfil(true); } catch (e) { await S.Nube.salir(); motivo = e.message; continue; }
        if (!perfil.activo) { await S.Nube.salir(); motivo = 'Esta cuenta está desactivada. Habla con la coordinación docente.'; continue; }
        // Una sola entrada: cada cuenta termina en su página (la sesión sigue abierta).
        if (opciones.admin && perfil.rol !== 'admin') { location.replace('profesor.html'); return new Promise(() => {}); }
        if (perfil.debeCambiar) {
          await pedirClaveNueva(perfil, false);
          perfil = await S.Datos.perfil(true);
        }
        try { await S.Nube.rpc('registrar_acceso'); } catch (e) { /* no es grave */ }
        if (recien && !opciones.admin && perfil.rol === 'admin') { location.replace('admin.html'); return new Promise(() => {}); }
        ocultar();
        cabecera(perfil, opciones);
        return perfil;
      }
    }
  };

  // Si la sesión vence en medio del trabajo, vuelve a pedir el acceso.
  window.addEventListener('unhandledrejection', e => {
    const r = e.reason;
    if (enLinea() && r && r.estado === 401) { e.preventDefault(); location.reload(); }
  });
})();
