-- =====================================================================
-- Salas USM · base de datos (Supabase / Postgres)
--
-- Cómo usarlo: en Supabase, abre «SQL Editor», pega TODO este archivo y
-- presiona «Run». Se puede correr de nuevo sin perder datos (usa
-- «if not exists» y «create or replace»).
--
-- Ideas principales:
-- * Las cuentas de profesores las crea solo el administrador (no hay
--   registro abierto). El correo de cada cuenta es inventado
--   (usuario@salas.invalid): nunca se envían correos.
-- * Ninguna tabla se puede escribir directamente desde la página: todo
--   cambio pasa por funciones que revisan quién lo pide.
-- * El link del ayudante es una función pública que responde solo por
--   código, aplica el horario (abre 15 minutos antes, vence al terminar
--   el día siguiente) con la hora del servidor y entrega nombre, curso y
--   paralelo de cada puesto. Nunca el rol ni las marcas (problemáticos).
-- * Problemáticos: los marcan los profesores y se recuerdan por rol (sin
--   dígito verificador) para todos los cursos y semestres. Solo los ven
--   los profesores con la sesión iniciada; nunca el link del ayudante.
-- * No se guarda el RUT.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- ajustes generales (una sola fila) ----------
create table if not exists public.ajustes (
  id int primary key default 1 check (id = 1),
  semestre text not null default '2027-1',
  zona text not null default 'America/Santiago',
  minutos_antes int not null default 15,
  dominio text not null default 'salas.invalid'
);
insert into public.ajustes (id) values (1) on conflict (id) do nothing;

create or replace function public.semestre_actual() returns text
language sql stable security definer set search_path = '' as $$ select semestre from public.ajustes where id = 1 $$;

-- ---------- perfiles (uno por cuenta) ----------
create table if not exists public.perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  usuario text not null unique,
  nombre text not null,
  rol text not null default 'profesor' check (rol in ('profesor', 'admin')),
  debe_cambiar_clave boolean not null default true,
  activo boolean not null default true,
  creado timestamptz not null default now(),
  ultimo_acceso timestamptz
);

-- ---------- cursos y alumnos (por semestre) ----------
create table if not exists public.cursos (
  semestre text not null,
  codigo text not null,
  cargas int not null default 0,          -- veces que se ha cargado la lista (1 = solo la original)
  actualizado timestamptz not null default now(),
  primary key (semestre, codigo)
);

create table if not exists public.alumnos (
  id uuid primary key default gen_random_uuid(),
  semestre text not null,
  curso text not null,
  paralelo text not null,
  nombre text not null,                   -- «Nombres Apellidos», como se muestra
  apellidos text[] not null default '{}',
  rol text,                               -- rol USM; sin RUT
  clave text not null,                    -- para reconocer al mismo alumno al actualizar la lista
  activo boolean not null default true,
  unique (semestre, curso, clave)
);
create index if not exists alumnos_semestre_curso on public.alumnos (semestre, curso, paralelo) where activo;

-- ---------- evaluaciones ----------
create table if not exists public.evaluaciones (
  id uuid primary key default gen_random_uuid(),
  autor uuid not null default auth.uid() references public.perfiles (id) on delete cascade,
  semestre text not null default public.semestre_actual(),
  nombre text not null,
  fecha date,
  hora_inicio time,
  hora_termino time,
  estado text not null default 'borrador' check (estado in ('borrador', 'publicada')),
  codigo text unique,
  datos jsonb not null default '{}'::jsonb,   -- salas, cursos, mezcla, problemáticos, excluidos, resultado…
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists evaluaciones_autor on public.evaluaciones (autor);

-- ---------- semestres (se guardan todos; uno es el actual, en ajustes) ----------
-- Cursos, alumnos y evaluaciones llevan su semestre: cambiar de semestre no
-- borra nada. Un semestre se elimina solo con admin_eliminar_semestre().
create table if not exists public.semestres (
  nombre text primary key,
  creado timestamptz not null default now()
);
insert into public.semestres (nombre)
  select semestre from public.ajustes where id = 1
  union select semestre from public.cursos
  union select semestre from public.evaluaciones
on conflict (nombre) do nothing;

-- =====================================================================
-- Funciones de apoyo (quién es quién)
-- =====================================================================
create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol = 'admin' and p.activo);
$$;

-- Puede usar el sistema: cuenta activa y clave inicial ya cambiada.
create or replace function public.puede_usar() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfiles p where p.id = auth.uid() and p.activo and not p.debe_cambiar_clave);
$$;

-- =====================================================================
-- Seguridad por fila: sin políticas de escritura en perfiles, cursos y
-- alumnos (solo se escriben con las funciones de más abajo).
-- =====================================================================
alter table public.ajustes enable row level security;
alter table public.perfiles enable row level security;
alter table public.cursos enable row level security;
alter table public.alumnos enable row level security;
alter table public.evaluaciones enable row level security;
alter table public.semestres enable row level security;

drop policy if exists ajustes_leer on public.ajustes;
create policy ajustes_leer on public.ajustes for select to authenticated using (true);

