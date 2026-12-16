/* Alumnos inventados para probar el sorteo sin datos reales.
   Los nombres son combinaciones al azar de nombres y apellidos comunes. */
(function () {
  'use strict';
  const S = window.Salas = window.Salas || {};
  const NOMBRES = ['Martín', 'Benjamín', 'Vicente', 'Tomás', 'Agustín', 'Joaquín', 'Matías', 'Lucas', 'Diego', 'Ignacio', 'Sebastián', 'Felipe',
    'Nicolás', 'Cristóbal', 'Maximiliano', 'Gaspar', 'Alonso', 'Bastián', 'Francisco', 'Javier', 'Andrés', 'Pablo', 'Gabriel', 'Simón',
    'Sofía', 'Isidora', 'Florencia', 'Antonia', 'Valentina', 'Martina', 'Catalina', 'Fernanda', 'Josefa', 'Emilia', 'Javiera', 'Constanza',
    'Trinidad', 'Amanda', 'Paula', 'Camila', 'Renata', 'Agustina'];
  const SEGUNDOS = ['Andrés', 'Ignacio', 'Alonso', 'José', 'Antonio', 'Ignacia', 'Paz', 'Belén', 'Andrea', 'Pablo', 'Esteban'];
  const APELLIDOS = ['González', 'Muñoz', 'Rojas', 'Díaz', 'Pérez', 'Soto', 'Contreras', 'Silva', 'Martínez', 'Sepúlveda', 'Morales',
    'Rodríguez', 'López', 'Fuentes', 'Hernández', 'Torres', 'Araya', 'Flores', 'Espinoza', 'Valenzuela', 'Castillo', 'Tapia', 'Reyes',
    'Gutiérrez', 'Castro', 'Pizarro', 'Álvarez', 'Vásquez', 'Sánchez', 'Fernández', 'Ramírez', 'Carrasco', 'Gómez', 'Cortés', 'Herrera',
    'Núñez', 'Jara', 'Vergara', 'Rivera', 'Figueroa', 'Riquelme', 'García', 'Miranda', 'Bravo', 'Vera', 'Molina', 'Vega', 'Campos', 'Sandoval', 'Orellana'];

  /* cursos: [{ codigo: 'MAT021', paralelos: { '100': 45, '101': 40 } }] */
  S.alumnosFicticios = function (cursos, semilla) {
    const r = S.rng('ficticios:' + (semilla || 1));
    const pick = l => l[Math.floor(r() * l.length)];
    const out = [];
    let n = 0;
    cursos.forEach(c => {
      Object.keys(c.paralelos).forEach(p => {
        for (let i = 0; i < c.paralelos[p]; i++) {
          n++;
          const ap1 = pick(APELLIDOS), ap2 = pick(APELLIDOS);
          // Como en los Excel reales: a veces dos nombres, a veces un solo apellido.
          const nombres = r() < 0.25 ? pick(NOMBRES) + ' ' + pick(SEGUNDOS) : pick(NOMBRES);
          const apellidos = r() < 0.35 ? [ap1] : [ap1, ap2];
          const rol = String(2022 + Math.floor(r() * 4)) + String(10000 + Math.floor(r() * 89999)) + '-' + Math.floor(r() * 10);
          out.push({ id: 'f' + n, rol, nombre: nombres + ' ' + apellidos.join(' '), apellidos, curso: c.codigo, paralelo: String(p) });
        }
      });
    });
    return out;
  };

  // Lee el texto «MAT021: 100=45, 101=40» (una línea por curso).
  S.leerCursosTexto = function (txt) {
    return String(txt).split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => {
      const [cod, resto] = l.split(':');
      const paralelos = {};
      String(resto || '').split(/[,;]/).forEach(x => { const [p, k] = x.split('=').map(s => s && s.trim()); if (p && +k > 0) paralelos[p] = +k; });
      return { codigo: cod.trim().toUpperCase(), paralelos };
    }).filter(c => c.codigo && Object.keys(c.paralelos).length);
  };
})();
