# Puesta en línea · paso a paso

Unos 40 minutos. Necesitas tu correo personal y el celular (para la verificación en dos pasos).
Nada de esto cuesta dinero: GitHub Pages y el plan gratuito de Supabase alcanzan de sobra para el departamento.

> Las claves de las cuentas las escribes **tú**. No se las pases a nadie, ni las pegues en un chat.

---

## 1. Supabase (la base de datos)

1. Entra a **supabase.com** → *Start your project* → crea la cuenta con tu correo personal.
2. Activa la verificación en dos pasos: avatar (arriba a la derecha) → *Account preferences* → *Multi-factor authentication* → *Add* (con Google Authenticator, Microsoft Authenticator o similar).
3. *New project*:
   - **Name:** `salas-usm`
   - **Database password:** una clave larga. Guárdala en tu gestor de claves (casi nunca se usa).
   - **Region:** *South America (São Paulo)*, la más cercana.
4. Cuando el proyecto esté listo, abre **SQL Editor** (menú izquierdo) → *New query*. Pega **todo** el contenido de `supabase/esquema.sql` y presiona **Run**. Debe decir *Success. No rows returned*.
5. En la misma ventana, borra todo y crea la cuenta de administración. Cambia el nombre y usa una clave larga y única (mínimo 10 caracteres, mejor una frase):
   ```sql
   select public.primer_admin('admin.mat', 'Coordinación docente', 'AQUÍ-TU-CLAVE-LARGA');
   ```
   Después **borra esa consulta** del editor, para que la clave no quede guardada ahí. Esta función solo sirve una vez: si ya existe un administrador, se niega.
6. Cierra el registro abierto: **Authentication** → *Sign In / Providers* (o *Settings*) → desactiva **Allow new users to sign up**. Así solo existen las cuentas que crea el administrador.
7. Copia los datos de conexión: **Project Settings** → **API Keys**:
   - la **Publishable key** (empieza con `sb_publishable_`). **Nunca** una *secret key* (`sb_secret_`).
   - la dirección del proyecto es `https://<id-del-proyecto>.supabase.co` (el id aparece en la barra de direcciones del panel).
   Las claves antiguas *anon* se retiran en 2027; usa la publicable.

## 2. Conectar la página

Abre `js/config.js` y pega esos dos datos:

```js
window.SALAS_CONFIG = {
  url: 'https://abcdefghijkl.supabase.co',
  clave: 'sb_publishable_...',
  dominio: 'salas.invalid'
};
```

La clave publicable es pública a propósito: la protegen las reglas de la base, no el secreto. Con `config.js` vacío, todo vuelve al modo de prueba.

## 3. GitHub Pages (la página web)

1. Crea la cuenta en **github.com** con tu correo personal y activa la verificación en dos pasos (*Settings* → *Password and authentication*).
2. *New repository* → nombre `salas-usm` → **Public** → *Create*.
3. *Add file* → *Upload files* y arrastra **el contenido** de la carpeta del proyecto: `index.html`, `profesor.html`, `ayudante.html`, `catalogo-salas.html`, `prueba-sorteo.html`, `README.md` y las carpetas `css`, `js` y `supabase`.
   **No subas** la carpeta `.claude` ni ningún Excel con alumnos. El repositorio no contiene datos de alumnos: esos viven solo en Supabase.
4. *Settings* → *Pages* → *Source: Deploy from a branch* → *main* / *(root)* → *Save*. En un par de minutos queda en
   `https://TU-USUARIO.github.io/salas-usm/profesor.html`.

Links que vas a repartir:

| Para | Link |
|---|---|
| Profesores | `https://TU-USUARIO.github.io/salas-usm/` |
| Administración | la misma página, con *Acceso a administración* bajo el formulario (o directo: `https://TU-USUARIO.github.io/salas-usm/#admin`) |
| Ayudantes | los genera cada evaluación al publicarla |

## 4. Primera carga (administración)

1. Entra a la página y, bajo el formulario, pulsa *Acceso a administración*; usa `admin.mat`.
2. **Semestre:** revisa que diga el semestre correcto (por ejemplo `2027-1`).
3. **Listas de curso:** arrastra los Excel de inscritos (uno por curso). Revisa cada tarjeta: curso, cantidad por paralelo y avisos. Luego *Cargar*.
4. **Profesores:** sube un Excel con nombre y apellidos (o escríbelos, uno por línea), revisa los usuarios y *Crear cuentas*. Copia la tabla de usuarios y claves iniciales y entrégala a cada profesor. Al entrar por primera vez, cada uno elige su clave.

## Cosas que conviene saber

- **Pausa por inactividad:** el plan gratuito de Supabase pausa el proyecto si pasa **una semana sin uso**. Para evitarlo, una tarea automática de GitHub (`.github/workflows/mantener-activa.yml`) la consulta dos veces al día, también en vacaciones. Se ve en la pestaña *Actions* del repositorio, y ahí se puede probar con *Run workflow*. Si la base no responde, la tarea falla y GitHub avisa por correo. Si alguna vez quedara en pausa, se reactiva desde el panel de Supabase (*Restore project*) y no se pierde nada.
- **Clave olvidada de un profesor:** *Profesores* → *Restablecer clave*. Vuelve a ser la inicial (`n.apellido`) y se le pide cambiarla al entrar.
- **Clave olvidada del administrador:** en el SQL Editor de Supabase:
  ```sql
  update auth.users set encrypted_password = extensions.crypt('NUEVA-CLAVE-LARGA', extensions.gen_salt('bf'))
  where email = 'admin.mat@salas.invalid';
  ```
  (y luego borra la consulta del editor).
- **Qué se guarda:** nombre, apellidos, rol USM y paralelo de cada alumno, por semestre. Nunca el RUT. Las claves se guardan cifradas (bcrypt): ni el administrador puede leerlas.
- **Probar sin internet:** con `js/config.js` vacío, todo funciona en modo de prueba en el navegador.