drop policy if exists perfiles_leer on public.perfiles;
create policy perfiles_leer on public.perfiles for select to authenticated using (id = auth.uid() or public.es_admin());

drop policy if exists cursos_leer on public.cursos;
create policy cursos_leer on public.cursos for select to authenticated using (public.puede_usar());

drop policy if exists alumnos_leer on public.alumnos;
create policy alumnos_leer on public.alumnos for select to authenticated using (public.puede_usar());

-- Cada profesor ve y cambia sus evaluaciones; el administrador, todas.
drop policy if exists ev_leer on public.evaluaciones;
create policy ev_leer on public.evaluaciones for select to authenticated
  using (public.puede_usar() and (autor = auth.uid() or public.es_admin()));
drop policy if exists ev_crear on public.evaluaciones;
create policy ev_crear on public.evaluaciones for insert to authenticated
  with check (public.puede_usar() and autor = auth.uid());
drop policy if exists ev_cambiar on public.evaluaciones;
create policy ev_cambiar on public.evaluaciones for update to authenticated
  using (public.puede_usar() and (autor = auth.uid() or public.es_admin()))
  with check (public.puede_usar() and (autor = auth.uid() or public.es_admin()));
drop policy if exists ev_borrar on public.evaluaciones;
create policy ev_borrar on public.evaluaciones for delete to authenticated
  using (public.puede_usar() and (autor = auth.uid() or public.es_admin()));

-- Nadie anónimo toca las tablas; el ayudante solo usa vista_ayudante().
revoke all on public.ajustes, public.perfiles, public.cursos, public.alumnos, public.evaluaciones, public.semestres from anon;
revoke all on public.semestres from authenticated;
revoke insert, update, delete on public.ajustes, public.perfiles, public.cursos, public.alumnos from authenticated;
-- Permisos explícitos: el proyecto puede crearse sin «acceso automático a tablas nuevas».
grant usage on schema public to anon, authenticated;
grant select on public.ajustes, public.perfiles, public.cursos, public.alumnos to authenticated;
grant select, insert, update, delete on public.evaluaciones to authenticated;

-- Código del link: 10 caracteres al azar, generado aquí (la página no lo elige).
create or replace function public.nuevo_codigo() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  alf constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  b bytea; c text;
begin
  loop
    b := extensions.gen_random_bytes(10); c := '';
    for i in 0..9 loop c := c || substr(alf, 1 + (get_byte(b, i) % 31), 1); end loop;
    exit when not exists (select 1 from public.evaluaciones where codigo = c);
  end loop;
  return c;
end; $$;

-- Lo que la página no puede cambiar: autor, semestre, código y fecha de cambio.
create or replace function public.ev_proteger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.codigo := case when new.estado = 'publicada' then public.nuevo_codigo() end;
    new.semestre := public.semestre_actual();
    new.creado := now();
  else
    new.autor := old.autor; new.semestre := old.semestre; new.creado := old.creado;
    new.codigo := coalesce(old.codigo, case when new.estado = 'publicada' then public.nuevo_codigo() end);
  end if;
  new.actualizado := now();
  return new;
end; $$;
drop trigger if exists ev_tocar on public.evaluaciones;
drop trigger if exists ev_proteger on public.evaluaciones;
create trigger ev_proteger before insert or update on public.evaluaciones for each row execute function public.ev_proteger();
drop function if exists public.tocar_actualizado();

-- =====================================================================
-- Cuentas
-- =====================================================================
-- Crea la cuenta en el sistema de autenticación de Supabase (uso interno).
create or replace function public._crear_cuenta(p_usuario text, p_nombre text, p_clave text, p_rol text, p_cambiar boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := gen_random_uuid();
  v_usuario text := lower(trim(p_usuario));
  v_email text := v_usuario || '@' || (select dominio from public.ajustes where id = 1);
begin
  if v_usuario !~ '^[a-z0-9][a-z0-9._-]{1,40}$' then raise exception 'Usuario no válido: %', p_usuario; end if;
  if exists (select 1 from public.perfiles where usuario = v_usuario) then raise exception 'El usuario % ya existe', v_usuario; end if;
  if coalesce(length(p_clave), 0) < 4 then raise exception 'La clave es muy corta'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_clave, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', now(), now(), now());
  insert into public.perfiles (id, usuario, nombre, rol, debe_cambiar_clave) values (v_id, v_usuario, trim(p_nombre), p_rol, p_cambiar);
  return v_id;
end; $$;
revoke all on function public._crear_cuenta(text, text, text, text, boolean) from public, anon, authenticated;

-- Primer administrador: solo funciona si todavía no hay ninguno, y solo
-- desde el SQL Editor de Supabase. Ejemplo (cambia nombre y clave):
--   select public.primer_admin('admin.mat', 'Nombre Apellido', 'una-clave-larga-y-unica');
create or replace function public.primer_admin(p_usuario text, p_nombre text, p_clave text)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.perfiles where rol = 'admin') then raise exception 'Ya existe un administrador'; end if;
  if length(p_clave) < 10 then raise exception 'Usa una clave de al menos 10 caracteres'; end if;
  return public._crear_cuenta(p_usuario, p_nombre, p_clave, 'admin', false);
