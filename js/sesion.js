/* =====================================================================
   Entrada al sistema (profesores y administración, en la misma página).
   S.Sesion.exigir() muestra el formulario de acceso si hace falta,
   obliga a cambiar la clave inicial y entrega el perfil. El modo de la
   página va en el link: profesor.html (distribuciones) o
   profesor.html#admin (administración).
   En modo de prueba (sin Supabase) entra directo con un usuario ficticio.
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Salas;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const enLinea = () => !!(S.Nube && S.Nube.activa);

  // ---------- modo de la página: distribuciones o administración ----------
  const modo = () => (location.hash.toLowerCase() === '#admin' ? 'admin' : 'profesor');
  function fijarModo(m) {
    history.replaceState(null, '', location.pathname + location.search + (m === 'admin' ? '#admin' : ''));
    const t = $('#titulo');
    if (t) t.textContent = m === 'admin' ? 'Administración' : 'Distribución de salas';
    document.title = 'Distribución de salas · ' + (m === 'admin' ? 'Administración' : 'Profesores');
  }
  function irA(m) { fijarModo(m); location.reload(); }
  window.addEventListener('hashchange', () => location.reload());

  function mostrar(html) {
    const sec = $('#acceso');
    document.querySelectorAll('main, .acceso-ocultar').forEach(el => { el.hidden = true; });
    sec.innerHTML = `<div class="acceso">${html}</div>`;
    sec.hidden = false;
  }
  function ocultar() {
    const sec = $('#acceso');
    sec.hidden = true; sec.innerHTML = '';
    const m = modo();
    document.querySelectorAll('main, .acceso-ocultar').forEach(el => { el.hidden = !!el.dataset.modo && el.dataset.modo !== m; });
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
  // Un solo formulario: el de los profesores y, debajo, el acceso a administración.
  function pedirAcceso(motivo) {
    return new Promise(listo => {
      function pintar(msg) {
        const adm = modo() === 'admin';
        mostrar(`<form class="tarjeta acceso-caja${adm ? ' acceso-adm' : ''}" id="fAcceso" novalidate>
          ${adm ? '<p class="acceso-rotulo">Coordinación docente</p>' : ''}
          <h2>${adm ? 'Administración' : 'Entrar'}</h2>
          <p class="intro">${adm ? 'Usa el usuario y la clave de administración.' : 'Usa el usuario y la clave que te entregó la coordinación docente.'}</p>
          <div class="campo"><label for="aUsuario">Usuario</label><input id="aUsuario" name="usuario" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="${adm ? 'usuario de administración' : 'n.apellido'}" required></div>
          <div class="campo"><label for="aClave">${adm ? 'Clave de administración' : 'Clave'}</label><input id="aClave" name="clave" type="password" autocomplete="current-password" required></div>
          <p class="acceso-error" role="alert"${msg ? '' : ' hidden'}>${esc(msg)}</p>
          <button type="submit" class="btn prim">${adm ? 'Entrar a administración' : 'Entrar'}</button>
          ${adm ? '' : '<p class="acceso-nota">¿Olvidaste la clave? Pide a la coordinación docente que la restablezca.</p>'}
          <div class="acceso-otro">
            ${adm ? '<button type="button" class="enlace" id="aCambiar">← Volver a la entrada de profesores</button>'
                   : '<span>¿Eres de la coordinación docente?</span><button type="button" class="enlace" id="aCambiar">Acceso a administración</button>'}
          </div>
        </form>`);
        const f = $('#fAcceso');
        $('#aUsuario').focus();
        $('#aCambiar').addEventListener('click', () => { fijarModo(adm ? 'profesor' : 'admin'); pintar(''); });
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
            ocupado(f, false, adm ? 'Entrar a administración' : 'Entrar');
            error(err.message);
            f.clave.select();
          }
        });
      }
      pintar(motivo);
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
    fijarModo('profesor');   // al salir se vuelve a la entrada general
    location.reload();
  }

  // Botones de la cabecera: Cambiar clave, Administración / Profesores, Salir.
  function cabecera(perfil) {
    const caja = $('#usuario');
    if (!caja) return;
    const enlaces = [];
    if (perfil.rol === 'admin') enlaces.push(modo() === 'admin'
      ? '<button type="button" class="btn fantasma" data-modo-ir="profesor">Distribuciones</button>'
      : '<button type="button" class="btn fantasma" data-modo-ir="admin">Administración</button>');
    caja.innerHTML = `<b>${esc(perfil.nombre)}</b>${enLinea() ? '' : '<span class="demo">datos de prueba</span>'}`;
    let menu = $('#menuCuenta');
    if (!menu) { menu = document.createElement('span'); menu.id = 'menuCuenta'; menu.className = 'menu-cuenta'; caja.after(menu); }
    menu.innerHTML = enlaces.join('') + (enLinea() ? '<button type="button" class="btn fantasma" id="btnClave">Cambiar clave</button><button type="button" class="btn fantasma" id="btnSalir">Salir</button>' : '');
    menu.querySelectorAll('[data-modo-ir]').forEach(b => { b.onclick = () => irA(b.dataset.modoIr); });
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
    modo,
    async exigir() {
      fijarModo(modo());
      if (!enLinea()) {
        // Modo de prueba sin Supabase: entra directo y puede ver las dos partes.
        const perfil = Object.assign({ rol: 'admin' }, await S.Datos.usuario());
        ocultar();
        cabecera(perfil);
        return perfil;
      }
      let motivo = '', recien = false;
      for (;;) {
        if (!S.Nube.haySesion()) { await pedirAcceso(motivo); recien = true; motivo = ''; }
        let perfil;
        try { perfil = await S.Datos.perfil(true); } catch (e) { await S.Nube.salir(); motivo = e.message; continue; }
        if (!perfil.activo) { await S.Nube.salir(); motivo = 'Esta cuenta está desactivada. Habla con la coordinación docente.'; continue; }
        if (modo() === 'admin' && perfil.rol !== 'admin') {
          // Desde «Acceso a administración» con una cuenta de profesor: se rechaza.
          if (recien) { await S.Nube.salir(); motivo = 'Esta cuenta no tiene acceso a administración. Si eres profesor, vuelve a la entrada de profesores.'; continue; }
          fijarModo('profesor');   // link #admin con la sesión de un profesor: va a sus distribuciones
        }
        // La cuenta de administración que entra por el formulario de profesores llega a su panel.
        if (recien && perfil.rol === 'admin') fijarModo('admin');
        if (perfil.debeCambiar) {
          await pedirClaveNueva(perfil, false);
          perfil = await S.Datos.perfil(true);
        }
        try { await S.Nube.rpc('registrar_acceso'); } catch (e) { /* no es grave */ }
        ocultar();
        cabecera(perfil);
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
