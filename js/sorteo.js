/* =====================================================================
   Motor de sorteo
   1) Reparte a los alumnos entre las salas elegidas.
   2) En cada sala elige los puestos (según patrón, pared, bloqueos y
      modo de llenado) y sienta a los alumnos buscando la distribución
      que menos rompe las reglas de mezcla.

   Reglas (peso 0 = apagada):
     paralelo   vecinos del mismo curso y paralelo
     curso      vecinos del mismo curso (útil con dos cursos en una sala)
     apellido   vecinos con un apellido en común (posibles hermanos o primos)
     historial  vecinos que ya se sentaron juntos en un sorteo anterior
     adelante   alumnos marcados «ubicar adelante»: cerca de la pizarra y
                separados entre sí

   «Vecino» = el puesto ocupado más cercano en la misma fila, sin pasillo
   de por medio (peso 1; 1,5 si la silla es contigua), el de adelante o
   atrás (0,6) y la diagonal (0,35).
   Si no alcanzan los puestos separados, se suman sillas extra (las que el
   patrón dejaba libres) desde la primera fila de cada sala: los alumnos que
   quedan pegados se sientan adelante.
   Todo es reproducible: la misma semilla da el mismo resultado.
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Salas = window.Salas || {};

  // ---------- azar reproducible ----------
  function h32(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  S.rng = function (semilla) {
    let a = h32(String(semilla)) || 1;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  function barajar(a, r) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  S.normalizar = norm;

  // Apellidos probables. Si el Excel los trae separados se usan esos; si no, las dos últimas palabras.
  S.apellidosDe = function (al) {
    if (al.apellidos && al.apellidos.length) return al.apellidos.map(norm).filter(Boolean);
    const t = norm(al.nombre).split(/\s+/).filter(Boolean);
    if (t.length <= 1) return [];
    return t.length === 2 ? [t[1]] : t.slice(-2);
  };

  const clavePar = (a, b) => (a < b ? a + '|' + b : b + '|' + a);

  // ---------- vecinos entre puestos ocupados ----------
  S.vecinos = function (m, ids) {
    const g = S.geometria(m);
    const lista = ids.map(id => m.porId[id]);
    const filas = [...new Set(lista.map(a => a.fila))].sort((a, b) => a - b);
    const rango = new Map(filas.map((f, i) => [f, i]));
    const aristas = [];
    const pasillo = m.sala.separacion === 'pasillo';
    // Al lado: el ocupado más cercano en la misma fila y la misma zona.
    filas.forEach(f => {
      const enFila = lista.filter(a => a.fila === f).sort((a, b) => g.pos[a.id].x - g.pos[b.id].x);
      for (let i = 1; i < enFila.length; i++) {
        const a = enFila[i - 1], b = enFila[i];
        if (pasillo && a.si !== b.si) continue;
        // Pegados (silla contigua, sin espacio entre medio) pesan más que separados por una silla.
        const dx = Math.abs(g.pos[a.id].x - g.pos[b.id].x);
        if (dx <= 2.4) aristas.push([a.id, b.id, dx <= 1.2 ? 1.5 : 1]);
      }
    });
    // Adelante, atrás y diagonal: en la siguiente fila ocupada.
    lista.forEach(a => {
      const r = rango.get(a.fila);
      lista.forEach(b => {
        if (rango.get(b.fila) !== r + 1) return;
        if (pasillo && a.si !== b.si) return;
        const dx = Math.abs(g.pos[a.id].x - g.pos[b.id].x);
        if (dx <= 0.6) aristas.push([a.id, b.id, 0.6]);
        else if (dx <= 1.35) aristas.push([a.id, b.id, 0.35]);
      });
    });
    return { aristas, rango };
  };

  // ---------- reparto entre salas ----------
  function cuotasProporcionales(caps, n) {
    const total = caps.reduce((a, b) => a + b, 0);
    if (!total) return caps.map(() => 0);
    n = Math.min(n, total);
    const exactos = caps.map(c => n * c / total);
    const out = exactos.map(Math.floor);
    let falta = n - out.reduce((a, b) => a + b, 0);
    const orden = exactos.map((e, i) => i).sort((i, j) => (exactos[j] - out[j]) - (exactos[i] - out[i]) || i - j);
    for (let k = 0; falta > 0 && k < orden.length * 2; k++) { const i = orden[k % orden.length]; if (out[i] < caps[i]) { out[i]++; falta--; } }
    return out;
  }
  function cuotasEnOrden(caps, n) {
    return caps.map(c => { const q = Math.min(c, n); n -= q; return q; });
  }
  const grupoDe = (al, modo) => (modo === 'curso' ? al.curso : al.curso + ' · ' + al.paralelo);

  // Intercala grupos barajados: cada tramo de la secuencia trae alumnos de todos los grupos.
  function intercalar(alumnos, r) {
    const grupos = new Map();
    alumnos.forEach(a => { const k = grupoDe(a, 'paralelo'); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(a); });
    // Cada alumno recibe una posición proporcional dentro de su grupo; se ordena por esa posición.
    const marcados = [];
    [...grupos.values()].forEach(l => barajar(l.slice(), r).forEach((a, i, arr) => marcados.push({ a, p: (i + r()) / arr.length })));
    return marcados.sort((x, y) => x.p - y.p).map(x => x.a);
  }

  function repartir(salas, alumnos, cfg, r) {
    const caps = salas.map(s => s.cap);
    const porSala = salas.map(() => []);
    if (cfg.reparto === 'paralelo' || cfg.reparto === 'curso') {
      const grupos = new Map();
      barajar(alumnos.slice(), r).forEach(a => { const k = grupoDe(a, cfg.reparto); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(a); });
      const resto = caps.slice();
      [...grupos.values()].sort((a, b) => b.length - a.length).forEach(g => {
        let cola = g.slice();
        while (cola.length) {
          // La sala donde cabe entero (la más justa, o la primera si se llena en orden); si no cabe en ninguna, la más libre.
          const caben = resto.map((c, i) => i).filter(i => resto[i] >= cola.length);
          let i;
          if (caben.length) i = cfg.llenarSalas === 'orden' ? caben[0] : caben.sort((x, y) => resto[x] - resto[y])[0];
          else i = resto.map((c, k) => k).sort((x, y) => resto[y] - resto[x])[0];
          const q = Math.min(resto[i], cola.length);
          if (!q) break;
          porSala[i].push(...cola.slice(0, q)); resto[i] -= q; cola = cola.slice(q);
        }
      });
    } else {
      const seq = intercalar(alumnos, r);
      const cuotas = cfg.llenarSalas === 'orden' ? cuotasEnOrden(caps, seq.length) : cuotasProporcionales(caps, seq.length);
      let p = 0;
      cuotas.forEach((q, i) => { porSala[i] = seq.slice(p, p + q); p += q; });
    }
    const sentados = new Set(porSala.flat().map(a => a.id));
    return { porSala, sinPuesto: alumnos.filter(a => !sentados.has(a.id)) };
  }

  // ---------- sentar a los alumnos de una sala ----------
  function costoPar(A, B, R, hist) {
    let c = 0;
    if (A.curso === B.curso) {
      c += R.curso;
      if (A.paralelo === B.paralelo) c += R.paralelo;
    }
    if (R.apellido && A._ap.some(x => B._ap.includes(x))) c += R.apellido;
    if (R.historial && hist.has(clavePar(A.id, B.id))) c += R.historial;
    if (R.adelante && A.adelante && B.adelante) c += R.adelante * 4;
    return c;
  }

  function sentar(sala, alumnos, R, hist, r) {
    const m = sala.m;
    const puestos = S.llenar(m, sala.ev, alumnos.length, sala.llenado || 'adelante');
    const n = puestos.length;
    if (!n) return { asignacion: {}, costo: 0, metricas: metricasVacias() };
    const { aristas, rango } = S.vecinos(m, puestos);
    const idx = new Map(puestos.map((id, i) => [id, i]));
    const ady = puestos.map(() => []);
    aristas.forEach(([a, b, w]) => { const i = idx.get(a), j = idx.get(b); ady[i].push([j, w]); ady[j].push([i, w]); });
    const filaR = puestos.map(id => rango.get(m.porId[id].fila));
    const al = barajar(alumnos.slice(0, n), r);   // al[i] = alumno en el puesto i

    const propio = (i) => (R.adelante && al[i].adelante ? R.adelante * 3 * filaR[i] : 0);
    const local = (i) => { let c = propio(i); ady[i].forEach(([j, w]) => { c += w * costoPar(al[i], al[j], R, hist); }); return c; };
    let total = 0;
    for (let i = 0; i < n; i++) total += propio(i);
    aristas.forEach(([a, b, w]) => { total += w * costoPar(al[idx.get(a)], al[idx.get(b)], R, hist); });

    // Recocido simulado: intercambios de dos alumnos.
    const iters = Math.min(80000, Math.max(4000, n * 600));
    let T = 2.0;
    const enfriar = Math.pow(0.005 / T, 1 / iters);
    for (let k = 0; k < iters && n > 1; k++, T *= enfriar) {
      const i = Math.floor(r() * n), j = Math.floor(r() * n);
      if (i === j) continue;
      const antes = local(i) + local(j);
      let t = al[i]; al[i] = al[j]; al[j] = t;
      // Si i y j son vecinos, su arista aparece antes y después con el mismo valor y se cancela.
      const delta = local(i) + local(j) - antes;
      if (delta <= 0 || r() < Math.exp(-delta / T)) total += delta;
      else { t = al[i]; al[i] = al[j]; al[j] = t; }
    }

    const asignacion = {};
    puestos.forEach((id, i) => { asignacion[id] = al[i].id; });
    return { asignacion, costo: total, metricas: medir(puestos, aristas, idx, al, filaR, hist) };
  }

  function metricasVacias() { return { alLado: 0, pegados: 0, mismoParalelo: 0, mismoCurso: 0, apellido: 0, repetidos: 0, adelanteFilaMedia: null, adelanteJuntos: 0 }; }
  function medir(puestos, aristas, idx, al, filaR, hist) {
    const mt = metricasVacias();
    aristas.forEach(([a, b, w]) => {
      const A = al[idx.get(a)], B = al[idx.get(b)];
      if (w >= 1) {
        mt.alLado++;
        if (w > 1) mt.pegados++;
        if (A.curso === B.curso) { mt.mismoCurso++; if (A.paralelo === B.paralelo) mt.mismoParalelo++; }
        if (A._ap.some(x => B._ap.includes(x))) mt.apellido++;
        if (A.adelante && B.adelante) mt.adelanteJuntos++;
      }
      if (w >= 0.6 && hist.has(clavePar(A.id, B.id))) mt.repetidos++;
    });
    const filas = [];
    al.forEach((A, i) => { if (A.adelante) filas.push(filaR[i] + 1); });
    if (filas.length) mt.adelanteFilaMedia = filas.reduce((a, b) => a + b, 0) / filas.length;
    return mt;
  }

  // Pares de vecinos (al lado y adelante/atrás) de un resultado: sirven como historial del siguiente sorteo.
  S.paresDeVecinos = function (resultado) {
    const out = [];
    resultado.salas.forEach(s => {
      const m = S.modelo(s.codigo), ids = Object.keys(s.asignacion);
      S.vecinos(m, ids).aristas.forEach(([a, b, w]) => { if (w >= 0.6) out.push([s.asignacion[a], s.asignacion[b]]); });
    });
    return out;
  };

  // Vuelve a medir un resultado (por ejemplo, después de cambios hechos a mano). Actualiza s.metricas de cada sala.
  S.medirResultado = function (resultado, porId, historial) {
    const hist = new Set((historial || []).map(([a, b]) => clavePar(a, b)));
    resultado.salas.forEach(s => {
      const ids = Object.keys(s.asignacion);
      if (!ids.length) { s.metricas = metricasVacias(); return; }
      const m = S.modelo(s.codigo);
      const { aristas, rango } = S.vecinos(m, ids);
      const idx = new Map(ids.map((id, i) => [id, i]));
      const al = ids.map(id => { const a = porId[s.asignacion[id]] || { id: s.asignacion[id], nombre: '' }; return Object.assign({}, a, { _ap: S.apellidosDe(a) }); });
      const filaR = ids.map(id => rango.get(m.porId[id].fila));
      s.metricas = medir(ids, aristas, idx, al, filaR, hist);
    });
    return resultado;
  };

  S.REGLAS_BASE ={ paralelo: 3, curso: 2, apellido: 4, historial: 6, adelante: 5 };

  /* cfg = {
       alumnos: [{ id, nombre, curso, paralelo, apellidos?, adelante?, excluir? }],
       salas:   [{ codigo, opciones, llenado: 'adelante'|'repartir' }],
       reparto: 'mezclado' | 'paralelo' | 'curso',
       llenarSalas: 'parejo' | 'orden',
       reglas:  { paralelo, curso, apellido, historial, adelante },
       historial: [[idA, idB], ...],
       semilla: 'texto'
     } */
  S.sortear = function (cfg) {
    const r = S.rng(cfg.semilla || Date.now());
    const R = Object.assign({}, S.REGLAS_BASE, cfg.reglas || {});
    const hist = new Set((cfg.historial || []).map(([a, b]) => clavePar(a, b)));
    const alumnos = cfg.alumnos.filter(a => !a.excluir).map(a => Object.assign({}, a, { _ap: S.apellidosDe(a) }));
    const salas = cfg.salas.map(s => {
      const m = S.modelo(s.codigo);
      const ev = S.evaluar(m, s.opciones || S.opcionesBase());
      return Object.assign({}, s, { m, ev, cap: ev.disponibles, extra: 0 });
    });
    asignarExtras(salas, alumnos.length);
    const { porSala, sinPuesto } = repartir(salas, alumnos, cfg, r);
    const res = salas.map((s, i) => {
      const x = sentar(s, porSala[i], R, hist, r);
      return { codigo: s.codigo, capacidad: s.cap, extra: s.extra, asignacion: x.asignacion, costo: x.costo, metricas: x.metricas };
    });
    return { semilla: String(cfg.semilla), salas: res, extra: salas.reduce((t, s) => t + s.extra, 0), sinPuesto: sinPuesto.map(a => a.id), excluidos: cfg.alumnos.filter(a => a.excluir).map(a => a.id) };
  };

  // Si los alumnos no caben en los puestos separados, reparte las sillas extra
  // entre las salas fila por fila desde la pizarra (fila 1 de todas, luego la 2...),
  // y dentro de cada fila de forma pareja. Aumenta la capacidad de cada sala.
  function asignarExtras(salas, n) {
    let faltan = n - salas.reduce((t, s) => t + s.cap, 0);
    if (faltan <= 0) return;
    const items = [];
    salas.forEach((s, i) => S.extras(s.m, s.ev).forEach(f => f.puestos.forEach((p, j, arr) => items.push({ i, fila: f.fila, k: (j + 0.5) / arr.length }))));
    items.sort((a, b) => (a.fila - b.fila) || (a.k - b.k) || (a.i - b.i));
    items.slice(0, faltan).forEach(x => { salas[x.i].extra++; salas[x.i].cap++; });
  };
})();
