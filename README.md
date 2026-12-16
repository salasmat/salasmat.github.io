# Salas USM · Campus Vitacura

Sistema de distribución de alumnos en salas para el Departamento de Matemática.
Diseñado y desarrollado por Nicolás Soto Gómez.

## Fase 1: catálogo de salas (hecha)

Abre `catalogo-salas.html` con doble clic en Chrome, Edge o Firefox. No necesita internet ni servidor.

- **Sala:** el dibujo de cada una de las 35 salas, con las opciones de uso (patrón de sillas, fila por medio, esquinas, bloqueos con clic) y una simulación de cuántos alumnos caben y dónde se sientan.
- **Resumen de las 35:** comprueba que cada dibujo tenga la misma capacidad que el catálogo maestro.

| Archivo | Qué contiene |
|---|---|
| `js/salas-datos.js` | Las 35 salas como datos. **Para corregir o agregar una sala, se edita solo este archivo.** El formato está explicado al inicio del archivo. |
| `js/salas-motor.js` | Las reglas: patrones, esquinas, bloqueos y orden de llenado. No dibuja nada; lo reutilizarán el asistente del profesor y el sorteo. |
| `js/salas-vista.js` | El dibujador único de salas. |
| `js/catalogo.js` | La página del catálogo. |
| `css/salas.css` | Estilos (tema claro y oscuro). |

## Fase 2a: motor de sorteo (hecha)

Abre `prueba-sorteo.html`: genera cursos ficticios, los reparte en las salas elegidas y compara el resultado con un sorteo al azar.

| Archivo | Qué contiene |
|---|---|
| `js/sorteo.js` | Reparto entre salas (mezclados, por paralelo o por curso; salas parejas o en orden) y reglas de mezcla: separar compañeros de paralelo, intercalar cursos, separar apellidos iguales, no repetir vecinos del sorteo anterior, ubicar adelante. Reproducible con una semilla. |
| `js/datos-ficticios.js` | Alumnos inventados para probar. |
| `js/prueba-sorteo.js` | La página de prueba. |

## Fase 2b: asistente del profesor (hecha, con datos de prueba)

Abre `profesor.html`. Muestra la lista de evaluaciones (abrir, duplicar, eliminar) y un asistente en seis pasos: Evaluación → Salas → Cursos → Mezcla → Alumnos → Resultado. En el resultado se intercambian alumnos con dos clics (también entre salas), se sortea de nuevo, se guarda y se publica.

Si con las opciones elegidas no alcanzan los puestos separados, el asistente avisa pero deja seguir: el sorteo usa sillas extra (las que el patrón, la fila por medio o la pared dejaban libres; nunca las bloqueadas a mano), fila por fila desde la pizarra en todas las salas. Así, los alumnos que quedan lado a lado están en las primeras filas. Solo se bloquea el avance si faltan sillas aun usándolas todas.

| Archivo | Qué contiene |
|---|---|
| `js/datos.js` | Capa de datos. Hoy usa cursos ficticios y guarda las evaluaciones en el navegador; en la fase 3 pasa a la base de datos en línea sin cambiar las pantallas. |
| `js/profesor.js` | El asistente. |
| `css/profesor.css` | Estilos del asistente. |

## Fase 2c: link del ayudante (hecha, con datos de prueba)

El profesor publica y recibe un link `ayudante.html#CODIGO` (10 caracteres al azar, generados por el servidor). También se puede abrir `ayudante.html` y escribir el código.