end; $$;
revoke all on function public.primer_admin(text, text, text) from public, anon, authenticated;

-- Mi perfil (para la página).
create or replace function public.mi_perfil()
returns table (usuario text, nombre text, rol text, debe_cambiar_clave boolean, activo boolean, semestre text, minutos_antes int)
language sql stable security definer set search_path = '' as $$
  select p.usuario, p.nombre, p.rol, p.debe_cambiar_clave, p.activo, a.semestre, a.minutos_antes
  from public.perfiles p cross join public.ajustes a where p.id = auth.uid() and a.id = 1;
$$;

-- Registra el ingreso (lo usa el panel del administrador para ver quién ya entró).
create or replace function public.registrar_acceso() returns void
language sql security definer set search_path = '' as $$
  update public.perfiles set ultimo_acceso = now() where id = auth.uid();
$$;

-- Cambio de clave del propio usuario (obligatorio en el primer ingreso).
create or replace function public.cambiar_clave(p_nueva text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_usuario text;
begin
  select usuario into v_usuario from public.perfiles where id = auth.uid() and activo;
  if v_usuario is null then raise exception 'Sesión no válida'; end if;
  if length(coalesce(p_nueva, '')) < 8 then raise exception 'La clave nueva debe tener al menos 8 caracteres'; end if;
  if lower(p_nueva) = v_usuario then raise exception 'La clave no puede ser igual al usuario'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_nueva, extensions.gen_salt('bf')), updated_at = now() where id = auth.uid();
  update public.perfiles set debe_cambiar_clave = false where id = auth.uid();
end; $$;

-- ---------- administración de cuentas ----------
create or replace function public.admin_crear_profesor(p_usuario text, p_nombre text, p_clave text)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_admin() then raise exception 'Solo el administrador puede crear cuentas'; end if;
  return public._crear_cuenta(p_usuario, p_nombre, p_clave, 'profesor', true);
end; $$;

create or replace function public.admin_restablecer_clave(p_usuario text, p_clave text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.es_admin() then raise exception 'Solo el administrador puede restablecer claves'; end if;
  select id into v_id from public.perfiles where usuario = lower(trim(p_usuario));
  if v_id is null then raise exception 'No existe el usuario %', p_usuario; end if;
  if v_id = auth.uid() then raise exception 'Para tu propia cuenta usa «Cambiar clave»'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_clave, extensions.gen_salt('bf')), updated_at = now() where id = v_id;
  update public.perfiles set debe_cambiar_clave = true where id = v_id;
end; $$;

create or replace function public.admin_activar(p_usuario text, p_activo boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_admin() then raise exception 'Solo el administrador puede hacer esto'; end if;
  update public.perfiles set activo = p_activo where usuario = lower(trim(p_usuario)) and id <> auth.uid();
end; $$;

-- Elimina la cuenta de un profesor, con sus evaluaciones (para cuentas de prueba).
create or replace function public.admin_eliminar_cuenta(p_usuario text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_rol text; v_ev int;
begin
  if not public.es_admin() then raise exception 'Solo el administrador puede eliminar cuentas'; end if;
  select id, rol into v_id, v_rol from public.perfiles where usuario = lower(trim(p_usuario));
  if v_id is null then raise exception 'No existe el usuario %', p_usuario; end if;
  if v_id = auth.uid() or v_rol = 'admin' then raise exception 'La cuenta de administración no se puede eliminar'; end if;
  select count(*) into v_ev from public.evaluaciones where autor = v_id;
  delete from auth.users where id = v_id;   -- se lleva el perfil y sus evaluaciones
  return jsonb_build_object('evaluaciones', v_ev);
end; $$;

create or replace function public.admin_semestre(p_semestre text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_admin() then raise exception 'Solo el administrador puede hacer esto'; end if;
  p_semestre := upper(regexp_replace(trim(coalesce(p_semestre, '')), '\s+', ' ', 'g'));
  if p_semestre !~ '^\d{4}-[12]( [A-Z]{2,10})?$' then raise exception 'Escribe el semestre como 2027-1, 2027-2 o 2026-2 PAE'; end if;
  insert into public.semestres (nombre) values (p_semestre) on conflict (nombre) do nothing;
  update public.ajustes set semestre = p_semestre where id = 1;
end; $$;

-- Todos los semestres guardados, con lo que tiene cada uno.
create or replace function public.admin_semestres() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_sem text := (select semestre from public.ajustes where id = 1);
begin
  if not public.es_admin() then raise exception 'Solo el administrador puede ver esto'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('nombre', s.nombre, 'actual', s.nombre = v_sem, 'creado', s.creado,
      'cursos', (select count(*) from public.cursos c where c.semestre = s.nombre),
      'alumnos', (select count(*) from public.alumnos a where a.semestre = s.nombre and a.activo),
      'evaluaciones', (select count(*) from public.evaluaciones e where e.semestre = s.nombre))
      order by s.nombre = v_sem desc, s.creado desc)
    from (select nombre, creado from public.semestres
          union select v_sem, now() where not exists (select 1 from public.semestres where nombre = v_sem)) s), '[]'::jsonb);
