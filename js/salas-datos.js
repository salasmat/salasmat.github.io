/* =====================================================================
   Catálogo de salas · Campus Vitacura
   Fuente: «Catálogo Maestro de Distribución de Salas» (35 salas).
   Izquierda y derecha siempre mirando hacia la pizarra. Fila 1 = frente.

   Formato de una sala (ver docs/formato-salas.md):
     secciones: bloques de puestos de izquierda a derecha, separados por
                pasillo (separacion:'pasillo') o por un espacio ('espacio').
       ancho:   sillas que caben en la sección.
       ancla:   hacia dónde se pegan las sillas cuando una fila trae menos:
                'der' (sector izquierdo, pegado al pasillo), 'izq' (sector
                derecho, pegado al pasillo) o 'centro' (anfiteatro).
       mueble:  'unido' (pupitres pegados), 'individual' (pupitre separado),
                'mesa' (mesas de 2), 'sillas' (sillas juntas).
       arco:    true si la fila se curva (anfiteatro).
     filas:     una entrada por fila; en cada una, una entrada por sección:
                un número (cuántas sillas, según el ancla), 0 (vacío) o una
                lista con las columnas exactas que tienen silla (1 = izquierda).
     capacidad: la del catálogo; la página comprueba que el dibujo coincida.
     patronSugerido: columnas que se usaban en certámenes anteriores.
   ===================================================================== */
