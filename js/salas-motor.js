/* =====================================================================
   Motor de salas: convierte la descripción de una sala en puestos,
   aplica las opciones de uso (patrón, filas, esquinas, bloqueos) y
   calcula en qué orden se ocupan los puestos.
   No dibuja nada: lo usan la página del catálogo y, más adelante,
   el asistente del profesor y el sorteo.
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Salas = window.Salas || {};

  // Columnas con silla de una sección en una fila.
  function columnasDe(sec, entrada) {
    if (!entrada) return [];
    if (Array.isArray(entrada)) return entrada.slice().sort((a, b) => a - b);
    const n = Math.min(entrada, sec.ancho);
    const ini = sec.ancla === 'der' ? sec.ancho - n + 1
      : sec.ancla === 'centro' ? Math.floor((sec.ancho - n) / 2) + 1
      : 1;
    return Array.from({ length: n }, (_, i) => ini + i);
  }

  const cache = {};
  // Modelo de una sala: todos sus puestos con fila, sección y columna.
  S.modelo = function (codigo) {
    if (cache[codigo]) return cache[codigo];
    const sala = S.porCodigo[codigo];
    const asientos = [], porId = {};
    sala.filas.forEach((fila, i) => {
      const f = i + 1;
      sala.secciones.forEach((sec, si) => {
        columnasDe(sec, fila[si]).forEach(c => {
          const a = { id: f + '-' + sec.id + '-' + c, fila: f, sec: sec.id, si, col: c };
          asientos.push(a); porId[a.id] = a;
        });
      });
    });
    const individual = sala.secciones.every(s => s.ancho === 1);
    return (cache[codigo] = { sala, asientos, porId, nFilas: sala.filas.length, capacidad: asientos.length, individual });
  };

  const ordenLR = (a, b) => (a.si - b.si) || (a.col - b.col);

  // Patrones disponibles para una sala.
  S.patrones = function (sala) {
    const p = [
      { id: 'todas', nombre: 'Todas las sillas' },
      { id: 'alternado', nombre: 'Una silla por medio' }
    ];
    if (sala.patronSugerido) p.push({ id: 'sugerido', nombre: sala.patronSugerido.nombre });
    return p;
  };

  function usaPatron(m, a, patron) {
    if (patron === 'todas') return true;
    const sec = m.sala.secciones[a.si];
    if (patron === 'sugerido') {
      const ps = m.sala.patronSugerido;
      if (!ps) return true;
      return (ps.columnas[sec.id] || []).includes(a.col);
    }
    // Una por medio. En salas de pupitres individuales se alterna por columna de pupitres.
    if (m.individual) return a.si % 2 === 0;
    // En los sectores pegados al pasillo, la silla del pasillo siempre se usa.
    if (sec.ancla === 'der') return (sec.ancho - a.col) % 2 === 0;
    return (a.col - 1) % 2 === 0;
  }

  // Columnas de la pared: la primera columna de la izquierda y la última de la derecha, en todas las filas.
  // En los anfiteatros (filas curvas) la pared es el extremo de cada fila.
  // lado: 'ninguna' | 'izq' | 'der' | 'ambas'
  S.pared = function (m, lado) {
    const out = new Set();
    if (!lado || lado === 'ninguna') return out;
    const izq = lado !== 'der', der = lado !== 'izq';
    if (m.sala.secciones.some(s => s.arco)) {
      const porFila = new Map();
      m.asientos.forEach(a => { if (!porFila.has(a.fila)) porFila.set(a.fila, []); porFila.get(a.fila).push(a); });
      porFila.forEach(fila => {
        fila.sort(ordenLR);
        if (izq) out.add(fila[0].id);
        if (der) out.add(fila[fila.length - 1].id);
      });
      return out;
    }
    const sis = m.asientos.map(a => a.si);
    const siI = Math.min(...sis), siD = Math.max(...sis);
    if (izq) {
      const de = m.asientos.filter(a => a.si === siI), c = Math.min(...de.map(a => a.col));
      de.filter(a => a.col === c).forEach(a => out.add(a.id));
    }
    if (der) {
      const de = m.asientos.filter(a => a.si === siD), c = Math.max(...de.map(a => a.col));
      de.filter(a => a.col === c).forEach(a => out.add(a.id));
    }
    return out;
  };

  // Sala de un solo bloque (anfiteatros, B205, B206, E104): se entra a las filas por los extremos,
  // así que las orillas son pasillo y no pared.
  S.orillasSonPasillo = m => !m.individual && m.sala.secciones.length === 1;

  // Sillas que hay entre cada puesto y el pasillo más cercano (0 = da al pasillo), y por qué lado.
  //   Dos o más sectores: el pasillo es el que los separa. Un solo bloque: los extremos de cada fila.
  //   Pupitres individuales: todos dan a un pasillo.
  S.alPasillo = function (m) {
    if (m._pasillo) return m._pasillo;
    const out = new Map(), nSec = m.sala.secciones.length, unBloque = S.orillasSonPasillo(m);
    const porTramo = new Map();
    m.asientos.forEach(a => { const k = a.fila + '|' + a.si; if (!porTramo.has(k)) porTramo.set(k, []); porTramo.get(k).push(a); });
    porTramo.forEach(l => {
      l.sort((a, b) => a.col - b.col);
      const izq = unBloque || l[0].si > 0, der = unBloque || l[0].si < nSec - 1;
      l.forEach((a, i) => {
        if (m.individual) { out.set(a.id, { d: 0, entre: [] }); return; }
        const op = [];
        if (izq) op.push(l.slice(0, i));
        if (der) op.push(l.slice(i + 1));
        op.sort((x, y) => x.length - y.length);
        out.set(a.id, op.length ? { d: op[0].length, entre: op[0].map(x => x.id) } : { d: 99, entre: [] });
      });
    });
    return (m._pasillo = out);
  };

  // Número de columna de un puesto, seguido de izquierda a derecha en toda la sala (sin reiniciar en el pasillo).
  S.columna = function (m, si, col) {
    if (m.individual) return si + 1;
    return m.sala.secciones.slice(0, si).reduce((t, s) => t + s.ancho, 0) + col;
  };

  // Opciones de uso por defecto.
  S.opcionesBase = function () {
    return {
      patron: 'todas',          // 'todas' | 'alternado' | 'sugerido'
      filaPorMedio: false,
      pared: 'ninguna',         // columnas de la pared que no se usan: 'ninguna' | 'izq' | 'der' | 'ambas'
      filas: new Set(),         // filas bloqueadas a mano
      columnas: new Set(),      // 'sección:columna' bloqueadas a mano
      asientos: new Map(),      // id -> 'bloq' | 'hab' (habilitado a mano aunque otra regla lo bloquee)
      puerta: ''                // 'ad-izq' | 'ad-der' | 'at-izq' | 'at-der' (mirando a la pizarra); '' = no indicada
    };
  };

  // Opciones automáticas (versión 2): el sistema elige la separación de cada sala
  // según cuántos alumnos hay. Las de la versión 1 (sin «v») se siguen leyendo igual,
  // para que las distribuciones guardadas antes no cambien. «rectas»: los alumnos se sientan
  // en las mismas columnas en todas las filas; las guardadas sin esa marca conservan la
  // separación con que se hicieron hasta que se sortean de nuevo.
  S.opcionesAuto = function () {
    const op = S.opcionesBase();
    delete op.patron; delete op.filaPorMedio;
    return Object.assign(op, { v: 2, auto: true, rectas: true, separacion: 'max', pared: 'ambas' });
  };

  // Para guardar las opciones (los Set y Map no pasan a JSON).
  S.opcionesAJson = op => (op.v === 2 ? Object.assign({
    v: 2, auto: !!op.auto, separacion: op.separacion, pared: op.pared,
    filas: [...op.filas], columnas: [...op.columnas], asientos: [...op.asientos], puerta: op.puerta || ''
  }, op.rectas ? { rectas: true } : {}) : {
    patron: op.patron, filaPorMedio: op.filaPorMedio, pared: op.pared,
    filas: [...op.filas], columnas: [...op.columnas], asientos: [...op.asientos], puerta: op.puerta || ''
  });
  S.opcionesDesdeJson = j => {
    if (j && j.v === 2) {
      const op = S.opcionesAuto();
      op.auto = !!j.auto;
      op.rectas = !!j.rectas;
      op.separacion = j.separacion || 'zigzag';
      op.pared = j.pared || 'ninguna';
      op.filas = new Set(j.filas || []);
      op.columnas = new Set(j.columnas || []);
      op.asientos = new Map(j.asientos || []);
      op.puerta = j.puerta || '';
      return op;
    }
    const op = S.opcionesBase();
    if (!j) return op;
    op.patron = j.patron || 'todas';
    op.filaPorMedio = !!j.filaPorMedio;
    op.pared = j.pared || 'ninguna';
    op.filas = new Set(j.filas || []);
    op.columnas = new Set(j.columnas || []);
    op.asientos = new Map(j.asientos || []);
    op.puerta = j.puerta || '';
    return op;
  };

  /* ---------- separación inteligente (opciones versión 2) ----------
     Primero se quitan las sillas que no se usan (pared, bloqueos a mano) y
     después se calcula la separación sobre las que quedan. Así, si la silla de
     la pared no se usa, la de al lado pasa a usarse: no se pierden dos sillas.
     Separaciones:
       'max'      fila por medio y silla por medio: nadie al lado, adelante ni atrás.
       'zigzag'   silla por medio en todas las filas: nadie al lado. Con «rectas» se usan
                  las mismas columnas en todas las filas: adelante se ve una espalda y
                  nadie queda en la diagonal inmediata. (Las distribuciones antiguas, sin
                  «rectas», corrían una silla en cada fila; de ahí el nombre.)
       'sugerido' el patrón que se usó en el certamen conjunto (algunas salas).
       'todas'    todas las sillas. */
  const LADO = 1.6;      // dos sillas de una fila a esta distancia (en anchos de silla) o menos quedan lado a lado
  const DETRAS = 0.6;    // una silla está justo detrás de otra si se corre menos que esto
  const geoDe = m => m._geo || (m._geo = S.geometria(m));

  // Tramos de una fila: sillas seguidas, sin pasillo ni silla sin usar entre medio.
  function tramosDeFila(g, ids) {
    const l = ids.slice().sort((a, b) => g.pos[a].x - g.pos[b].x), out = [];
    let t = [];
    l.forEach(id => { if (t.length && g.pos[id].x - g.pos[t[t.length - 1]].x > LADO) { out.push(t); t = []; } t.push(id); });
    if (t.length) out.push(t);
    return out;
  }
  // El sector izquierdo tiene el pasillo a la derecha (se ancla a la derecha) y viceversa.
  const pasilloDer = (m, id) => m.sala.secciones[m.porId[id].si].ancla === 'der';

  // Silla por medio en cada tramo: el máximo de sillas sin nadie al lado. Si el tramo
  // es par hay dos formas; se elige la que deja menos alumnos justo detrás de otro
  // (zigzag) y, si empatan, la que usa la silla del pasillo.
  function sillaPorMedio(m, libres, usarFila) {
    const g = geoDe(m), porFila = new Map(), elegidas = new Set();
    libres.forEach(id => { if (usarFila && !usarFila(id)) return; const f = m.porId[id].fila; if (!porFila.has(f)) porFila.set(f, []); porFila.get(f).push(id); });
    const enFila = new Map();
    [...porFila.keys()].sort((a, b) => a - b).forEach(f => {
      const prev = (enFila.get(f - 1) || []).map(id => g.pos[id].x);
      const tomadas = [];
      tramosDeFila(g, porFila.get(f)).forEach(t => {
        const op = [t.filter((_, i) => i % 2 === 0)];
        if (t.length % 2 === 0) op.push(t.filter((_, i) => i % 2 === 1));
        const detras = l => l.filter(id => prev.some(x => Math.abs(x - g.pos[id].x) < DETRAS)).length;
        const sinPasillo = l => ((pasilloDer(m, t[0]) ? l.includes(t[t.length - 1]) : l.includes(t[0])) ? 0 : 1);
        op.sort((a, b) => b.length - a.length || detras(a) - detras(b) || sinPasillo(a) - sinPasillo(b));
        op[0].forEach(id => { tomadas.push(id); elegidas.add(id); });
      });
      enFila.set(f, tomadas);
    });
    return elegidas;
  }

  // Fila por medio y silla por medio. En cada grupo de sectores (los separados por
  // pasillo son independientes) se usan las filas impares o las pares, lo que dé más
  // puestos; si empatan, las impares, que incluyen la primera fila.
  function filaYSillaPorMedio(m, libres) {
    const grupos = m.sala.separacion === 'espacio' ? [m.sala.secciones.map((_, i) => i)] : m.sala.secciones.map((_, i) => [i]);
    const out = new Set();
    grupos.forEach(gr => {
      const deGrupo = libres.filter(id => gr.includes(m.porId[id].si));
      const [imp, par] = [1, 0].map(p => sillaPorMedio(m, deGrupo, id => m.porId[id].fila % 2 === p));
      (par.size > imp.size ? par : imp).forEach(id => out.add(id));
    });
    return out;
  }

  /* Columnas rectas: elige qué columnas se usan, las mismas en todas las filas, sin dos
     columnas vecinas. Cada sector separado por un pasillo se decide por su cuenta. Gana la
     elección con más puestos; si empatan, la que usa las sillas del pasillo y deja más
     espacio entre columnas. */
  const gruposDe = m => (m.sala.separacion === 'espacio' ? [m.sala.secciones.map((_, i) => i)] : m.sala.secciones.map((_, i) => [i]));
  function columnasRectas(m, ids) {
    const g = geoDe(m), pas = S.alPasillo(m), cols = new Map(), nSec = m.sala.secciones.length, unBloque = S.orillasSonPasillo(m);
    ids.forEach(id => { const a = m.porId[id], k = a.si + ':' + a.col; if (!cols.has(k)) cols.set(k, { x: g.pos[id].x, si: a.si, col: a.col, ids: [] }); cols.get(k).ids.push(id); });
    const l = [...cols.values()].sort((a, b) => a.x - b.x);
    const valor = c => c.ids.length + (!m.individual &&
      ((c.col === 1 && (unBloque || c.si > 0)) || (c.col === m.sala.secciones[c.si].ancho && (unBloque || c.si < nSec - 1))) ? 0.1 : 0)
      - 0.001 * Math.min(9, pas.get(c.ids[0]).d);   // entre dos elecciones iguales, la más cercana al pasillo
    // mejor[i]: la mejor elección que termina en la columna i.
    const mejor = l.map(() => null);
    let fin = null;
    l.forEach((c, i) => {
      let b = { v: 0, prev: null };
      for (let j = 0; j < i; j++) {
        const dx = c.x - l[j].x;
        if (dx <= LADO) continue;
        const v = mejor[j].v - 0.05 / dx;
        if (v > b.v + 1e-9) b = { v, prev: j };
      }
      mejor[i] = { v: b.v + valor(c), prev: b.prev };
      if (fin == null || mejor[i].v > mejor[fin].v + 1e-9) fin = i;
    });
    const out = [];
    for (let i = fin; i != null; i = mejor[i].prev) out.push(...l[i].ids);
    return out;
  }
  function usarRectas(m, libres, filaPorMedio) {
    const out = new Set();
    gruposDe(m).forEach(gr => {
      const deGrupo = libres.filter(id => gr.includes(m.porId[id].si));
      if (!filaPorMedio) { columnasRectas(m, deGrupo).forEach(id => out.add(id)); return; }
      const [imp, par] = [1, 0].map(p => columnasRectas(m, deGrupo.filter(id => m.porId[id].fila % 2 === p)));
      (par.length > imp.length ? par : imp).forEach(id => out.add(id));
    });
    return out;
  }

  function evaluarV2(m, op) {
    const pared = S.pared(m, op.pared);
    const ps = m.sala.patronSugerido;
    const motivo = {}, libres = [];
    m.asientos.forEach(a => {
      let mo = null;
      if (op.filas.has(a.fila) || op.columnas.has(a.sec + ':' + a.col) || op.asientos.get(a.id) === 'bloq') mo = 'manual';
      else if (pared.has(a.id)) mo = 'pared';
      else if (op.separacion === 'sugerido' && ps && !(ps.columnas[a.sec] || []).includes(a.col)) mo = 'patron';
      motivo[a.id] = mo;
      if (!mo) libres.push(a.id);
    });
    const usar = op.rectas && (op.separacion === 'max' || op.separacion === 'zigzag') ? usarRectas(m, libres, op.separacion === 'max')
      : op.separacion === 'max' ? filaYSillaPorMedio(m, libres)
      : op.separacion === 'zigzag' ? sillaPorMedio(m, libres) : new Set(libres);
    const porId = {};
    let disponibles = 0;
    m.asientos.forEach(a => {
      let mo = motivo[a.id];
      if (!mo && !usar.has(a.id)) mo = 'patron';
      const forzado = op.asientos.get(a.id) === 'hab';
      if (forzado) mo = null;
      porId[a.id] = { disponible: !mo, motivo: mo, forzado };
      if (!mo) disponibles++;
    });
    return { porId, disponibles, v2: true };
  }

  // Niveles de separación, del más separado al menos. El sistema usa el más
  // separado en que caben todos los alumnos. La pared se usa solo cuando hace falta: antes
  // que sentar gente en ella con fila por medio, se usan todas las filas y la pared queda libre.
  S.NIVELES = [
    { separacion: 'max', pared: 'ambas' },
    { separacion: 'zigzag', pared: 'ambas' },
    { separacion: 'zigzag', pared: 'ninguna' }
  ];
  const NIVELES_SIN_PARED = [{ separacion: 'max', pared: 'ninguna' }, { separacion: 'zigzag', pared: 'ninguna' }];
  // Pupitres individuales: también los de la pared dan a un pasillo, así que se aprovechan antes de usar todas las filas.
  const NIVELES_INDIVIDUAL = [S.NIVELES[0], NIVELES_SIN_PARED[0], S.NIVELES[1], S.NIVELES[2]];
  // En las salas de un solo bloque las orillas son pasillo: no hay columnas de la pared que dejar libres.
  const nivelesDe = (m, op) => (op.rectas && S.orillasSonPasillo(m) ? NIVELES_SIN_PARED : m.individual ? NIVELES_INDIVIDUAL : S.NIVELES);
  S.SEPARACIONES = { max: 'Fila por medio y silla por medio', zigzag: 'Silla por medio, todas las filas', sugerido: 'Patrón del certamen conjunto', todas: 'Todas las sillas' };
  // Texto corto de la separación de una sala.
  S.textoSeparacion = function (op) {
    if (op.v !== 2) return op.patron === 'todas' ? 'Todas las sillas' : op.patron === 'sugerido' ? 'Patrón del certamen conjunto' : (op.filaPorMedio ? 'Fila por medio y silla por medio' : 'Silla por medio');
    const p = { ambas: ', sin las columnas de la pared', izq: ', sin la pared izquierda', der: ', sin la pared derecha' }[op.pared] || '';
    return (S.SEPARACIONES[op.separacion] || 'Silla por medio') + p;
  };

  /* Configura solas las salas en modo automático para n alumnos.
     items: [{ codigo, op }]; cambia op.separacion y op.pared de las salas con op.auto.
     Parte con todas en el nivel más separado; mientras no quepan, afloja la sala que
     más puestos gana; después vuelve a apretar las que se pueda sin dejar a nadie fuera.
     Devuelve la capacidad total con la configuración elegida. */
  S.autoConfigurar = function (items, n, cursos) {
    const autos = items.filter(it => it.op.v === 2 && it.op.auto).map(it => ({ it, k: 0, cap: [], niv: nivelesDe(S.modelo(it.codigo), it.op) }));
    const capDe = (a, k) => {
      if (a.cap[k] == null) a.cap[k] = evaluarV2(S.modelo(a.it.codigo), Object.assign({}, a.it.op, a.niv[k])).disponibles;
      return a.cap[k];
    };
    const fijo = items.filter(it => !(it.op.v === 2 && it.op.auto)).reduce((t, it) => t + S.evaluar(S.modelo(it.codigo), it.op).disponibles, 0);
    const total = () => fijo + autos.reduce((t, a) => t + capDe(a, a.k), 0);
    while (total() < n) {
      let mejor = null;
      autos.forEach(a => {
        for (let k = a.k + 1; k < a.niv.length; k++) {
          const gana = capDe(a, k) - capDe(a, a.k);
          if (gana > 0) { if (!mejor || gana > mejor.gana) mejor = { a, k, gana }; break; }
        }
      });
      if (!mejor) break;
      mejor.a.k = mejor.k;
    }
    for (let cambio = true; cambio;) {
      cambio = false;
      autos.filter(a => a.k > 0).sort((x, y) => (capDe(x, x.k) - capDe(x, x.k - 1)) - (capDe(y, y.k) - capDe(y, y.k - 1))).forEach(a => {
        if (a.k > 0 && total() - (capDe(a, a.k) - capDe(a, a.k - 1)) >= n) { a.k--; cambio = true; }
      });
    }
    // Con una sala y varios cursos: si alguna columna quedaría con dos cursos, se usa el nivel siguiente
    // en que cada curso tenga sus columnas completas (todas las filas o, si hace falta, la pared). Si no hay, se queda.
    if (items.length === 1 && autos.length && cursos && cursos.length > 1) {
      const a = autos[0];
      for (let k = a.k; k < a.niv.length && capDe(a, a.k) >= n; k++)
        if (columnasCalzan(S.modelo(a.it.codigo), Object.assign({}, a.it.op, a.niv[k]), cursos)) { a.k = k; break; }
    }
    autos.forEach(a => Object.assign(a.it.op, a.niv[a.k]));
    return total();
  };

  // ¿Se puede dar a cada curso columnas completas para él solo? cursos: cuántos alumnos hay de cada uno.
  function columnasCalzan(m, op, cursos) {
    const ev = evaluarV2(m, op), largo = new Map();
    m.asientos.forEach(a => { if (ev.porId[a.id].disponible) { const k = a.si + ':' + a.col; largo.set(k, (largo.get(k) || 0) + 1); } });
    // Estados: lo que le falta a cada curso, columna por columna (de la más larga a la más corta).
    let estados = new Set([cursos.join()]);
    for (const l of [...largo.values()].sort((a, b) => b - a)) {
      const sig = new Set();
      estados.forEach(e => {
        const f = e.split(',').map(Number);
        f.forEach((x, i) => { if (x > 0) { const y = f.slice(); y[i] = Math.max(0, x - l); sig.add(y.sort((p, q) => q - p).join()); } });
      });
      if ([...sig].some(e => /^[0,]*$/.test(e))) return true;
      estados = sig;
    }
    return false;
  }

  /* Qué salas agregar para que n alumnos queden todos separados. «elegidas»: códigos ya elegidos; «tienen»: los
     puestos separados que suman. Devuelve hasta 3 opciones [{ salas: [código], puestos }], de la más conveniente a la
     menos: menos salas, del mismo edificio que las ya elegidas y con menos puestos de sobra. */
  S.sugerirSalas = function (n, elegidas, tienen) {
    const falta = n - tienen;
    if (falta <= 0) return [];
    const cerca = new Set(elegidas.map(c => S.porCodigo[c].grupo));
    const l = S.LISTA.filter(s => !elegidas.includes(s.codigo)).map(s => ({
      c: s.codigo, g: s.grupo, n: evaluarV2(S.modelo(s.codigo), Object.assign(S.opcionesAuto(), { separacion: 'zigzag', pared: 'ninguna' })).disponibles
    })).sort((a, b) => b.n - a.n);
    let op = [];
    const buscar = (desde, k, van, suma) => {
      if (!k) { if (suma >= falta) op.push({ salas: van.map(x => x.c), puestos: suma, lejos: new Set([...cerca, ...van.map(x => x.g)]).size }); return; }
      for (let i = desde; i <= l.length - k; i++) {
        if (suma + l[i].n * k < falta) break;   // vienen de mayor a menor: ya no alcanza
        buscar(i + 1, k - 1, van.concat(l[i]), suma + l[i].n);
      }
    };
    for (let k = 1; k <= 4 && !op.length; k++) buscar(0, k, [], 0);
    if (!op.length) {   // hacen falta más de cuatro: de la más grande a la más chica
      const van = [];
      let suma = 0;
      for (const x of l) { if (suma >= falta) break; van.push(x.c); suma += x.n; }
      return suma >= falta ? [{ salas: van, puestos: suma }] : [];
    }
    op.sort((a, b) => a.lejos - b.lejos || a.puestos - b.puestos);
    // Opciones que no repitan salas, para que sirvan si alguna está ocupada.
    const out = [], usadas = new Set();
    op.forEach(o => { if (out.length < 3 && !o.salas.some(c => usadas.has(c))) { out.push({ salas: o.salas, puestos: o.puestos }); o.salas.forEach(c => usadas.add(c)); } });
    return out;
  };

  // Estado de cada puesto con las opciones: disponible o bloqueado (y por qué).
  S.evaluar = function (m, op) {
    if (op.v === 2) return evaluarV2(m, op);
    const pared = S.pared(m, op.pared);
    const porId = {};
    let disponibles = 0;
    m.asientos.forEach(a => {
      let motivo = null;
      if (!usaPatron(m, a, op.patron)) motivo = 'patron';
      else if (op.filaPorMedio && a.fila % 2 === 0) motivo = 'fila';
      else if (pared.has(a.id)) motivo = 'pared';
      if (op.filas.has(a.fila) || op.columnas.has(a.sec + ':' + a.col)) motivo = 'manual';
      const man = op.asientos.get(a.id);
      if (man === 'bloq') motivo = 'manual';
      if (man === 'hab') motivo = null;
      porId[a.id] = { disponible: !motivo, motivo, forzado: man === 'hab' };
      if (!motivo) disponibles++;
    });
    return { porId, disponibles };
  };

  // Toma q puestos de una fila repartidos de forma pareja.
  function espaciar(lista, q) {
    if (q >= lista.length) return lista.slice();
    const out = [];
    for (let i = 0; i < q; i++) out.push(lista[Math.round((i + 0.5) * lista.length / q - 0.5)]);
    return out;
  }

  // Toma q puestos de una fila, primero los que dan al pasillo; los demás quedan libres hacia la pared.
  // En las salas de pupitres individuales todos dan a un pasillo: se reparten parejo.
  function haciaElPasillo(m, lista, q) {
    if (q >= lista.length || m.individual) return espaciar(lista, q);
    const p = S.alPasillo(m), pared = S.orillasSonPasillo(m) ? new Set() : S.pared(m, 'ambas'), van = new Map();
    // Parejo entre los sectores: el segundo de un sector va después del primero de los demás.
    const orden = lista.slice().sort((a, b) => p.get(a.id).d - p.get(b.id).d || ordenLR(a, b));
    const nota = new Map(orden.map(a => { const k = van.get(a.si) || 0; van.set(a.si, k + 1); return [a.id, (pared.has(a.id) ? 100 : 0) + k]; }));
    return orden.sort((a, b) => nota.get(a.id) - nota.get(b.id)).slice(0, q).sort(ordenLR);
  }

  // Ubicación legible de un puesto: fila, columna (seguida en toda la sala), corta («col. 7») y larga («fila 3 · columna 7»).
  S.ubicacion = function (m, pid) {
    const a = m.porId[pid], c = S.columna(m, a.si, a.col);
    return { fila: a.fila, col: c, silla: 'col. ' + c, largo: `fila ${a.fila} · columna ${c}` };
  };

  // Puestos (de los ocupados) que tienen a alguien justo al lado.
  S.conVecinoAlLado = function (m, ids) {
    const g = geoDe(m), pasillo = m.sala.separacion === 'pasillo';
    return ids.filter(a => ids.some(b => a !== b && m.porId[a].fila === m.porId[b].fila && (!pasillo || m.porId[a].si === m.porId[b].si) && Math.abs(g.pos[a].x - g.pos[b].x) <= LADO));
  };

  // Sillas extra para cuando no alcanzan los puestos separados: las que quedaron
  // fuera por el patrón, la fila por medio o la pared (nunca las bloqueadas a mano).
  // Se ordenan por fila desde la pizarra: los alumnos que quedan lado a lado
  // se sientan adelante, donde se les vigila mejor.
  S.extras = function (m, ev) {
    const porFila = new Map();
    m.asientos.forEach(a => {
      const e = ev.porId[a.id];
      if (e.disponible || e.motivo === 'manual') return;
      if (!porFila.has(a.fila)) porFila.set(a.fila, []);
      porFila.get(a.fila).push(a);
    });
    // Con la separación inteligente, en cada fila primero las sillas que quedan junto a menos alumnos
    // (por ejemplo, la de la pared, que tiene un solo vecino).
    const vecinosUsados = a => {
      if (!ev.v2) return 0;
      const g = geoDe(m);
      return m.asientos.filter(b => b.fila === a.fila && b.id !== a.id && ev.porId[b.id].disponible && Math.abs(g.pos[b.id].x - g.pos[a.id].x) <= LADO).length;
    };
    return [...porFila.keys()].sort((a, b) => a - b).map(f => {
      const l = porFila.get(f).sort(ordenLR);
      if (ev.v2) { const v = new Map(l.map(a => [a.id, vecinosUsados(a)])); l.sort((a, b) => v.get(a.id) - v.get(b.id)); }
      return { fila: f, puestos: l };
    });
  };
  S.nExtras = (m, ev) => S.extras(m, ev).reduce((t, f) => t + f.puestos.length, 0);

  // Orden en que se ocupan n puestos.
  //   'adelante': desde la pizarra hacia atrás, filas completas.
  //   'repartir': cada fila recibe una parte proporcional, para usar toda la sala.
  // Si n supera los puestos disponibles, se suman sillas extra desde la primera fila.
  S.llenar = function (m, ev, n, modo) {
    const disp = m.asientos.filter(a => ev.porId[a.id].disponible);
    const porFila = new Map();
    disp.forEach(a => { if (!porFila.has(a.fila)) porFila.set(a.fila, []); porFila.get(a.fila).push(a); });
    const filas = [...porFila.keys()].sort((a, b) => a - b);
    filas.forEach(f => porFila.get(f).sort(ordenLR));
    let faltan = Math.max(0, (n | 0) - disp.length);
    n = Math.max(0, Math.min(n | 0, disp.length));
    const cuota = new Map();
    if (modo === 'repartir') {
      let asignado = 0;
      const restos = [];
      filas.forEach(f => {
        const exacto = n * porFila.get(f).length / disp.length;
        const base = Math.floor(exacto);
        cuota.set(f, base); asignado += base;
        restos.push({ f, r: exacto - base });
      });
      restos.sort((a, b) => (b.r - a.r) || (a.f - b.f));
      for (let i = 0; i < n - asignado; i++) cuota.set(restos[i].f, cuota.get(restos[i].f) + 1);
    } else {
      let resto = n;
      filas.forEach(f => { const c = Math.min(resto, porFila.get(f).length); cuota.set(f, c); resto -= c; });
    }
    const orden = [];
    filas.forEach(f => { const q = cuota.get(f); if (q > 0) orden.push(...(modo === 'repartir' ? espaciar(porFila.get(f), q) : haciaElPasillo(m, porFila.get(f), q))); });
    for (const { puestos } of S.extras(m, ev)) {
      if (faltan <= 0) break;
      const q = Math.min(faltan, puestos.length);
      const t = ev.v2 ? puestos.slice(0, q) : espaciar(puestos, q);
      orden.push(...t); faltan -= t.length;
    }
    return orden.map(a => a.id);
  };
})();