end; $$;

-- Elimina un semestre que no sea el actual, con sus listas y evaluaciones.
create or replace function public.admin_eliminar_semestre(p_semestre text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_ev int; v_al int; v_cu int;
begin
  if not public.es_admin() then raise exception 'Solo el administrador puede hacer esto'; end if;
  if p_semestre = (select semestre from public.ajustes where id = 1) then
    raise exception 'No se puede eliminar el semestre actual: cambia a otro primero';
  end if;
  delete from public.evaluaciones where semestre = p_semestre; get diagnostics v_ev = row_count;
  delete from public.alumnos where semestre = p_semestre; get diagnostics v_al = row_count;
  delete from public.cursos where semestre = p_semestre; get diagnostics v_cu = row_count;
  delete from public.semestres where nombre = p_semestre;
  return jsonb_build_object('evaluaciones', v_ev, 'alumnos', v_al, 'cursos', v_cu);
end; $$;

-- ---------- listas de curso ----------
-- p_alumnos: [{ "id": "<uuid de un alumno que ya estaba>" o nada, "nombre": "...",
--   "apellidos": ["..",".."], "rol": "..." o null, "paralelo": "200", "clave": "..." }]
-- El panel compara la lista nueva con la cargada y manda el id de cada alumno
-- que ya estaba: así conserva su ficha (y su puesto en las evaluaciones) aunque
-- cambie de paralelo o se escriba distinto su nombre. Sin id, se busca por clave.
-- Las listas se pueden actualizar todas las veces que haga falta (retiros,
-- botón de pánico, cambios de paralelo). Quienes ya no vienen quedan inactivos:
-- no se borran, para que las evaluaciones antiguas sigan mostrando sus nombres.
-- p_forzar se mantiene por compatibilidad; ya no se usa.
create or replace function public.admin_cargar_curso(p_codigo text, p_alumnos jsonb, p_forzar boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_sem text := (select semestre from public.ajustes where id = 1);
  v_cod text := upper(trim(p_codigo));
  v_nuevos int; v_total int; v_bajas int; v_cambios int; v_reingresos int;
begin
  if not public.es_admin() then raise exception 'Solo el administrador puede cargar listas'; end if;
  if v_cod !~ '^[A-Z]{2,4}[0-9]{2,6}$' then raise exception 'Código de curso no válido: %', p_codigo; end if;
  if jsonb_typeof(p_alumnos) <> 'array' or jsonb_array_length(p_alumnos) = 0 then raise exception 'La lista está vacía'; end if;
  insert into public.cursos (semestre, codigo, cargas) values (v_sem, v_cod, 1)
    on conflict (semestre, codigo) do update set cargas = public.cursos.cargas + 1, actualizado = now();

  drop table if exists pg_temp._nueva;
  create temp table _nueva on commit drop as
    select t.n,
           (select a.id from public.alumnos a where a.semestre = v_sem and a.curso = v_cod and a.id::text = t.e ->> 'id') as id,
           coalesce(trim(t.e ->> 'clave'), '') as clave,
           trim(t.e ->> 'nombre') as nombre,
           coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(t.e -> 'apellidos') = 'array' then t.e -> 'apellidos' else '[]'::jsonb end)), '{}') as apellidos,
           nullif(trim(t.e ->> 'rol'), '') as rol,
           trim(t.e ->> 'paralelo') as paralelo,
           false as nuevo
    from jsonb_array_elements(p_alumnos) with ordinality as t(e, n)
    where coalesce(trim(t.e ->> 'nombre'), '') <> '' and coalesce(trim(t.e ->> 'paralelo'), '') <> '';
  if not exists (select 1 from pg_temp._nueva) then raise exception 'La lista no trae alumnos con nombre y paralelo'; end if;
  if exists (select 1 from pg_temp._nueva where paralelo !~ '^[0-9A-Za-z]{1,6}$' or length(nombre) > 200 or nombre ~ '[<>@]') then
    raise exception 'La lista trae un paralelo o un nombre que no es válido. Revísala y cárgala de nuevo.' using errcode = 'P0001';
  end if;

  -- Sin id: el alumno con la misma clave (misma forma de reconocerlo que antes).
  update pg_temp._nueva n set id = a.id from public.alumnos a
    where n.id is null and n.clave <> '' and a.semestre = v_sem and a.curso = v_cod and a.clave = n.clave;
  -- Un mismo alumno no puede quedar dos veces: se queda con la primera fila.
  update pg_temp._nueva n set id = null
    where n.id is not null and exists (select 1 from pg_temp._nueva m where m.id = n.id and m.n < n.n);
  update pg_temp._nueva set id = gen_random_uuid(), nuevo = true where id is null;
  update pg_temp._nueva set clave = 'id:' || id::text where nuevo and clave = '';
  update pg_temp._nueva n set clave = n.clave || '#' || left(n.id::text, 8)
    where n.nuevo and (exists (select 1 from public.alumnos a where a.semestre = v_sem and a.curso = v_cod and a.clave = n.clave)
                       or exists (select 1 from pg_temp._nueva m where m.nuevo and m.clave = n.clave and m.n < n.n));

  select count(*), count(*) filter (where nuevo) into v_total, v_nuevos from pg_temp._nueva;
  select count(*) filter (where a.activo and a.paralelo <> n.paralelo), count(*) filter (where not a.activo)
    into v_cambios, v_reingresos
    from pg_temp._nueva n join public.alumnos a on a.id = n.id where not n.nuevo;

  insert into public.alumnos (id, semestre, curso, paralelo, nombre, apellidos, rol, clave, activo)
    select n.id, v_sem, v_cod, n.paralelo, n.nombre, n.apellidos, n.rol, n.clave, true from pg_temp._nueva n where n.nuevo;
  update public.alumnos a set paralelo = n.paralelo, nombre = n.nombre, apellidos = n.apellidos, rol = coalesce(n.rol, a.rol), activo = true
    from pg_temp._nueva n where a.id = n.id and not n.nuevo;
  update public.alumnos a set activo = false
    where a.semestre = v_sem and a.curso = v_cod and a.activo and not exists (select 1 from pg_temp._nueva n where n.id = a.id);
  get diagnostics v_bajas = row_count;

  return jsonb_build_object('curso', v_cod, 'semestre', v_sem, 'total', v_total, 'nuevos', v_nuevos, 'bajas', v_bajas,
    'cambios', v_cambios, 'reingresos', v_reingresos);