(function () {
  'use strict';

  const rep = (n, x) => Array.from({ length: n }, () => x);

  // Dos sectores de pupitres unidos con pasillo central.
  function dosSectores(anchoI, anchoD, filas) {
    return {
      separacion: 'pasillo',
      secciones: [
        { id: 'I', nombre: 'Sector izquierdo', ancho: anchoI, ancla: 'der', mueble: 'unido' },
        { id: 'D', nombre: 'Sector derecho', ancho: anchoD, ancla: 'izq', mueble: 'unido' }
      ],
      filas
    };
  }

  // Columnas de pupitres individuales; «fondos» = cuántos pupitres tiene cada columna.
  function columnasIndividuales(fondos) {
    const n = Math.max(...fondos);
    return {
      separacion: 'espacio',
      secciones: fondos.map((_, i) => ({ id: 'C' + (i + 1), nombre: 'Columna ' + (i + 1), ancho: 1, ancla: 'izq', mueble: 'individual' })),
      filas: Array.from({ length: n }, (_, r) => fondos.map(f => (r < f ? 1 : 0)))
    };
  }

  // Un bloque continuo, sin pasillo.
  function bloqueUnico(ancho, filas, extra) {
    return Object.assign({
      separacion: 'pasillo',
      secciones: [{ id: 'B', nombre: 'Bloque', ancho, ancla: 'izq', mueble: 'unido' }],
      filas
    }, extra || {});
  }

  // Anfiteatro semicircular de 16 de ancho; la fila 6 va en las esquinas traseras.
  function anfiteatro(fila6) {
    return {
      separacion: 'pasillo',
      secciones: [{ id: 'A', nombre: 'Anfiteatro', ancho: 16, ancla: 'centro', mueble: 'unido', arco: true }],
      filas: [[4], [12], [14], [16], [16], [fila6]]
    };
  }

  const L = {
    A101: dosSectores(4, 4, [...rep(8, [4, 4]), [4, 0]]),
    A102: dosSectores(5, 5, [...rep(5, [5, 5]), [0, 5]]),
    A105: dosSectores(5, 5, [...rep(5, [5, 5]), [5, 0]]),
    A108: dosSectores(4, 4, rep(9, [4, 4])),
    A112: dosSectores(5, 5, [...rep(9, [5, 5]), [0, 5]]),
    B101: dosSectores(4, 4, rep(5, [4, 4])),
    B102: dosSectores(4, 4, [[0, 4], ...rep(7, [4, 4]), [0, 4]]),
    B106: dosSectores(4, 4, rep(6, [4, 4])),
    B108: dosSectores(4, 4, [[4, 0], ...rep(4, [4, 4]), [0, 4]]),
    B201: dosSectores(5, 5, [...rep(10, [5, 5]), [0, 5]]),
    B202: anfiteatro([1, 2, 15, 16]),
    B203: anfiteatro([1, 2, 3, 4, 13, 14, 15, 16]),
    B205: bloqueUnico(10, rep(6, [10])),
    B207: columnasIndividuales([6, 6, 6, 6, 6]),
    B209: columnasIndividuales([3, 4, 4, 4, 4, 4, 4, 4, 3]),
    C201: dosSectores(4, 4, [...rep(4, [4, 4]), [0, 4]]),
    D201: dosSectores(4, 5, [...rep(5, [4, 5]), [3, 5]]),
    // Fila 7: dos bloques de 4 en las esquinas de atrás (columnas 1-4 y 9-12 de las 12).
    E104: bloqueUnico(12, [...rep(6, [12]), [[1, 2, 3, 4, 9, 10, 11, 12]]]),
    BEL2: columnasIndividuales([14, 14, 13, 14, 13, 15]),
    BEL3: {
      separacion: 'pasillo',
      secciones: [
        { id: 'M1', nombre: 'Columna 1 (mesas)', ancho: 2, ancla: 'der', mueble: 'mesa' },
        { id: 'S', nombre: 'Columna 2 (sillas juntas)', ancho: 4, ancla: 'izq', mueble: 'sillas' },
        { id: 'M3', nombre: 'Columna 3 (mesas)', ancho: 2, ancla: 'izq', mueble: 'mesa' }
      ],
      filas: rep(5, [2, 4, 2])
    }
  };

  // Patrones que ya se usaron en el certamen conjunto (columnas por sección).
  const P = {
    B201: { nombre: 'Patrón del certamen conjunto', columnas: { I: [1, 3, 5], D: [1, 3, 5] } },
    B206: { nombre: 'Patrón del certamen conjunto', columnas: { B: [1, 2, 4, 5, 7, 8, 10] } },
    B102: { nombre: 'Patrón del certamen conjunto', columnas: { I: [1, 2, 4], D: [1, 3, 4] } },
    D201: { nombre: 'Patrón del certamen conjunto', columnas: { I: [1, 2, 4], D: [1, 3, 5] } },
    BEL2: { nombre: 'Columnas prioritarias (1, 3, 4 y 6)', columnas: { C1: [1], C3: [1], C4: [1], C6: [1] } }
  };

  const T = {
    A101: 'Fila 9 solo en el sector izquierdo.',
    A102: 'Fila 6 solo en el sector derecho.',
    A105: 'Espejo de la A104: la fila 6 está en el sector izquierdo.',
    A108: 'Simétrica: 9 filas de 4 por lado.',
    A112: 'Gran capacidad; la fila 10 solo en el sector derecho.',
    B101: 'Simétrica: 5 filas de 4 por lado.',
    B102: 'Sector izquierdo desfasado: ocupa de la fila 2 a la 8.',
    B106: 'Simétrica: 6 filas de 4 por lado.',
    B108: 'Sector izquierdo adelantado una fila respecto del derecho.',
    B201: 'La de mayor capacidad; la fila 11 solo en el sector derecho.',
    B202: 'Anfiteatro semicircular; fila 6 en las esquinas (2 y 2).',
    B203: 'Anfiteatro semicircular; fila 6 en las esquinas (4 y 4).',
    B204: 'Simétrica: 5 filas de 4 por lado.',
    B205: 'Bloque único de 10 por fila, sin pasillo central.',
    B207: 'Pupitres individuales: 5 columnas por 6 filas.',
    B209: 'Pupitres individuales: 9 columnas, las de los extremos con 3.',
    C201: 'Fila 5 solo en el sector derecho.',
    C203: 'Simétrica: 5 filas de 4 por lado.',
    D201: 'Sector izquierdo de 4 y derecho de 5; fila 6 izquierda con 3.',
    E104: '6 filas continuas de 12 y fila 7 en dos bloques de 4 en las esquinas.',
    BEL2: 'Seis columnas de pupitres individuales de fondo irregular.',
    BEL3: 'Tres columnas: mesas de 2 a los lados y 4 sillas al centro.'
  };

  // [código, nombre, grupo, capacidad del catálogo, plantilla, patrón, texto]
  const LISTA = [
    ['A101', 'A101', 'A', 68, 'A101', null, 'A101'],
    ['A102', 'A102', 'A', 55, 'A102', null, 'A102'],
    ['A103', 'A103', 'A', 55, 'A102', null, 'A102'],
    ['A104', 'A104', 'A', 55, 'A102', null, 'A102'],
    ['A105', 'A105', 'A', 55, 'A105', null, 'A105'],
    ['A108', 'A108', 'A', 72, 'A108', null, 'A108'],
    ['A110', 'A110', 'A', 55, 'A105', null, 'A105'],
    ['A111', 'A111', 'A', 55, 'A105', null, 'A105'],
    ['A112', 'A112', 'A', 95, 'A112', null, 'A112'],
    ['B101', 'B101', 'B1', 40, 'B101', null, 'B101'],
    ['B102', 'B102', 'B1', 64, 'B102', 'B102', 'B102'],
    ['B103', 'B103', 'B1', 64, 'B102', 'B102', 'B102'],
    ['B104', 'B104', 'B1', 40, 'B101', null, 'B101'],
    ['B106', 'B106', 'B1', 48, 'B106', null, 'B106'],
    ['B107', 'B107', 'B1', 40, 'B101', null, 'B101'],
    ['B108', 'B108', 'B1', 40, 'B108', null, 'B108'],
    ['B109', 'B109', 'B1', 40, 'B101', null, 'B101'],
    ['B201', 'B201', 'B2', 105, 'B201', 'B201', 'B201'],
    ['B202', 'B202', 'B2', 66, 'B202', null, 'B202'],
    ['B203', 'B203', 'B2', 70, 'B203', null, 'B203'],
    ['B204', 'B204', 'B2', 40, 'B101', null, 'B204'],
    ['B205', 'B205', 'B2', 60, 'B205', null, 'B205'],
    ['B206', 'B206', 'B2', 60, 'B205', 'B206', 'B205'],
    ['B207', 'B207', 'B2', 30, 'B207', null, 'B207'],
    ['B208', 'B208', 'B2', 30, 'B207', null, 'B207'],
    ['B209', 'B209', 'B2', 34, 'B209', null, 'B209'],
    ['C201', 'C201', 'C', 36, 'C201', null, 'C201'],
    ['C202', 'C202', 'C', 36, 'C201', null, 'C201'],
    ['C203', 'C203', 'C', 40, 'B101', null, 'C203'],
    ['D201', 'D201', 'D', 53, 'D201', 'D201', 'D201'],
    ['D202', 'D202', 'D', 53, 'D201', 'D201', 'D201'],
    ['D203', 'D203', 'D', 53, 'D201', 'D201', 'D201'],
    ['E104', 'E104', 'E', 80, 'E104', null, 'E104'],
    ['BEL2', 'Belloto 2', 'BEL', 83, 'BEL2', 'BEL2', 'BEL2'],
    ['BEL3', 'Belloto 3', 'BEL', 40, 'BEL3', null, 'BEL3']
  ];

  const GRUPOS = [
    { id: 'A', nombre: 'Edificio A' },
    { id: 'B1', nombre: 'Edificio B · Piso 1' },
    { id: 'B2', nombre: 'Edificio B · Piso 2' },
    { id: 'C', nombre: 'Edificio C' },
    { id: 'D', nombre: 'Edificio D' },
    { id: 'E', nombre: 'Edificio E' },
    { id: 'BEL', nombre: 'Sector Belloto' }
  ];

  const copia = o => JSON.parse(JSON.stringify(o));
  const SALAS = LISTA.map(([codigo, nombre, grupo, capacidad, plantilla, patron, texto]) =>
    Object.assign({ codigo, nombre, grupo, capacidad, descripcion: T[texto] },
      copia(L[plantilla]),
      patron ? { patronSugerido: copia(P[patron]) } : {}));

  window.Salas = window.Salas || {};
  window.Salas.CAMPUS = 'Campus Vitacura';
  window.Salas.GRUPOS = GRUPOS;
  window.Salas.LISTA = SALAS;
  window.Salas.porCodigo = Object.fromEntries(SALAS.map(s => [s.codigo, s]));
})();
