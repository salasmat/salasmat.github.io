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
     problematico  alumnos que algún profesor marcó como problemáticos: cerca de
                la pizarra, lo más lejos posible entre sí y repartidos entre las salas
     movilidad  alumnos con movilidad reducida: lo más cerca posible de la
                puerta (si la sala no la tiene indicada, primera fila, en la orilla)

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
      // Los problemáticos se reparten parejo en la secuencia: así cada sala recibe su parte.
      const pr = barajar(alumnos.filter(prob), r), resto = intercalar(alumnos.filter(a => !prob(a)), r);
      const seq = resto.slice();
      pr.forEach((a, i) => seq.splice(Math.min(seq.length, Math.round((i + 0.5) * (resto.length + pr.length) / pr.length - 0.5)), 0, a));
      const cuotas = cfg.llenarSalas === 'orden' ? cuotasEnOrden(caps, seq.length) : cuotasProporcionales(caps, seq.length);
      let p = 0;
      cuotas.forEach((q, i) => { porSala[i] = seq.slice(p, p + q); p += q; });
    }
    const sentados = new Set(porSala.flat().map(a => a.id));
    return { porSala, sinPuesto: alumnos.filter(a => !sentados.has(a.id)) };
  }

  // Distancia (en anchos de silla) de un puesto a la puerta de la sala.
  // Sin puerta indicada: primera fila y en la orilla, donde no hay que pasar entre bancos.
  S.distPuerta = function (g, pid, puerta) {
    const p = g.pos[pid];
    if (!puerta) return p.y + Math.min(p.x, g.ancho - 1 - p.x);
    const x = /izq$/.test(puerta) ? 0 : g.ancho - 1, y = /^ad/.test(puerta) ? 0 : g.alto - 1;
    return Math.abs(p.x - x) + Math.abs(p.y - y);
  };

  // ---------- sentar a los alumnos de una sala ----------
  // Problemático (las evaluaciones antiguas traían la marca «adelante», que se trata igual).
  const prob = a => !!(a.problematico || a.adelante);

  function costoPar(A, B, R, hist) {
    let c = 0;
    if (A.curso === B.curso) {
      c += R.curso;
      if (A.paralelo === B.paralelo) c += R.paralelo;
    }
    if (R.apellido && A._ap.some(x => B._ap.includes(x))) c += R.apellido;
    if (R.historial && hist.has(clavePar(A.id, B.id))) c += R.historial;
    if (R.problematico && prob(A) && prob(B)) c += R.problematico * 4;
    return c;
  }

  function sentar(sala, alumnos, R, hist, r) {
    const m = sala.m;
    const puestos = S.llenar(m, sala.ev, alumnos.length, sala.llenado || 'adelante');
    const n = puestos.length;
    // Con alumnos de movilidad reducida, los puestos más cercanos a la puerta entran siempre en juego
    // (reemplazan a los últimos del orden de llenado).
    const nMov = alumnos.filter(a => a.movilidad).length;
    const geo = nMov && n ? S.geometria(m) : null;
    if (geo) {
      const d = id => S.distPuerta(geo, id, sala.puerta);
      const cerca = m.asientos.filter(a => sala.ev.porId[a.id].disponible).map(a => a.id).sort((x, y) => d(x) - d(y)).slice(0, Math.min(nMov, n));
      const usados = new Set(puestos), fijos = new Set(cerca);
      let k = n - 1;
      cerca.forEach(id => {
        if (usados.has(id)) return;
        while (k >= 0 && fijos.has(puestos[k])) k--;
        if (k < 0) return;
        usados.delete(puestos[k]); puestos[k] = id; usados.add(id); k--;
      });
    }
    const distP = geo ? puestos.map(id => S.distPuerta(geo, id, sala.puerta)) : null;
    if (!n) return { asignacion: {}, costo: 0, metricas: metricasVacias() };
    const { aristas, rango } = S.vecinos(m, puestos);
    const idx = new Map(puestos.map((id, i) => [id, i]));
    const ady = puestos.map(() => []);
    aristas.forEach(([a, b, w]) => { const i = idx.get(a), j = idx.get(b); ady[i].push([j, w]); ady[j].push([i, w]); });
    const filaR = puestos.map(id => rango.get(m.porId[id].fila));
    const al = barajar(alumnos.slice(0, n), r);   // al[i] = alumno en el puesto i

    // Problemáticos: además de no quedar vecinos, se alejan entre sí dentro de un radio de unas 4 sillas.
    const hayProb = alumnos.filter(prob).length > 1;
    const cerca = puestos.map(() => []);
    if (hayProb) {
      const g = S.geometria(m);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const a = g.pos[puestos[i]], b = g.pos[puestos[j]], d = Math.hypot(a.x - b.x, (a.y - b.y) * 0.8);
        if (d < 4.2) { const w = (4.2 - d) / 4.2; cerca[i].push([j, w]); cerca[j].push([i, w]); }
      }
    }
    const propio = (i) => (R.problematico && prob(al[i]) ? R.problematico * 3 * filaR[i] : 0) + (distP && R.movilidad && al[i].movilidad ? R.movilidad * distP[i] : 0);
    const lejos = (i) => { let c = 0; if (hayProb && prob(al[i])) cerca[i].forEach(([j, w]) => { if (prob(al[j])) c += R.problematico * 3 * w; }); return c; };
    const local = (i) => { let c = propio(i) + lejos(i); ady[i].forEach(([j, w]) => { c += w * costoPar(al[i], al[j], R, hist); }); return c; };
    let total = 0;
    for (let i = 0; i < n; i++) total += propio(i) + lejos(i) / 2;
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

  function metricasVacias() { return { alLado: 0, pegados: 0, mismoParalelo: 0, mismoCurso: 0, apellido: 0, repetidos: 0, problematicoFilaMedia: null, problematicosJuntos: 0 }; }
  function medir(puestos, aristas, idx, al, filaR, hist) {
    const mt = metricasVacias();
    aristas.forEach(([a, b, w]) => {
      const A = al[idx.get(a)], B = al[idx.get(b)];
      if (w >= 1) {
        mt.alLado++;
        if (w > 1) mt.pegados++;
        if (A.curso === B.curso) { mt.mismoCurso++; if (A.paralelo === B.paralelo) mt.mismoParalelo++; }
        if (A._ap.some(x => B._ap.includes(x))) mt.apellido++;
        if (prob(A) && prob(B)) mt.problematicosJuntos++;
      }
      if (w >= 0.6 && hist.has(clavePar(A.id, B.id))) mt.repetidos++;
    });
    const filas = [];
    al.forEach((A, i) => { if (prob(A)) filas.push(filaR[i] + 1); });
    if (filas.length) mt.problematicoFilaMedia = filas.reduce((a, b) => a + b, 0) / filas.length;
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

  S.REGLAS_BASE = { paralelo: 3, curso: 2, apellido: 4, historial: 6, problematico: 5, movilidad: 8 };

  /* cfg = {
       alumnos: [{ id, nombre, curso, paralelo, apellidos?, problematico?, movilidad?, excluir? }],
       salas:   [{ codigo, opciones, llenado: 'adelante'|'repartir' }],
       reparto: 'mezclado' | 'paralelo' | 'curso',
       llenarSalas: 'parejo' | 'orden',
       reglas:  { paralelo, curso, apellido, historial, problematico, movilidad },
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
      return Object.assign({}, s, { m, ev, cap: ev.disponibles, extra: 0, puerta: s.puerta != null ? s.puerta : ((s.opciones && s.opciones.puerta) || '') });
    });
    asignarExtras(salas, alumnos.length);
    const { porSala, sinPuesto } = repartir(salas, alumnos, cfg, r);
    const res = salas.map((s, i) => {
      const x = sentar(s, porSala[i], R, hist, r);
      return { codigo: s.codigo, capacidad: s.cap, extra: s.extra, asignacion: x.asignacion, costo: x.costo, metricas: x.metricas };
    });
    return { semilla: String(cfg.semilla), salas: res, extra: salas.reduce((t, s) => t + s.extra, 0), sinPuesto: sinPuesto.map(a => a.id), excluidos: cfg.alumnos.filter(a => a.excluir).map(a => a.id) };
  };

  /* Ubicar solo a los nuevos: deja a todos donde están y sienta a los alumnos que
     llegaron a la lista (y a los que habían quedado sin puesto) en los puestos libres
     que menos rompen las reglas de mezcla. Si no quedan puestos libres, usa sillas
     extra desde la primera fila. Cambia cfg.resultado y devuelve { ubicados, sinPuesto }.
     cfg = { resultado, nuevos: [alumno], porId: { id: alumno }, salas: [{ codigo, opciones }],
             reglas, historial, semilla } */
  S.ubicarNuevos = function (cfg) {
    const r = S.rng(cfg.semilla || Date.now());
    const R = Object.assign({}, S.REGLAS_BASE, cfg.reglas || {});
    const hist = new Set((cfg.historial || []).map(([a, b]) => clavePar(a, b)));
    const prep = a => Object.assign({}, a, { _ap: S.apellidosDe(a) });
    const porId = {};
    Object.keys(cfg.porId).forEach(id => { porId[id] = prep(cfg.porId[id]); });
    const salas = cfg.salas.map(s => {
      const res = cfg.resultado.salas.find(x => x.codigo === s.codigo);
      if (!res) return null;
      const m = S.modelo(s.codigo), ev = S.evaluar(m, s.opciones || S.opcionesBase());
      return { m, ev, res, g: S.geometria(m), puerta: (s.opciones && s.opciones.puerta) || '' };
    }).filter(Boolean);
    // Primero los de movilidad reducida, después los problemáticos, después el resto (al azar).
    const prioridad = a => (a.movilidad ? 2 : prob(a) ? 1 : 0);
    const nuevos = barajar(cfg.nuevos.map(prep), r).sort((x, y) => prioridad(y) - prioridad(x));
    const sinPuesto = [], ubicados = [];
    const costo = (al, s, pid) => {
      const ids = Object.keys(s.res.asignacion).concat(pid);
      let c = 0;
      S.vecinos(s.m, ids).aristas.forEach(([x, y, w]) => {
        if (x !== pid && y !== pid) return;
        const B = porId[s.res.asignacion[x === pid ? y : x]];
        if (B) c += w * costoPar(al, B, R, hist);
      });
      const fila = s.m.porId[pid].fila - 1;
      if (R.problematico && prob(al)) {
        c += R.problematico * 3 * fila;
        const g = s.g, p = g.pos[pid];
        Object.keys(s.res.asignacion).forEach(q => { const B = porId[s.res.asignacion[q]], b = g.pos[q];
          if (B && prob(B) && b) { const d = Math.hypot(p.x - b.x, (p.y - b.y) * 0.8); if (d < 4.2) c += R.problematico * 3 * (4.2 - d) / 4.2; } });
      }
      if (R.movilidad && al.movilidad) c += R.movilidad * S.distPuerta(s.g, pid, s.puerta);
      // Desempate: la sala menos llena y, dentro de ella, más cerca de la pizarra.
      return c + 0.5 * Object.keys(s.res.asignacion).length / Math.max(1, s.ev.disponibles) + 0.01 * fila + r() * 0.001;
    };
    nuevos.forEach(al => {
      let mejor = null;
      const probar = extra => salas.forEach(s => {
        const ocup = s.res.asignacion;
        const libres = extra
          ? S.extras(s.m, s.ev).flatMap(f => f.puestos.map(p => p.id)).filter(id => !ocup[id]).slice(0, 12)
          : s.m.asientos.filter(p => s.ev.porId[p.id].disponible && !ocup[p.id]).map(p => p.id);
        libres.forEach(pid => { const c = costo(al, s, pid); if (!mejor || c < mejor.c) mejor = { c, s, pid }; });
      });
      probar(false);
      if (!mejor) probar(true);
      if (mejor) { mejor.s.res.asignacion[mejor.pid] = al.id; ubicados.push(al.id); }
      else sinPuesto.push(al.id);
    });
    return { ubicados, sinPuesto };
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