end; $$;

-- Resumen para el administrador: profesores y cursos.
create or replace function public.admin_resumen() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_sem text := (select semestre from public.ajustes where id = 1);
begin
  if not public.es_admin() then raise exception 'Solo el administrador puede ver esto'; end if;
  return jsonb_build_object(
    'semestre', v_sem,
    'profesores', coalesce((select jsonb_agg(jsonb_build_object('usuario', p.usuario, 'nombre', p.nombre, 'rol', p.rol,
        'pendiente', p.debe_cambiar_clave, 'activo', p.activo, 'ultimo', p.ultimo_acceso,
        'evaluaciones', (select count(*) from public.evaluaciones e where e.autor = p.id)) order by p.nombre) from public.perfiles p), '[]'::jsonb),
    'cursos', coalesce((select jsonb_agg(jsonb_build_object('codigo', c.codigo, 'cargas', c.cargas, 'actualizado', c.actualizado,
        'alumnos', (select count(*) from public.alumnos a where a.semestre = c.semestre and a.curso = c.codigo and a.activo),
        'paralelos', (select jsonb_object_agg(paralelo, n) from (select paralelo, count(*) n from public.alumnos a
                       where a.semestre = c.semestre and a.curso = c.codigo and a.activo group by paralelo) q)) order by c.codigo)
      from public.cursos c where c.semestre = v_sem), '[]'::jsonb));
end; $$;

-- =====================================================================
-- Para el asistente del profesor
-- =====================================================================
-- Cursos del semestre con la cantidad de alumnos por paralelo.
create or replace function public.resumen_cursos()
returns table (codigo text, paralelo text, n int)
language sql stable security definer set search_path = '' as $$
  select a.curso, a.paralelo, count(*)::int from public.alumnos a
  where public.puede_usar() and a.activo and a.semestre = (select semestre from public.ajustes where id = 1)
  group by a.curso, a.paralelo order by a.curso, a.paralelo;
$$;

-- Repartos de evaluaciones publicadas (de cualquier profesor) que comparten
-- algún curso: sirven para no repetir vecinos. Entrega solo qué alumno
-- quedó en qué puesto; nada de marcas ni del autor.
drop function if exists public.historial_repartos(text[], uuid);
create function public.historial_repartos(p_cursos text[], p_excluir uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(e.datos -> 'resultado'), '[]'::jsonb) from public.evaluaciones e
  where public.puede_usar() and e.estado = 'publicada' and jsonb_typeof(e.datos -> 'resultado') = 'object'
    and e.semestre = (select semestre from public.ajustes where id = 1)
    and (p_excluir is null or e.id <> p_excluir)
    and exists (select 1 from jsonb_object_keys(e.datos -> 'cursos') as c(k) where k = any (p_cursos)
                and jsonb_array_length(e.datos -> 'cursos' -> k) > 0);
$$;