- Cada sala con los nombres (nombre, apellido y paralelo, coloreados por curso y paralelo), la hora actual y la de término. Cada ayudante puede cambiar la hora de término en su pantalla; el cambio no afecta a nadie más.
- **Reloj:** hora actual y de término en grande, con cuenta regresiva en los últimos 10 minutos. Tecla R para alternar.
- **Buscar:** escribe parte del nombre y te muestra la sala, la fila y la silla del alumno, y lo marca en el dibujo. Si rinde en otro lugar, también lo dice.
- **Proyectar:** pantalla completa; la sala ocupa todo el alto o el ancho disponible, con una sola franja delgada arriba (nombre, hora y término) y nombres más grandes, para que se lean desde el fondo. Esc para salir.
- **Imprimir:** respaldo en papel, con el dibujo y la lista alfabética de cada sala.
- **En vivo:** si el profesor cambia algo, la página se actualiza sola y sigue mostrando al alumno marcado aunque lo hayan cambiado de sala. Si el profesor la retira o pasa el día siguiente a la evaluación, deja de mostrar los datos.
- El ayudante no recibe el rol ni las marcas «adelante», y nada con datos de alumnos queda guardado en el computador.
- **Abre 15 minutos antes del inicio.** Antes de eso el link muestra solo el nombre de la evaluación, la hora a la que abre y una cuenta regresiva; ningún nombre de alumno llega al navegador. A la hora exacta se abre solo.

| Archivo | Qué contiene |
|---|---|
| `js/ayudante.js` | La página del ayudante. |
| `css/ayudante.css` | Sus estilos, incluido el reloj abatible y la impresión. |

## Lista del curso en PDF y Excel

En el último paso, «Lista del curso» ofrece **PDF** (sobrio, A4: una página por sala, cada curso en orden alfabético con su paralelo) y **Excel** (una hoja por sala con N°, alumno, curso y paralelo). Ambos incluyen a quienes rinden en otro lugar y ninguno lleva el puesto de cada alumno: eso se ve solo en el link de los ayudantes. Se arman en el navegador (`js/pdf-lista.js`, `js/excel-lista.js`), sin servicios externos.

Las reglas de mezcla (separar paralelos, intercalar cursos, separar apellidos, no repetir vecinos, adelante) se aplican siempre; el profesor no las ve ni las cambia.

## Diseño

Estilo «hoja de certamen»: papel cálido, filetes finos y un solo azul tinta (#1e3a8a); títulos en Palatino, texto en Segoe UI y números en Bahnschrift (todas fuentes del sistema, funcionan sin internet). Tema claro y oscuro. Los colores y medidas están como variables al comienzo de `css/salas.css`.

## Fase 3: sistema en línea (hecha, falta conectar las cuentas)

Para ponerlo en línea, sigue **`supabase/GUIA.md`**. Mientras `js/config.js` esté vacío, todo funciona en modo de prueba.

- **Cuentas:** solo las crea la administración. Usuario y clave inicial `n.apellido`; al primer ingreso el sistema obliga a elegir otra (mínimo 8 caracteres). Claves cifradas con bcrypt. La sesión se cierra al cerrar el navegador.
- **Administración (`admin.html`):** carga de listas de curso desde Excel, cuentas de profesores (crear, restablecer clave, desactivar) y semestre.
- **Importador de Excel:** curso desde el nombre del archivo o el título; nombre en una celda, en varias o como «APELLIDOS, NOMBRES»; MAYÚSCULAS corregidas; rol o RUT (el RUT se descarta); paralelo en columna o en el título; filas repetidas o vacías se informan. Se revisa antes de cargar. Una carga y una actualización por curso y semestre.
- **Seguridad en la base:** cada profesor ve y cambia solo sus evaluaciones; nadie escribe alumnos ni cuentas directo, solo mediante funciones que revisan quién lo pide. El link del ayudante lo resuelve el servidor con su propia hora (abre 15 minutos antes, vence al terminar el día siguiente) y entrega solo nombre, curso y paralelo.

| Archivo | Qué contiene |
|---|---|
| `supabase/esquema.sql` | Tablas, reglas de acceso y funciones. Se pega una vez en Supabase. |
| `supabase/GUIA.md` | Puesta en línea paso a paso. |
| `js/config.js` | Dirección y clave pública de Supabase. |
| `js/nube.js`, `js/datos-nube.js` | Conexión con Supabase, sin librerías externas. |
| `js/sesion.js` | Entrada, cambio de clave y salida. |
| `js/xlsx.js`, `js/importar.js` | Lectura e interpretación de los Excel. |
| `admin.html`, `js/admin.js`, `css/admin.css` | Panel de administración. |

## Fases siguientes

4. Piloto con la coordinadora docente y un profesor.
5. Carga real al inicio del semestre.
