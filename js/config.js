/* =====================================================================
   Conexión con la base de datos en línea (Supabase).

   Mientras «url» y «clave» estén vacíos, el sistema funciona en modo de
   prueba: alumnos ficticios y evaluaciones guardadas solo en este
   navegador.

   Para conectarlo: en Supabase, Project Settings → API, copia
   «Project URL» y la clave «anon / public» (o «publishable»).
   Esa clave es pública a propósito: lo que protege los datos son las
   reglas de la base (supabase/esquema.sql). NUNCA pongas aquí la clave
   «service_role» / «secret».
   ===================================================================== */
window.SALAS_CONFIG = {
  url: 'https://rydatlecypghoumbxkoj.supabase.co',
  clave: 'sb_publishable_yfyU0bbbVEX-K9SLjQGXvA__gKI035Y',   // clave publicable
  dominio: 'salas.invalid'   // igual que «dominio» en la tabla ajustes; no cambiar
};