-- =====================================================================
-- Link del ayudante (público, por código)
-- =====================================================================
create or replace function public.vista_ayudante(p_codigo text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_cod text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'));
  e public.evaluaciones;
  a public.ajustes;
  v_ahora timestamptz := now();
  v_abre timestamptz;
  v_vence timestamptz;
  v_por jsonb;
begin
  if length(v_cod) < 6 then return null; end if;
  select * into a from public.ajustes where id = 1;
  select * into e from public.evaluaciones where codigo = v_cod and estado = 'publicada' and jsonb_typeof(datos -> 'resultado') = 'object';
  if not found or e.fecha is null then return null; end if;

  v_vence := ((e.fecha + 2)::timestamp) at time zone a.zona;              -- fin del día siguiente
  if e.fecha is not null and v_ahora >= v_vence then
    return jsonb_build_object('expirada', true, 'nombre', e.nombre, 'fecha', e.fecha);
  end if;
  v_abre := ((e.fecha + coalesce(e.hora_inicio, '00:00'::time))::timestamp at time zone a.zona) - make_interval(mins => a.minutos_antes);
  if e.fecha is not null and v_ahora < v_abre then
    return jsonb_build_object('antes', true, 'abre', v_abre, 'ahora', v_ahora, 'nombre', e.nombre,
      'fecha', e.fecha, 'horaInicio', to_char(e.hora_inicio, 'HH24:MI'));
  end if;

  -- Fichas de los alumnos que aparecen en la evaluación (solo nombre, curso y paralelo).
  select coalesce(jsonb_object_agg(al.id::text, jsonb_build_object('nombre', al.nombre, 'apellidos', to_jsonb(al.apellidos),
           'curso', al.curso, 'paralelo', al.paralelo)), '{}'::jsonb)
    into v_por
  from public.alumnos al
  where al.activo and al.id::text in (
    select kv.value from jsonb_array_elements(e.datos -> 'resultado' -> 'salas') as t(s), jsonb_each_text(t.s -> 'asignacion') as kv(key, value)
    union select jsonb_array_elements_text(coalesce(e.datos -> 'excluidos', '[]'::jsonb)));

  return jsonb_build_object(
    'codigo', e.codigo, 'nombre', e.nombre, 'fecha', e.fecha,
    'horaInicio', to_char(e.hora_inicio, 'HH24:MI'), 'horaTermino', to_char(e.hora_termino, 'HH24:MI'),
    'actualizado', e.actualizado, 'ahora', v_ahora,
    'salas', (select coalesce(jsonb_agg(jsonb_build_object(
        'codigo', s ->> 'codigo',
        'presentes', public._presentes(e.id, e.datos, s ->> 'codigo'),
        'conteo', (select jsonb_build_object('marcados', c.marcados, 'contados', c.contados, 'hora', c.hora) from public.conteos c where c.evaluacion = e.id and c.sala = s ->> 'codigo'),
        'opciones', (select o.o -> 'opciones' from jsonb_array_elements(coalesce(e.datos -> 'salas', '[]'::jsonb)) as o(o) where o.o ->> 'codigo' = s ->> 'codigo' limit 1),
        'puestos', (select coalesce(jsonb_object_agg(p.key, v_por -> p.value), '{}'::jsonb)
                    from jsonb_each_text(s -> 'asignacion') p where v_por ? p.value))
        order by i), '[]'::jsonb)
      from jsonb_array_elements(e.datos -> 'resultado' -> 'salas') with ordinality as t(s, i)),
    'aparte', (select coalesce(jsonb_agg(v_por -> x), '[]'::jsonb)
      from jsonb_array_elements_text(coalesce(e.datos -> 'excluidos', '[]'::jsonb)) as y(x) where v_por ? x));
end; $$;


-- =====================================================================
-- Asistencia y conteo de certámenes (desde el teléfono del ayudante)
-- =====================================================================
-- Se marca por alumno (no por silla): si el profesor cambia a alguien de
-- puesto, su asistencia lo sigue. Solo se escribe con el código del link y
-- dentro del mismo horario en que el link está abierto.
create table if not exists public.asistencia (
  evaluacion uuid not null references public.evaluaciones (id) on delete cascade,
  alumno uuid not null,
  sala text not null,
  marcado timestamptz not null default now(),
  primary key (evaluacion, alumno)
);
create table if not exists public.conteos (
  evaluacion uuid not null references public.evaluaciones (id) on delete cascade,
  sala text not null,
  marcados int not null,                  -- presentes marcados al confirmar
  contados int not null,                  -- certámenes que contó el ayudante
  hora timestamptz not null default now(),
  primary key (evaluacion, sala)
);
alter table public.asistencia enable row level security;
alter table public.conteos enable row level security;
revoke all on public.asistencia, public.conteos from anon, authenticated;

-- Evaluación publicada cuyo link está abierto ahora (uso interno).
create or replace function public._ev_abierta(p_codigo text) returns public.evaluaciones
language plpgsql stable security definer set search_path = '' as $$
declare
  v_cod text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'));
  e public.evaluaciones;
  a public.ajustes;
begin
  select * into a from public.ajustes where id = 1;
  select * into e from public.evaluaciones where codigo = v_cod and estado = 'publicada' and jsonb_typeof(datos -> 'resultado') = 'object';
  if not found or e.fecha is null or length(v_cod) < 6 then raise exception 'No hay ninguna evaluación publicada con ese código.' using errcode = 'P0002'; end if;
  if now() >= ((e.fecha + 2)::timestamp) at time zone a.zona
     or now() < ((e.fecha + coalesce(e.hora_inicio, '00:00'::time))::timestamp at time zone a.zona) - make_interval(mins => a.minutos_antes) then
    raise exception 'El link no está abierto en este momento.' using errcode = 'P0001';
  end if;
  return e;
end; $$;

-- Puestos (de una sala) cuyos alumnos están marcados presentes (uso interno).
create or replace function public._presentes(p_ev uuid, p_datos jsonb, p_sala text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(kv.key order by kv.key), '[]'::jsonb)
  from jsonb_array_elements(p_datos -> 'resultado' -> 'salas') as t(s), jsonb_each_text(t.s -> 'asignacion') as kv(key, value)
  where t.s ->> 'codigo' = p_sala
    and exists (select 1 from public.asistencia x where x.evaluacion = p_ev and x.alumno::text = kv.value);
$$;

create or replace function public.ayudante_marcar(p_codigo text, p_sala text, p_pid text, p_presente boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare e public.evaluaciones; v_al text;
begin
  e := public._ev_abierta(p_codigo);
  select t.s -> 'asignacion' ->> p_pid into v_al
    from jsonb_array_elements(e.datos -> 'resultado' -> 'salas') as t(s) where t.s ->> 'codigo' = p_sala limit 1;
  if v_al is null then raise exception 'Ese puesto ya no tiene alumno: el profesor cambió la distribución.' using errcode = 'P0001'; end if;
  if p_presente then
    insert into public.asistencia (evaluacion, alumno, sala) values (e.id, v_al::uuid, p_sala)
      on conflict (evaluacion, alumno) do update set sala = excluded.sala, marcado = now();
  else
    delete from public.asistencia where evaluacion = e.id and alumno = v_al::uuid;
  end if;
  return public._presentes(e.id, e.datos, p_sala);
end; $$;

create or replace function public.ayudante_confirmar(p_codigo text, p_sala text, p_contados int) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare e public.evaluaciones; v_m int; c public.conteos;
begin
  e := public._ev_abierta(p_codigo);
  if p_contados is null or p_contados < 0 or p_contados > 2000 then raise exception 'Cantidad no válida.' using errcode = 'P0001'; end if;
  if not exists (select 1 from jsonb_array_elements(e.datos -> 'resultado' -> 'salas') as t(s) where t.s ->> 'codigo' = p_sala) then
    raise exception 'Esa sala no está en la evaluación.' using errcode = 'P0001';
  end if;
  v_m := jsonb_array_length(public._presentes(e.id, e.datos, p_sala));
  insert into public.conteos (evaluacion, sala, marcados, contados) values (e.id, p_sala, v_m, p_contados)
    on conflict (evaluacion, sala) do update set marcados = excluded.marcados, contados = excluded.contados, hora = now()
    returning * into c;
  return jsonb_build_object('marcados', c.marcados, 'contados', c.contados, 'hora', c.hora);
end; $$;

-- Para el profesor: quiénes estuvieron presentes y qué contó cada sala.
create or replace function public.asistencia_evaluacion(p_ev uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.puede_usar() then raise exception 'Sin permiso.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'presentes', (select coalesce(jsonb_agg(x.alumno::text), '[]'::jsonb) from public.asistencia x where x.evaluacion = p_ev),
    'salas', (select coalesce(jsonb_object_agg(c.sala, jsonb_build_object('marcados', c.marcados, 'contados', c.contados, 'hora', c.hora)), '{}'::jsonb)
              from public.conteos c where c.evaluacion = p_ev));
end; $$;

-- =====================================================================
-- Problemáticos (registro de los profesores, entre semestres)
-- =====================================================================
-- clave: «r:<rol sin dígito verificador>» o, si el alumno no tiene rol,
-- «n:<nombre normalizado>». Eliminar un semestre no borra este registro.
create table if not exists public.problematicos (
  clave text primary key,
  marcado_por uuid references public.perfiles (id) on delete set null,
  marcado timestamptz not null default now()
);
alter table public.problematicos add column if not exists nombre text;   -- como se veía al marcarlo (para el panel de administración)
alter table public.problematicos enable row level security;
revoke all on public.problematicos from anon, authenticated;

-- Marcas de una lista de alumnos, con quién marcó y cuándo.
create or replace function public.problematicos_de(p_claves text[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.puede_usar() then raise exception 'Sin permiso.' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('clave', x.clave, 'por', coalesce(p.nombre, 'Un profesor'), 'fecha', x.marcado)), '[]'::jsonb)
          from public.problematicos x left join public.perfiles p on p.id = x.marcado_por
          where x.clave = any (p_claves));
end; $$;

drop function if exists public.marcar_problematico(text, boolean);
create or replace function public.marcar_problematico(p_clave text, p_marcar boolean, p_nombre text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_clave text := trim(coalesce(p_clave, ''));
        v_nombre text := nullif(left(trim(coalesce(p_nombre, '')), 200), '');
begin
  if not public.puede_usar() then raise exception 'Sin permiso.' using errcode = '42501'; end if;
  if v_clave !~ '^(r|n):.{2,200}$' then raise exception 'Alumno no válido.' using errcode = 'P0001'; end if;
  if p_marcar then
    insert into public.problematicos (clave, marcado_por, nombre) values (v_clave, auth.uid(), v_nombre)
      on conflict (clave) do update set marcado_por = excluded.marcado_por, marcado = now(),
        nombre = coalesce(excluded.nombre, public.problematicos.nombre);
    return (select jsonb_build_object('por', coalesce(p.nombre, 'Un profesor'), 'fecha', now()) from public.perfiles p where p.id = auth.uid());
  end if;
  delete from public.problematicos where clave = v_clave;
  return null;
end; $$;

-- Panel de administración: todos los problemáticos, con nombre, rol, quién marcó y cuándo.
-- Si la marca no guardó el nombre, se busca en las listas (el semestre más reciente primero).
create or replace function public.admin_problematicos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.es_admin() then raise exception 'Solo el administrador puede ver esto'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'clave', x.clave,
      'rol', case when x.clave like 'r:%' then substr(x.clave, 3) end,
      'nombre', coalesce(x.nombre,
        case when x.clave like 'r:%' then (select a.nombre from public.alumnos a
          where a.rol is not null and left(regexp_replace(upper(a.rol), '[^0-9K]', '', 'g'), length(x.clave) - 2) = substr(x.clave, 3)
          order by a.semestre desc limit 1) end,
        substr(x.clave, 3)),
      'cursos', (select coalesce(jsonb_agg(distinct a.curso), '[]'::jsonb) from public.alumnos a
          where a.activo and a.semestre = (select semestre from public.ajustes where id = 1)
            and ((x.clave like 'r:%' and a.rol is not null and left(regexp_replace(upper(a.rol), '[^0-9K]', '', 'g'), length(x.clave) - 2) = substr(x.clave, 3))
              or (x.clave like 'n:%' and x.nombre is not null and a.nombre = x.nombre))),
      'por', coalesce(p.nombre, 'Un profesor (cuenta eliminada)'),
      'usuario', p.usuario,
      'fecha', x.marcado) order by x.marcado desc), '[]'::jsonb)
    from public.problematicos x left join public.perfiles p on p.id = x.marcado_por);
