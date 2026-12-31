# Distribución de salas · Departamento de Matemática USM, Campus Vitacura

Reparte a los alumnos en las salas para cada evaluación y entrega a los ayudantes la distribución en vivo.
Hecho por Nicolás Soto.

## Los dos links

| Para | Link | Qué hace |
|---|---|---|
| Profesores y administración | **salasmat.github.io** | Entrada con usuario y clave. Cada cuenta llega a su página: los profesores al asistente, la administración a su panel. |
| Ayudantes | **salasmat.github.io/ayudantes** | Se escribe el código de la evaluación. El link directo `salasmat.github.io/#CODIGO` abre la evaluación sin escribir nada. |

Al publicar una evaluación, el profesor ve el **código**, el **link directo** y un botón para copiar un mensaje listo para los ayudantes con ambos.

## Cómo funciona

- **Administración** (en `profesor.html`, con *Acceso a administración* bajo el formulario de entrada, o directo en `/#admin`): carga las listas de curso desde Excel o pegándolas (un archivo por curso, un libro con varias hojas o una hoja con varios cursos; columnas en cualquier orden), las actualiza cuantas veces haga falta mostrando antes quién entra, quién sale y quién cambia de paralelo, crea las cuentas de los profesores (usuario y clave inicial `n.apellido`, que deben cambiar al entrar), muestra los **problemáticos** (nombre, rol, profesor que lo marcó y fecha, con «Quitar marca») y maneja los **semestres**.
- **Semestres:** cada uno guarda sus listas y sus evaluaciones. Los profesores trabajan en el semestre actual; los demás quedan guardados y se puede volver a ellos. Un semestre se elimina solo desde el panel, sin poder hacerlo con el actual y escribiendo su nombre para confirmar. Nombres válidos: `2027-1`, `2027-2`, o con un programa aparte, como `2026-2 PAE`.
- **Profesores** (`profesor.html`): asistente en seis pasos (Evaluación, Cursos, Salas, Mezcla, Alumnos, Resultado). La separación de cada sala la decide el sistema según cuántos alumnos rinden (fila y silla por medio; las columnas de la pared, solo si hacen falta), siempre en columnas rectas, primero las del pasillo, y con cada columna de un mismo curso mientras se pueda (las pruebas se pasan hacia atrás), con ajustes avanzados para hacerlo a mano; si no alcanzan los puestos separados, un aviso con «Entendido». Las reglas de mezcla se aplican siempre y no se muestran. Lista del curso en PDF y Excel, una página u hoja por paralelo con la sala de cada alumno (sin puestos) y un resumen por sala. Plano PDF para firmar (nombre y línea de firma en cada puesto). Marcas por alumno: problemático (guardado por rol para todos los cursos y semestres, visible solo para profesores; en el sorteo quedan adelante y junto al pasillo), movilidad reducida (primera fila, cerca de la puerta que se indica en cada sala) y rinde aparte (no aparece en las listas ni en la vista de los ayudantes). En el resultado se arrastra a un alumno a otro puesto para moverlo o intercambiarlo. Si la lista del curso cambió después de hacer la distribución, el resultado lo avisa y permite ubicar solo a los nuevos sin mover a nadie más. Con la evaluación publicada, muestra la asistencia que marcaron los ayudantes (por sala y por paralelo, con los ausentes) y la agrega al Excel.
- **Ayudantes** (`ayudante.html`): sala con los nombres, hora y término, buscador, reloj, proyección a pantalla completa e impresión. Abre 15 minutos antes del inicio y deja de funcionar al terminar el día siguiente. No recibe el rol ni las marcas del profesor. En el teléfono (y solo ahí) suma la asistencia: el ayudante marca presente a cada alumno al revisar su carnet, ve las marcas de los otros ayudantes de la sala y, al cumplirse la hora de término, confirma el conteo de certámenes. Se guarda por alumno en `asistencia` y `conteos`, solo con el código y dentro del horario del link.
- **Catálogo de salas** (`catalogo-salas.html`): las 35 salas dibujadas, para revisar capacidades y opciones de uso.

## Archivos

| Archivo | Qué contiene |
|---|---|
| `index.html` | Entrada de la plataforma; también resuelve el link corto del ayudante. |
| `ayudantes/index.html` | Entrada general de los ayudantes. |
| `js/salas-datos.js` | Las 35 salas. **Para corregir o agregar una sala, se edita solo este archivo.** |
| `js/salas-motor.js`, `js/salas-vista.js` | Reglas de uso de las salas y su dibujo. |
| `js/sorteo.js` | Reparto entre salas, plano por columnas de curso y reglas de mezcla. |
| `js/profesor.js`, `js/admin.js`, `js/ayudante.js`, `js/catalogo.js` | Cada página. |
| `js/sesion.js` | Entrada, cambio de clave y salida. |
| `js/nube.js`, `js/datos-nube.js`, `js/config.js` | Conexión con Supabase (solo la clave pública). |
| `js/datos.js`, `js/datos-ficticios.js` | Modo de prueba sin conexión, con datos inventados. |
| `js/xlsx.js`, `js/importar.js` | Lectura de .xlsx, .xls (Excel 95 a 2003), .ods, .csv, XML de Excel 2003, .zip con varias listas y listas pegadas (también desde un PDF); varias tablas por hoja y columnas elegidas a mano; comparación con la lista ya cargada. El rol se guarda sin dígito verificador (el dígito se usa para revisarlo); el RUT se descarta antes de enviar. Filtros: retirados según la columna Estado, notas en los nombres ((R), *), filas que no son alumnos (firmas, totales, errores de Excel), RUT en la columna del rol, roles en notación científica, hojas ocultas; avisos por filas ocultas, cursos que no calzan y roles repetidos. PDF, .xlsb, archivos vacíos o con contraseña dan un mensaje claro. |
| `js/pdf-lista.js`, `js/excel-lista.js` | Lista del curso en PDF y Excel, por paralelo; tabla genérica en Excel (`S.excelTabla`). |
| `css/salas.css` | Colores, letras y medidas comunes. |
| `css/acta.css` | Diseño «Acta», cargado al final de cada página. |
| `supabase/esquema.sql` | Base de datos completa. Se puede volver a pegar entera en el SQL Editor de Supabase para aplicar cambios: no borra datos. |
| `supabase/GUIA.md` | Puesta en línea paso a paso. |
| `.github/` | Tarea automática que consulta la base dos veces al día para que Supabase no la pause por falta de uso. Usa solo la clave pública y no lee datos de nadie. |
| `piloto/` | Listas y profesores **ficticios** para pruebas. No se publican. |

## Publicar cambios

Los archivos de la página se suben al repositorio `salasmat/salasmat.github.io` (GitHub Pages). Al cambiar un `.css` o `.js`, sube su número `?v=` en las páginas que lo cargan, para que los navegadores no usen la versión antigua.