end; $$;

create or replace function public.admin_quitar_problematico(p_clave text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_admin() then raise exception 'Solo el administrador puede hacer esto'; end if;
  delete from public.problematicos where clave = p_clave;
end; $$;

-- =====================================================================
-- Permisos de las funciones (Supabase deja ejecutar todo por defecto)
-- =====================================================================
revoke all on function public.semestre_actual() from public, anon;
grant execute on function public.semestre_actual() to authenticated;
revoke all on function public.es_admin(), public.puede_usar(), public.mi_perfil(), public.registrar_acceso(),
  public.cambiar_clave(text), public.admin_crear_profesor(text, text, text), public.admin_restablecer_clave(text, text),
  public.admin_activar(text, boolean), public.admin_semestre(text), public.admin_cargar_curso(text, jsonb, boolean),
  public.admin_semestres(), public.admin_eliminar_semestre(text), public.admin_eliminar_cuenta(text),
  public.admin_resumen(), public.resumen_cursos(), public.historial_repartos(text[], uuid), public.nuevo_codigo(), public.ev_proteger()
  from public, anon;
grant execute on function public.es_admin(), public.puede_usar(), public.mi_perfil(), public.registrar_acceso(),
  public.cambiar_clave(text), public.admin_crear_profesor(text, text, text), public.admin_restablecer_clave(text, text),
  public.admin_activar(text, boolean), public.admin_semestre(text), public.admin_cargar_curso(text, jsonb, boolean),
  public.admin_semestres(), public.admin_eliminar_semestre(text), public.admin_eliminar_cuenta(text),
  public.admin_resumen(), public.resumen_cursos(), public.historial_repartos(text[], uuid)
  to authenticated;
revoke all on function public.vista_ayudante(text) from public;
revoke all on function public._ev_abierta(text), public._presentes(uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.asistencia_evaluacion(uuid), public.ayudante_marcar(text, text, text, boolean), public.ayudante_confirmar(text, text, int) from public, anon;
grant execute on function public.asistencia_evaluacion(uuid) to authenticated;
grant execute on function public.ayudante_marcar(text, text, text, boolean), public.ayudante_confirmar(text, text, int) to anon, authenticated;
grant execute on function public.vista_ayudante(text) to anon, authenticated;
revoke all on function public.problematicos_de(text[]), public.marcar_problematico(text, boolean, text),
  public.admin_problematicos(), public.admin_quitar_problematico(text) from public, anon;
grant execute on function public.problematicos_de(text[]), public.marcar_problematico(text, boolean, text),
  public.admin_problematicos(), public.admin_quitar_problematico(text) to authenticated;
