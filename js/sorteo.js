/* =====================================================================
   Motor de sorteo
   1) Reparte a los alumnos entre las salas elegidas.
   2) En cada sala hace el plano: qué curso y paralelo va en cada puesto.
   3) Sienta a los alumnos en los puestos de su curso y paralelo.

   El plano (planificar)
     1.º Cada columna es de un solo curso, mientras se pueda: las pruebas se
     entregan al primero y pasan hacia atrás. Solo se mezcla una columna cuando
     lo que queda de un curso no alcanza para llenarla.
     2.º Las columnas de cursos distintos se alternan: al lado y en diagonal queda
     gente de otro curso; adelante y atrás, del mismo, y ahí solo se ve una espalda. Si hay un solo curso, se alternan sus paralelos.
     Si todos caben separados se usan los puestos separados, desde la pizarra.
     Pasillo antes que pared: a igualdad de lo demás se llenan las columnas del pasillo
     y las de la pared quedan con los menos posibles.
     Si no caben, el plano elige también las sillas: agrega columnas desde la
     pizarra hacia atrás donde queden al lado cursos distintos, y evita que
     alguien quede con un compañero a cada lado. En las salas configuradas a mano
     se respetan los puestos elegidos y solo se agregan sillas.

   Reglas (peso 0 = apagada):
     paralelo   vecinos del mismo curso y paralelo
     curso      vecinos del mismo curso (útil con dos cursos en una sala)
     apellido   vecinos con un apellido en común (posibles hermanos o primos)
     historial  vecinos que ya se sentaron juntos en un sorteo anterior

   Antes del sorteo se apartan los puestos de quienes tienen un lugar definido:
     movilidad  alumnos con movilidad reducida: siempre en la primera fila, en la
                silla más cercana a la puerta (si no está indicada, en la orilla)
     problematico  alumnos que suelen copiar: donde más rápido se les ve y se llega
                a ellos. Primero las sillas que dan al pasillo en las primeras 4 filas,
                desde la pizarra; después las demás de las filas 1 y 2. Se reparten
                entre las salas. No se les deja un vacío especial al lado, para que
                no se note la marca; de su lado queda gente de otro curso, como con
                todos, y se evita más que haya alguien con su mismo apellido.

   «Vecino» = el puesto ocupado más cercano en la misma fila, sin pasillo
   de por medio (peso 1; 1,5 si la silla es contigua; 0,5 si hay dos sillas
   vacías entre medio), el de adelante o atrás (0,6) y la diagonal (0,35 a una
   silla; 0,2 a dos).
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
        if (dx <= 3.5) aristas.push([a.id, b.id, dx <= 1.2 ? 1.5 : dx <= 2.4 ? 1 : 0.5]);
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
        else if (dx <= 2.4) aristas.push([a.id, b.id, 0.2]);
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
      // Quienes tienen un lugar definido se reparten parejo en la secuencia: así cada sala recibe su parte.
      const seq = intercalar(alumnos.filter(a => !prob(a) && !a.movilidad), r);
      const insertar = l => { const total = seq.length + l.length; barajar(l, r).forEach((a, i) => seq.splice(Math.min(seq.length, Math.round((i + 0.5) * total / l.length - 0.5)), 0, a)); };
      insertar(alumnos.filter(a => a.movilidad));
      insertar(alumnos.filter(a => prob(a) && !a.movilidad));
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
    // Junto a quien suele copiar pesa más que haya alguien conocido.
    return prob(A) || prob(B) ? c * 2 : c;
  }

  // Puestos para movilidad reducida: primera fila, los más cercanos a la puerta. Si en la primera
  // fila no quedan puestos separados se usa otra silla de esa fila (nunca las bloqueadas a mano).
  function puestosMovilidad(m, ev, g, puerta, k) {
    const d = a => S.distPuerta(g, a.id, puerta);
    const junto = a => (ev.porId[a.id].disponible ? 0 : 1);
    return m.asientos.filter(a => ev.porId[a.id].disponible || (a.fila === 1 && ev.porId[a.id].motivo !== 'manual'))
      .sort((x, y) => x.fila - y.fila || junto(x) - junto(y) || d(x) - d(y)).slice(0, k).map(a => a.id);
  }

  // Orden de los puestos para quienes suelen copiar, del más visible al menos (menor = mejor):
  //   hasta 4      silla que da al pasillo, filas 1 a 4
  //   10 y 11      las demás sillas de las filas 1 y 2
  //   20 o más     el resto, desde la pizarra
  const FILAS_PASILLO = 4;
  function notaVigilancia(m, ev, pid) {
    const a = m.porId[pid], p = S.alPasillo(m).get(pid);
    // Da al pasillo: es la silla del pasillo o la siguiente, si la del pasillo no se usa.
    const da = p.d <= 1 && !p.entre.some(id => ev.porId[id].disponible);
    if (da && a.fila <= FILAS_PASILLO) return a.fila - 1;
    if (a.fila <= 2) return 9 + a.fila + 0.01 * Math.min(p.d, 9);
    return 20 + a.fila + (da ? 0 : 0.5) + 0.01 * Math.min(p.d, 9);
  }
  // Si hay otro igual de cerca de la pizarra, se prefiere el que no queda detrás de otro problemático (uno taparía al otro).
  const tapado = (m, g, pid, otros) => otros.some(q => Math.abs(m.porId[q].fila - m.porId[pid].fila) === 1 && Math.abs(g.pos[q].x - g.pos[pid].x) < 0.6);
  function puestosVigilados(m, ev, g, ocupados, k, r) {
    const cand = barajar(m.asientos.filter(a => ev.porId[a.id].disponible && !ocupados.has(a.id)).map(a => a.id), r), out = [];
    while (out.length < k && cand.length) {
      let mejor = 0, nota = Infinity;
      cand.forEach((pid, i) => { const v = notaVigilancia(m, ev, pid) + (tapado(m, g, pid, out) ? 0.5 : 0); if (v < nota) { nota = v; mejor = i; } });
      out.push(cand.splice(mejor, 1)[0]);
    }
    return out;
  }

  // ---------- plano por columnas de curso y paralelo ----------
  // Costos de dos puestos ocupados. «igual»: si son del mismo curso (la misma prueba);
  // «cerca»: aunque sean de cursos distintos. Distancias en anchos de silla.
  function costoPuestos(dx, df) {
    if (df === 0) {
      if (dx <= 1.2) return { igual: 3, cerca: 1, lado: true };
      if (dx <= 1.6) return { igual: 2.5, cerca: 0.8, lado: true };
      if (dx <= 2.4) return { igual: 1, cerca: 0.1 };
      if (dx <= 3.5) return { igual: 0.35, cerca: 0 };
    } else if (df === 1 && dx > 0.6) {
      if (dx <= 1.35) return { igual: 1.5, cerca: 0.05 };
      if (dx <= 1.6) return { igual: 1.2, cerca: 0.05 };
      if (dx <= 2.4) return { igual: 0.1, cerca: 0 };
    }
    return null;
  }
  const AMBOS_LADOS = 0.8;   // alguien con un compañero a cada lado
  const HUECO = 2.5;         // cada silla vacía con alguien más atrás en su columna: las columnas parten adelante y siguen derecho
  // Columna que cambia de curso de una fila a otra: es lo que más se evita, para que las pruebas se entreguen
  // al primero de la columna y pasen hacia atrás. Entre paralelos del mismo curso la prueba es la misma.
  const costoCambio = (mismoCurso, varios) => (!mismoCurso ? 8 : varios ? 0.4 : 1);
  const SOLO = 2.5;          // un problemático sin nadie al lado cuando el de atrás sí tiene (se notaría)
  const ATRAS = 0.5;         // por cada fila que un problemático se aleja de la pizarra, siempre en el pasillo
  const BUSQUEDAS = 24;      // a lo más, cuántas búsquedas se hacen por sala
  const SACUDIDAS = 24;      // cuántas seguidas sin mejorar antes de darse por satisfecho
  const TAPAR = 0.6;         // un problemático justo detrás de otro
  // Llenar desde la pizarra: lo que cuesta pasar de la primera a la última fila. Pesa menos que un cambio de
  // curso en la columna o que dos del mismo curso lado a lado, y más que casi todo lo demás.
  const FONDO = { separados: 6, juntos: 3 };
  // Pasillo antes que pared: a igualdad de lo demás, los alumnos van en las columnas del pasillo, donde se les ve y
  // se llega a ellos, y las de la pared quedan con los menos posibles.
  const LEJOS = 0.1;         // por cada silla entre el puesto y el pasillo
  const PARED = 0.4;         // el puesto da a la pared
  function orilla(m) {
    if (m._orilla) return m._orilla;
    const pas = S.alPasillo(m), pared = m.individual || S.orillasSonPasillo(m) ? new Set() : S.pared(m, 'ambas');
    return (m._orilla = new Map(m.asientos.map(a => [a.id, LEJOS * Math.min(pas.get(a.id).d, 9) + (pared.has(a.id) ? PARED : 0)])));
  }

  // Cuánto se parecen dos grupos (curso y paralelo) para copiar: 1 = la misma prueba.
  // Con varios cursos, dos paralelos del mismo curso cuentan casi igual que uno solo. Con un solo curso todos
  // tienen la misma prueba: se alternan los paralelos y, si no caben separados, también se evita que queden juntos.
  const OTRO_PARALELO = 0.6;
  function parecido(cursos, varios, juntos) {
    const matriz = f => cursos.map((a, i) => cursos.map((b, j) => f(a === b, i === j)));
    return {
      sim: matriz((curso, igual) => (igual ? 1 : !curso ? 0 : varios ? 0.85 : juntos ? OTRO_PARALELO : 0)),
      cambio: matriz((curso, igual) => (igual ? 0 : costoCambio(curso, varios)))
    };
  }

  /* Decide qué grupo va en cada puesto.
       cand   puestos que se pueden usar
       cuenta cuántos alumnos de cada grupo hay que sentar (sin los fijos)
       sim, cambio   parecido entre grupos y costo de que una columna pase de uno a otro
       fijos  [{ id, tipo, grupo }]: puestos de movilidad reducida (1) y problemáticos (2)
       base   puestos que tienen que quedar ocupados (salas configuradas a mano)
       nota   id -> qué tan vigilado es un puesto: un problemático puede pasar a otro igual de bueno
       fondo  peso de llenar desde la pizarra
       separados  los puestos separados y, si no alcanzan, las sillas de más: otro punto de partida para la búsqueda
     Devuelve el plano: { cand, C, est, tipo, poner } (est[i] = grupo del puesto cand[i], o -1 si queda vacío). */
  function planificar(m, g, cand, cuenta, { sim, cambio }, fijos, base, nota, fondo, separados, r) {
    const pasillo = m.sala.separacion === 'pasillo';
    const A = cand.map(id => m.porId[id]), N = A.length;
    const est = new Int16Array(N).fill(-1), tipo = new Int8Array(N), fija = new Uint8Array(N);
    const idx = new Map(cand.map((id, i) => [id, i]));
    const vj = A.map(() => []), vi = A.map(() => []), vc = A.map(() => []), lados = A.map(() => []);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      if (i === j || (pasillo && A[i].si !== A[j].si)) continue;
      const c = costoPuestos(Math.abs(g.pos[A[i].id].x - g.pos[A[j].id].x), Math.abs(A[i].fila - A[j].fila));
      if (!c) continue;
      vj[i].push(j); vi[i].push(c.igual); vc[i].push(c.cerca);
      if (c.lado) lados[i].push(j);
    }
    // Columnas: cada puesto con el de adelante y el de atrás.
    const cols = new Map();
    A.forEach((a, i) => { const k = a.si + ':' + a.col; if (!cols.has(k)) cols.set(k, []); cols.get(k).push(i); });
    const C = [...cols.values()].map(l => l.sort((x, y) => A[x].fila - A[y].fila));
    const del = new Int16Array(N).fill(-1), det = new Int16Array(N).fill(-1);
    C.forEach(l => l.forEach((i, k) => { if (k) { del[i] = l[k - 1]; det[l[k - 1]] = i; } }));

    // Partida: los fijos, la base y el resto desde la pizarra.
    fijos.forEach(f => { const i = idx.get(f.id); est[i] = f.grupo; tipo[i] = f.tipo; });
    const lista = [];
    cuenta.forEach((c, k) => { for (let q = 0; q < c; q++) lista.push(k); });
    base.forEach(id => { fija[idx.get(id)] = 1; });
    const orden = A.map((_, i) => i).filter(i => est[i] < 0).sort((x, y) => fija[y] - fija[x] || A[x].fila - A[y].fila || x - y);
    // Los que se ocupan, columna por columna: así cada curso parte en columnas completas.
    const nCol = new Int16Array(N);
    C.forEach((l, k) => l.forEach(i => { nCol[i] = k; }));
    const vacia = est.slice();
    const ocupar = l => { est.set(vacia); l.slice(0, lista.length).sort((x, y) => nCol[x] - nCol[y] || A[x].fila - A[y].fila).forEach((i, q) => { est[i] = lista[q]; }); return est.slice(); };
    const sep = new Set(separados.map(id => idx.get(id)));
    const conPatron = ocupar(orden.slice().sort((x, y) => fija[y] - fija[x] || (sep.has(y) ? 1 : 0) - (sep.has(x) ? 1 : 0)));
    const desdeAdelante = ocupar(orden);

    // Problemático sin nadie al lado, cuando el de atrás sí tiene: ese vacío se notaría.
    const conAlguien = i => lados[i].some(z => est[z] >= 0);
    const solo = i => {
      let s = det[i];
      while (s >= 0 && est[s] < 0) s = det[s];
      return s >= 0 && lados[i].length && !conAlguien(i) && conAlguien(s) ? SOLO : 0;
    };
    let marcados = [];   // puestos de los problemáticos
    const solos = () => { let c = 0; marcados.forEach(i => { c += solo(i); }); return c; };

    const porFila = fondo / Math.max(1, Math.max(...A.map(a => a.fila)) - 1);
    const borde = orilla(m), propio = A.map(a => porFila * a.fila + borde.get(a.id));   // lo que cuesta el puesto por sí solo
    // Costo de todo lo que toca a un puesto (al cambiar un solo puesto, la diferencia es exacta).
    const costo = i => {
      const e = est[i], d = del[i], t = det[i];
      // En la columna, el ocupado más cercano adelante y atrás (aunque haya sillas vacías entre medio).
      let p = d, s = t, huecos = 0;
      while (p >= 0 && est[p] < 0) { p = del[p]; huecos++; }
      while (s >= 0 && est[s] < 0) s = det[s];
      if (e < 0) return (s >= 0 ? HUECO : 0) + (p >= 0 && s >= 0 ? cambio[est[p]][est[s]] : 0);
      const S1 = sim[e], J = vj[i], I = vi[i], K = vc[i], L = lados[i];
      let c = propio[i], l = 0;
      for (let q = 0; q < J.length; q++) { const f = est[J[q]]; if (f >= 0) c += K[q] + I[q] * S1[f]; }
      for (let q = 0; q < L.length; q++) {
        const j = L[q];
        if (est[j] < 0) continue;
        l++;
        const M = lados[j];
        for (let z = 0; z < M.length; z++) if (M[z] !== i && est[M[z]] >= 0) c += AMBOS_LADOS;
      }
      if (l > 1) c += AMBOS_LADOS;
      if (s < 0) c += HUECO * huecos;
      if (p >= 0) c += cambio[e][est[p]];
      if (s >= 0) c += cambio[e][est[s]];
      return c;
    };
    const poner = (i, v) => { const a = costo(i); est[i] = v; return costo(i) - a; };
    const puede = (i, j) => est[i] !== est[j] && tipo[i] === tipo[j] && !((est[i] < 0 && fija[j]) || (est[j] < 0 && fija[i]));
    const cambiar = (i, j) => { const x = est[i], y = est[j]; return poner(i, y) + poner(j, x); };
    // Problemáticos: puestos a los que se pueden pasar (igual de vigilados, o cualquiera del pasillo en las
    // primeras filas, con un costo por fila) y cuántos quedan uno detrás de otro.
    const notas = fijos.some(f => f.tipo === 2) ? cand.map(nota) : null;
    const iguales = i => A.map((_, j) => j).filter(j => tipo[j] === 0 && (notas[j] === notas[i] || (notas[j] < FILAS_PASILLO && notas[i] < FILAS_PASILLO)) && !(est[j] < 0 && fija[i]));
    const taparse = i => (del[i] >= 0 && tipo[del[i]] === 2 ? 1 : 0) + (det[i] >= 0 && tipo[det[i]] === 2 ? 1 : 0);
    const mover = (i, j) => {
      let d = ATRAS * (notas[j] - notas[i]) - TAPAR * taparse(i);
      tipo[i] = 0; tipo[j] = 2;
      d += TAPAR * taparse(j);
      return d + cambiar(i, j);
    };

    const hayVacios = lista.length + fijos.length < N, verSolos = hayVacios && fijos.some(f => f.tipo === 2);
    // Costo total del plano, para comparar uno con otro: se vacía silla por silla y se suma lo que baja.
    const valor = () => {
      const copia = est.slice();
      let v = verSolos ? solos() : 0;
      if (notas) { marcados.forEach(i => { v += ATRAS * notas[i]; }); marcados.forEach(i => { v += TAPAR * taparse(i) / 2; }); }
      for (let i = 0; i < N; i++) if (est[i] >= 0) v -= poner(i, -1);
      est.set(copia);
      return v;
    };
    /* Repaso final: mientras algo mejore el plano, se hace. Prueba todos los cambios de dos puestos y todos los
       cambios de un tramo de columna (de una fila a otra) por el mismo tramo de otra columna. */
    const pulir = () => {
      marcados = A.map((_, i) => i).filter(i => tipo[i] === 2);
      let sol = verSolos ? solos() : 0;
      const deshacer = l => { for (let q = l.length; q--;) { const [i, j] = l[q], x = est[i]; est[i] = est[j]; est[j] = x; } };
      const enFila = C.map(l => { const o = []; l.forEach(i => { o[A[i].fila] = i; }); return o; });
      for (let pasada = 0, sigue = true; sigue && pasada < 30; pasada++) {
        sigue = false;
        for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
          if (!puede(i, j)) continue;
          let d = cambiar(i, j);
          const s0 = sol;
          if (verSolos && (est[i] < 0 || est[j] < 0)) { sol = solos(); d += sol - s0; }
          if (d < -1e-6) sigue = true;
          else { deshacer([[i, j]]); sol = s0; }
        }
        for (let x = 0; x < C.length; x++) for (let y = x + 1; y < C.length; y++) {
          const X = enFila[x], Y = enFila[y], fin = Math.min(X.length, Y.length);
          for (let a = 1; a < fin; a++) {
            // El tramo crece fila por fila desde «a»; se queda con el mejor largo.
            const hechos = [], s0 = sol;
            let d = 0, mejorD = -1e-6, largo = 0;
            for (let f = a; f < fin; f++) {
              const i = X[f], j = Y[f];
              if (i == null || j == null || !puede(i, j)) continue;
              d += cambiar(i, j); hechos.push([i, j]);
              const t = verSolos ? d + solos() - s0 : d;
              if (t < mejorD) { mejorD = t; largo = hechos.length; }
            }
            deshacer(hechos.slice(largo));
            if (largo) { sigue = true; if (verSolos) sol = solos(); }
          }
        }
      }
    };
    const plano = { cand, C, est, tipo, poner, valor, pulir };
    if (!hayVacios && new Set(est).size < 2) return plano;
    /* Búsqueda por columnas completas: decide de qué grupo es cada columna (o si queda vacía) y ahí sienta a cada
       grupo desde la pizarra. Lo que no alcance va en las sillas libres de más adelante. Da un buen punto de partida
       que silla por silla cuesta encontrar, porque hay que mover varias columnas a la vez. */
    const costoFila = A.map((a, i) => a.fila + 0.01 * propio[i]), libresCol = C.map(l => l.filter(i => vacia[i] < 0));
    const construir = de => {
      est.set(vacia);
      let sobran = [];
      cuenta.forEach((c, k) => {
        if (!c) return;
        const l = [];
        de.forEach((e, x) => { if (e === k) l.push(...libresCol[x]); });
        l.sort((x, y) => costoFila[x] - costoFila[y]);
        for (let q = 0; q < c; q++) { if (q < l.length) est[l[q]] = k; else sobran.push(k); }
      });
      if (sobran.length) {
        const l = A.map((_, i) => i).filter(i => est[i] < 0).sort((x, y) => (de[nCol[x]] < 0 ? 0 : 1) - (de[nCol[y]] < 0 ? 0 : 1) || nCol[x] - nCol[y] || A[x].fila - A[y].fila);
        const van = new Set(l.slice().sort((x, y) => costoFila[x] - costoFila[y]).slice(0, sobran.length));
        l.filter(i => van.has(i)).forEach((i, q) => { est[i] = sobran[q]; });
      }
      return valor();
    };
    const porColumnas = () => {
      const presentes = cuenta.map((c, k) => k).filter(k => cuenta[k]), PASOS = 150 * C.length + 300;
      const de = C.map(() => (r() < 0.3 ? -1 : presentes[Math.floor(r() * presentes.length)]));
      let v = construir(de), mejorV = v, mejorDe = de.slice();
      for (let k = 0, T = 6; k < PASOS; k++, T *= Math.pow(0.02, 1 / PASOS)) {
        const a = Math.floor(r() * C.length), b = Math.floor(r() * C.length), x = de[a], y = de[b];
        if (k % 2) { if (x === y) continue; de[a] = y; de[b] = x; }
        else { const q = Math.floor(r() * (presentes.length + 1)); de[a] = q ? presentes[q - 1] : -1; if (de[a] === x) continue; }
        const w = construir(de);
        if (w <= v || r() < Math.exp((v - w) / T)) { v = w; if (v < mejorV - 1e-9) { mejorV = v; mejorDe = de.slice(); } }
        else { if (k % 2) de[b] = y; de[a] = x; }
      }
      construir(mejorDe);
      return est.slice();
    };
    const partida = desdeAdelante, tipoIni = tipo.slice(), ITER = Math.min(30000, 4000 + 350 * N);
    // Varias búsquedas: por columnas completas, desde los puestos separados y desde la pizarra. Se detiene cuando varias llegan al mismo
    // mejor plano: con una sola, a veces la búsqueda queda atascada en un plano regular.
    const INICIOS = base.length ? [[0.8, 1], [1.5, 0], [0.4, 1], [2.5, 0]] : [[0.3, 2], [0.8, 1], [0.6, 2], [1.5, 0], [0.3, 2]];
    const ACUERDO = N < 60 ? 6 : 4;   // en las salas chicas cada búsqueda es rápida: se insiste más
    let mejor = null, vMejor = Infinity, veces = 0;
    for (let q = 0; q < BUSQUEDAS && (q < 5 || veces < ACUERDO); q++) {
      const [T0, patron] = INICIOS[q % INICIOS.length];
      tipo.set(tipoIni);
      marcados = A.map((_, i) => i).filter(i => tipo[i] === 2);
      est.set(patron === 2 ? porColumnas() : patron ? conPatron : partida);
      marcados = A.map((_, i) => i).filter(i => tipo[i] === 2);
      let sol = verSolos ? solos() : 0;
      let T = T0, act = 0, minimo = 0, foto = [est.slice(), tipo.slice()];
      const enfriar = Math.pow(0.02 / T0, 1 / ITER);
      for (let k = 0; k < ITER; k++, T *= enfriar) {
        let d = 0;
        if (k % 25 === 0 && C.length > 1) {
          // Dos columnas completas, o desde una fila hacia atrás.
          const a = C[Math.floor(r() * C.length)], b = C[Math.floor(r() * C.length)];
          if (a === b) continue;
          const hechos = [], s0 = sol;
          const desde = k % 50 ? A[a[Math.floor(r() * a.length)]].fila : 0;
          for (let x = 0, y = 0; x < a.length && y < b.length;) {
            const df = A[a[x]].fila - A[b[y]].fila;
            if (df < 0) x++; else if (df > 0) y++;
            else if (A[a[x]].fila < desde) { x++; y++; }
            else { if (puede(a[x], b[y])) { d += cambiar(a[x], b[y]); hechos.push([a[x], b[y]]); } x++; y++; }
          }
          if (verSolos) { sol = solos(); d += sol - s0; }
          if (d <= 0 || r() < Math.exp(-d / T)) act += d;
          else { hechos.forEach(([i, j]) => { const x = est[i]; est[i] = est[j]; est[j] = x; }); sol = s0; }
        } else if (notas && k % 25 === 7) {
          // Un problemático, a otro puesto igual de vigilado.
          const q = Math.floor(r() * marcados.length), i = marcados[q], op = iguales(i), s0 = sol;
          if (!op.length) continue;
          const j = op[Math.floor(r() * op.length)];
          d = mover(i, j);
          marcados[q] = j;
          if (verSolos) { sol = solos(); d += sol - s0; }
          if (d <= 0 || r() < Math.exp(-d / T)) act += d;
          else { const x = est[i]; est[i] = est[j]; est[j] = x; tipo[i] = 2; tipo[j] = 0; marcados[q] = i; sol = s0; }
        } else {
          const i = Math.floor(r() * N);
          // Uno de cada cuatro intentos es dentro de la misma columna.
          let j = Math.floor(r() * N);
          if (k % 4 === 0) { const l = cols.get(A[i].si + ':' + A[i].col); j = l[Math.floor(r() * l.length)]; }
          if (i === j || !puede(i, j)) continue;
          d = cambiar(i, j);
          // Solo cambia si una silla se ocupa o se desocupa.
          const s0 = sol;
          if (verSolos && (est[i] < 0 || est[j] < 0)) { sol = solos(); d += sol - s0; }
          if (d <= 0 || r() < Math.exp(-d / T)) act += d;
          else { const x = est[i]; est[i] = est[j]; est[j] = x; sol = s0; }
        }
        if (act < minimo - 1e-9 && T < 0.4) { minimo = act; foto = [est.slice(), tipo.slice()]; }
      }
      est.set(foto[0]); tipo.set(foto[1]);
      pulir();
      const v = valor();
      if (v < vMejor - 0.01) { vMejor = v; veces = 1; mejor = [est.slice(), tipo.slice()]; }
      else if (v < vMejor + 0.01) veces++;
    }
    // Invierte dos grupos en unas columnas seguidas (donde iba uno va el otro) y repone cuántos hay de cada uno,
    // cambiando los puestos donde menos cuesta.
    const presentes = cuenta.map((c, k) => k).filter(k => cuenta[k]);
    const invertir = () => {
      const g1 = presentes[Math.floor(r() * presentes.length)], g2 = presentes[Math.floor(r() * presentes.length)];
      if (g1 === g2) return;
      const a = Math.floor(r() * C.length), b = Math.floor(r() * C.length), ini = Math.min(a, b), fin = Math.max(a, b);
      let sobra = 0;   // cuántos hay de más del grupo g1
      for (let x = ini; x <= fin; x++) C[x].forEach(i => {
        if (tipo[i]) return;
        if (est[i] === g1) { est[i] = g2; sobra--; } else if (est[i] === g2) { est[i] = g1; sobra++; }
      });
      for (; sobra; sobra -= Math.sign(sobra)) {
        const de = sobra > 0 ? g1 : g2, a2 = sobra > 0 ? g2 : g1;
        let cual = -1, menor = Infinity;
        for (let i = 0; i < N; i++) if (est[i] === de && !tipo[i]) { const d = poner(i, a2); est[i] = de; if (d < menor) { menor = d; cual = i; } }
        est[cual] = a2;
      }
    };
    // Sacudidas: al mejor plano se le cambian entre sí algunas columnas o tramos, o dos cursos en un sector, y se vuelve a pulir. Si queda mejor, se
    // sigue desde ahí. Así sale de los planos donde ningún cambio suelto mejora, pero dos o tres juntos sí.
    for (let q = 0, sin = 0; q < 90 && sin < SACUDIDAS && C.length > 1; q++) {
      est.set(mejor[0]); tipo.set(mejor[1]);
      if (q % 3 === 0 && presentes.length > 1) invertir();
      else for (let k = 1 + Math.floor(r() * 3); k--;) {
        const a = C[Math.floor(r() * C.length)], b = C[Math.floor(r() * C.length)];
        if (a === b) continue;
        const desde = r() < 0.6 ? 0 : A[a[Math.floor(r() * a.length)]].fila;
        for (let x = 0, y = 0; x < a.length && y < b.length;) {
          const df = A[a[x]].fila - A[b[y]].fila;
          if (df < 0) x++; else if (df > 0) y++;
          else { if (A[a[x]].fila >= desde && puede(a[x], b[y])) cambiar(a[x], b[y]); x++; y++; }
        }
      }
      pulir();
      const v = valor();
      if (v < vMejor - 0.01) { vMejor = v; mejor = [est.slice(), tipo.slice()]; sin = 0; } else sin++;
    }
    est.set(mejor[0]); tipo.set(mejor[1]);
    marcados = A.map((_, i) => i).filter(i => tipo[i] === 2);
    return plano;
  }

  /* Con varias salas y todos mezclados, los cupos de cada curso se ajustan entre las salas para que las
     columnas calcen: si en una sala sobran 3 de un curso y en otra faltan 3, se cambian. Con «pasar» también se puede llevar a alguien a una silla libre de otra sala: cada sala cambia a lo más
     en 3 alumnos. Cada sala sigue con todos los cursos que tenía. */
  const HOLGURA = 0.35;      // cuánto puede variar la cantidad de un curso en una sala (al menos 3 alumnos)
  const PASAN = 3;
  function calzarSalas(planos, cursoDe, pasar, r) {
    // Hasta 3 intentos, mientras quede una columna con dos cursos; se deja el mejor.
    let mejor = null;
    for (let k = 0; k < 3; k++) {
      const x = intentoCalzar(planos, cursoDe, pasar, r);
      if (x && (!mejor || x.minimo < mejor.minimo - 1e-9)) mejor = x;
      const quedan = planos.some((p, i) => p.C.some(l => new Set(l.map(j => (mejor ? mejor.foto[i] : p.inicial)[j]).filter(e => e >= 0).map(e => cursoDe[e])).size > 1));
      if (!quedan) break;
    }
    if (mejor) planos.forEach((p, i) => { p.est.set(mejor.foto[i]); p.pulir(); });
    return !!mejor;
  }
  function intentoCalzar(planos, cursoDe, pasar, r) {
    const saldo = planos.map(() => 0);   // cuántos alumnos ganó o perdió cada sala
    const cuantos = planos.map(p => { const c = new Map(); p.est.forEach(e => { if (e >= 0) c.set(cursoDe[e], (c.get(cursoDe[e]) || 0) + 1); }); return c; });
    const rango = cuantos.map(c => new Map([...c].map(([k, n]) => { const h = Math.max(3, Math.round(n * HOLGURA)); return [k, [Math.max(1, n - h), n + h]]; })));
    // Un alumno de la sala s pasa de un curso a otro (-1: silla vacía).
    const anotar = (s, sale, entra) => {
      const c = cuantos[s];
      if (sale >= 0) c.set(cursoDe[sale], c.get(cursoDe[sale]) - 1); else saldo[s]++;
      if (entra >= 0) c.set(cursoDe[entra], (c.get(cursoDe[entra]) || 0) + 1); else saldo[s]--;
    };
    // Un tramo seguido de una columna, sin los lugares definidos.
    const tramo = (p, largo, vacias) => {
      const l = p.C[Math.floor(r() * p.C.length)].filter(i => (vacias || p.est[i] >= 0) && p.tipo[i] === 0);
      if (!l.length) return l;
      const a = Math.floor(r() * l.length);
      return l.slice(a, a + largo);
    };
    const ITER = 12000 * planos.length, T0 = 1.2, enfriar = Math.pow(0.02 / T0, 1 / ITER);
    let T = T0, act = 0, minimo = 0, foto = null;
    for (let k = 0; k < ITER; k++, T *= enfriar) {
      const a = Math.floor(r() * planos.length), b = Math.floor(r() * planos.length), P = planos[a], Q = planos[b];
      const largo = k % 2 ? 1 + Math.floor(r() * 12) : 1;
      const vacias = pasar && k % 3 === 0;
      let x = tramo(P, largo, vacias), y = tramo(Q, largo, vacias);
      const n = Math.min(x.length, y.length);
      if (!n || (P === Q && x.some(i => y.includes(i)))) continue;
      const hechos = [];
      let d = 0;
      for (let q = 0; q < n; q++) {
        const e = P.est[x[q]], f = Q.est[y[q]];
        if (e === f) continue;
        d += P.poner(x[q], f) + Q.poner(y[q], e);
        hechos.push([x[q], y[q], e, f]);
        if (P !== Q) { anotar(a, e, f); anotar(b, f, e); }
      }
      if (!hechos.length) continue;
      const cabe = P === Q || [a, b].every(s => Math.abs(saldo[s]) <= PASAN && [...cuantos[s]].every(([c, v]) => { const g = rango[s].get(c); return g ? v >= g[0] && v <= g[1] : v === 0; }));
      if (cabe && (d <= 0 || r() < Math.exp(-d / T))) {
        act += d;
        if (act < minimo - 1e-9) { minimo = act; foto = planos.map(p => p.est.slice()); }
      } else {
        hechos.forEach(([i, j, e, f]) => {
          P.est[i] = e; Q.est[j] = f;
          if (P !== Q) { anotar(a, f, e); anotar(b, e, f); }
        });
      }
    }
    planos.forEach(p => p.est.set(p.inicial));
    return foto && { minimo, foto };
  }

  // El plano de una sala: qué curso y paralelo va en cada puesto y quiénes tienen un lugar definido.
  // «grupos» es la lista de todos los cursos y paralelos de la evaluación.
  function planear(sala, alumnos, grupos, r) {
    const m = sala.m;
    const separados = S.llenar(m, sala.ev, alumnos.length, sala.llenado || 'adelante');
    const n = separados.length;
    if (!n) return null;
    const g = S.geometria(m), usables = m.asientos.filter(a => sala.ev.porId[a.id].motivo !== 'manual').map(a => a.id);
    const lista = alumnos.slice(0, n);
    // Primero, los puestos de quienes tienen un lugar definido.
    const mov = lista.filter(a => a.movilidad), pr = lista.filter(a => prob(a) && !a.movilidad);
    const pMov = puestosMovilidad(m, sala.ev, g, sala.puerta, mov.length);
    const pPr = puestosVigilados(m, sala.ev, g, new Set(pMov), pr.length, r);
    const lugar = new Map();
    [[mov, pMov, 1], [pr, pPr, 2]].forEach(([l, ids, tipo]) => barajar(l.slice(), r).forEach((a, i) => { if (ids[i]) lugar.set(a.id, { id: ids[i], tipo }); }));

    // Grupos presentes en la sala (curso y paralelo) y puestos en juego.
    const grupo = a => grupos.indice.get(grupoDe(a, 'paralelo'));
    const variosGrupos = new Set(lista.map(grupo)).size > 1;
    const cuenta = grupos.curso.map(() => 0);
    lista.forEach(a => { if (!lugar.has(a.id)) cuenta[grupo(a)]++; });
    const fijos = lista.filter(a => lugar.has(a.id)).map(a => Object.assign({ grupo: grupo(a) }, lugar.get(a.id)));
    const falta = n > sala.ev.disponibles;
    let cand, base = [];
    if (falta) {
      // No caben separados: entran en juego todas las sillas. En una sala configurada a mano, los puestos elegidos se ocupan siempre.
      cand = usables;
      if (!(sala.opciones && sala.opciones.v === 2 && sala.opciones.auto)) base = separados.filter(id => sala.ev.porId[id].disponible);
    } else if (sala.llenado !== 'repartir' && variosGrupos) {
      // Caben separados: todos los puestos separados, desde la pizarra; una columna puede ser más larga que otra para no mezclar cursos.
      cand = m.asientos.filter(a => sala.ev.porId[a.id].disponible || fijos.some(f => f.id === a.id)).map(a => a.id);
    } else {
      // Un solo grupo (filas completas desde la pizarra) o repartidos por toda la sala. Los lugares definidos entran siempre (reemplazan a los últimos del orden de llenado).
      const def = new Set(fijos.map(f => f.id));
      cand = separados.filter(id => !def.has(id)).slice(0, n - def.size).concat([...def]);
    }
    // Con «todas las sillas» a mano también hay puestos lado a lado, aunque quepan todos.
    const juntos = falta || S.conVecinoAlLado(m, cand).length > 0;
    const parecidos = parecido(grupos.curso, new Set(lista.map(a => a.curso)).size > 1, juntos);
    const plano = planificar(m, g, cand, cuenta, parecidos, fijos, base, id => notaVigilancia(m, sala.ev, id), juntos ? FONDO.juntos : FONDO.separados, separados, r);
    plano.inicial = plano.est.slice();
    return { m, n, lista, lugar, plano };
  }

  // Cada alumno, en un puesto de su grupo.
  function sentar({ m, n, lista, lugar, plano: vivo }, grupos, R, hist, r) {
    const grupo = a => grupos.indice.get(grupoDe(a, 'paralelo'));
    const plano = new Map();
    vivo.cand.forEach((id, i) => { if (vivo.est[i] >= 0) plano.set(id, { grupo: vivo.est[i], tipo: vivo.tipo[i] }); });

    const puestos = m.asientos.map(a => a.id).filter(id => plano.has(id));
    const { aristas, rango } = S.vecinos(m, puestos);
    const idx = new Map(puestos.map((id, i) => [id, i]));
    const ady = puestos.map(() => []);
    aristas.forEach(([a, b, w]) => { const i = idx.get(a), j = idx.get(b); ady[i].push([j, w]); ady[j].push([i, w]); });
    const filaR = puestos.map(id => rango.get(m.porId[id].fila));
    const bolsa = new Map(), claveBolsa = (t, k) => t + ':' + k;
    barajar(lista.slice(), r).forEach(a => { const k = claveBolsa(lugar.has(a.id) ? lugar.get(a.id).tipo : 0, grupo(a)); if (!bolsa.has(k)) bolsa.set(k, []); bolsa.get(k).push(a); });
    const tipo = puestos.map(id => claveBolsa(plano.get(id).tipo, plano.get(id).grupo));
    const al = tipo.map(k => bolsa.get(k).pop());
    // Los intercambios son solo entre alumnos del mismo grupo y con el mismo tipo de lugar.
    const mismos = {};
    tipo.forEach((k, i) => { (mismos[k] = mismos[k] || []).push(i); });
    const local = (i) => { let c = 0; ady[i].forEach(([j, w]) => { c += w * costoPar(al[i], al[j], R, hist); }); return c; };
    let total = 0;
    aristas.forEach(([a, b, w]) => { total += w * costoPar(al[idx.get(a)], al[idx.get(b)], R, hist); });

    // Recocido simulado: intercambios de dos alumnos del mismo grupo.
    const iters = Math.min(80000, Math.max(4000, n * 600));
    let T = 2.0;
    const enfriar = Math.pow(0.005 / T, 1 / iters);
    for (let k = 0; k < iters && n > 1; k++, T *= enfriar) {
      const i = Math.floor(r() * n), gr = mismos[tipo[i]], j = gr[Math.floor(r() * gr.length)];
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
    asignarExtras(salas, alumnos.length, mismaPrueba(alumnos, cfg.reparto));
    const { porSala, sinPuesto } = repartir(salas, alumnos, cfg, r);
    // Todos los cursos y paralelos de la evaluación.
    const claves = [...new Set(alumnos.map(a => grupoDe(a, 'paralelo')))].sort();
    const grupos = { indice: new Map(claves.map((k, i) => [k, i])), curso: claves.map(k => alumnos.find(a => grupoDe(a, 'paralelo') === k).curso) };
    const planes = salas.map((s, i) => planear(s, porSala[i], grupos, r));
    const conGente = planes.filter(Boolean);
    if ((cfg.reparto || 'mezclado') === 'mezclado' && conGente.length > 1 && new Set(grupos.curso).size > 1 && calzarSalas(conGente.map(p => p.plano), grupos.curso, cfg.llenarSalas !== 'orden' && (!salas.some(s => s.extra) || salas.every(s => s.extra)), r)) {
      // Los cupos cambiaron: los alumnos sin lugar definido se reparten de nuevo según el plano de cada sala.
      const bolsas = grupos.curso.map(() => []);
      conGente.forEach(p => p.lista.forEach(a => { if (!p.lugar.has(a.id)) bolsas[grupos.indice.get(grupoDe(a, 'paralelo'))].push(a); }));
      bolsas.forEach(b => barajar(b, r));
      conGente.forEach(p => {
        p.lista = p.lista.filter(a => p.lugar.has(a.id));
        p.plano.est.forEach((e, i) => { if (e >= 0 && p.plano.tipo[i] === 0) p.lista.push(bolsas[e].pop()); });
        p.n = p.lista.length;
        const s = salas[planes.indexOf(p)];
        if (s.extra) { s.extra = Math.max(0, p.n - s.ev.disponibles); s.cap = s.ev.disponibles + s.extra; }
      });
    }
    const res = salas.map((s, i) => {
      const x = planes[i] ? sentar(planes[i], grupos, R, hist, r) : { asignacion: {}, costo: 0, metricas: metricasVacias() };
      return { codigo: s.codigo, capacidad: s.cap, extra: s.extra, asignacion: x.asignacion, costo: x.costo, metricas: x.metricas };
    });
    return { semilla: String(cfg.semilla), salas: res, extra: salas.reduce((t, s) => t + s.extra, 0), sinPuesto: sinPuesto.map(a => a.id), excluidos: cfg.alumnos.filter(a => a.excluir).map(a => a.id) };
  };

  /* Ubicar solo a los nuevos: deja a todos donde están y sienta a los alumnos que
     llegaron a la lista (y a los que habían quedado sin puesto) en los puestos libres
     que menos rompen las reglas de mezcla. Si no quedan puestos separados, usa las
     demás sillas libres, de preferencia adelante. Cambia cfg.resultado y devuelve { ubicados, sinPuesto }.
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
    const varios = new Set(Object.values(porId).map(a => a.curso)).size > 1;
    const Rn = Object.assign({}, R, { curso: 0, paralelo: 0 });
    const alLado = (s, pid) => Object.keys(s.res.asignacion).some(q => q !== pid && s.m.porId[q].fila === s.m.porId[pid].fila && (s.m.sala.separacion !== 'pasillo' || s.m.porId[q].si === s.m.porId[pid].si) && Math.abs(s.g.pos[q].x - s.g.pos[pid].x) <= 1.6);
    const costo = (al, s, pid) => {
      const P = s.m.porId[pid], fila = P.fila - 1;
      let c = 0;
      // Lo mismo que cuida el plano: nadie de su curso al lado ni en diagonal, y seguir la columna de su grupo.
      Object.keys(s.res.asignacion).forEach(q => {
        const Q = s.m.porId[q], B = porId[s.res.asignacion[q]];
        if (!B || (s.m.sala.separacion === 'pasillo' && Q.si !== P.si)) return;
        const mismo = al.curso === B.curso && al.paralelo === B.paralelo, sim = mismo ? 1 : al.curso !== B.curso ? 0 : varios ? 0.85 : OTRO_PARALELO;
        const k = costoPuestos(Math.abs(s.g.pos[q].x - s.g.pos[pid].x), Math.abs(Q.fila - P.fila));
        if (k) c += 2 * (k.cerca + k.igual * sim) + (k.igual >= 1 ? costoPar(al, B, Rn, hist) : 0);
        else if (Q.si === P.si && Q.col === P.col && Math.abs(Q.fila - P.fila) === 1 && !mismo) c += 2 * costoCambio(al.curso === B.curso, varios);
      });
      // Lugares definidos: movilidad reducida en la primera fila, cerca de la puerta; quienes suelen copiar, donde se les ve.
      if (al.movilidad) c += 1000 * fila + R.movilidad * S.distPuerta(s.g, pid, s.puerta) + (s.ev.porId[pid].disponible ? 0 : 500);
      else if (prob(al)) {
        const otros = Object.keys(s.res.asignacion).filter(q => { const B = porId[s.res.asignacion[q]]; return B && prob(B); });
        c += 100 * (notaVigilancia(s.m, s.ev, pid) + (tapado(s.m, s.g, pid, otros) ? 0.5 : 0));
      }
      // Desempate: la sala menos llena y, dentro de ella, más cerca de la pizarra.
      return c + 0.5 * Object.keys(s.res.asignacion).length / Math.max(1, s.ev.disponibles) + 0.2 * fila + orilla(s.m).get(pid) + r() * 0.001;
    };
    nuevos.forEach(al => {
      let mejor = null;
      const probar = extra => salas.forEach(s => {
        const ocup = s.res.asignacion;
        const libres = extra
          ? s.m.asientos.filter(p => !ocup[p.id] && s.ev.porId[p.id].motivo !== 'manual').map(p => p.id)
          : s.m.asientos.filter(p => !ocup[p.id] && !alLado(s, p.id) && (s.ev.porId[p.id].disponible || (al.movilidad && p.fila === 1 && s.ev.porId[p.id].motivo !== 'manual'))).map(p => p.id);
        libres.forEach(pid => { const c = costo(al, s, pid); if (!mejor || c < mejor.c) mejor = { c, s, pid }; });
      });
      probar(false);
      // Quien tiene un lugar definido lo conserva aunque quede con un compañero al lado: movilidad reducida,
      // en la primera fila; un problemático, adelante o en el pasillo.
      const lejos = mejor && (al.movilidad ? mejor.s.m.porId[mejor.pid].fila > 1 : prob(al) && notaVigilancia(mejor.s.m, mejor.s.ev, mejor.pid) >= 20);
      if (!mejor || lejos) probar(true);
      if (mejor) { mejor.s.res.asignacion[mejor.pid] = al.id; ubicados.push(al.id); }
      else sinPuesto.push(al.id);
    });
    return { ubicados, sinPuesto };
  };

  // Si los alumnos no caben en los puestos separados, reparte las sillas extra
  // entre las salas fila por fila desde la pizarra (fila 1 de todas, luego la 2...),
  // y dentro de cada fila de forma pareja. Aumenta la capacidad de cada sala.
  function asignarExtras(salas, n, s) {
    if (n <= salas.reduce((t, x) => t + x.cap, 0)) return;
    // costo[i][k]: lo que cuesta sumar k sillas en la sala i. Se busca el reparto más barato entre todas.
    const costos = salas.map(x => costoExtras(x, s));
    let mejor = [0];
    const elegido = costos.map(c => {
      const nuevo = [], de = [];
      mejor.forEach((v, a) => c.forEach((w, k) => { if (nuevo[a + k] == null || v + w < nuevo[a + k] - 1e-9) { nuevo[a + k] = v + w; de[a + k] = k; } }));
      mejor = nuevo;
      return de;
    });
    let q = Math.min(n - salas.reduce((t, x) => t + x.cap, 0), mejor.length - 1);
    for (let i = salas.length - 1; i >= 0; i--) { const k = elegido[i][q]; salas[i].extra = k; salas[i].cap += k; q -= k; }
  }

  // Qué parte de los que queden lado a lado tendría la misma prueba: 1 con un solo curso; menos si los
  // cursos alcanzan para alternarse.
  function mismaPrueba(alumnos, reparto) {
    const cu = new Map();
    alumnos.forEach(a => cu.set(a.curso, (cu.get(a.curso) || 0) + 1));
    if (cu.size < 2 || (reparto && reparto !== 'mezclado')) return 1;
    return Math.max(0, 2 * Math.max(...cu.values()) / alumnos.length - 1);
  }

  /* Costo de usar en una sala 0, 1, 2… sillas más que sus puestos separados. En cada fila se calcula la mejor
     forma de sentar a j personas (cuántas quedan con alguien al lado y cuántas con alguien a ambos lados) y
     después se juntan las filas. Así una sala de bancas de a 3, donde la silla del medio deja a dos personas con
     compañero, recibe menos gente de más que una de filas largas. */
  function costoExtras(x, s) {
    const m = x.m, g = S.geometria(m), pasillo = m.sala.separacion === 'pasillo';
    const manual = !(x.opciones && x.opciones.v === 2 && x.opciones.auto), filas = new Map();
    m.asientos.forEach(a => { if (x.ev.porId[a.id].motivo !== 'manual') { if (!filas.has(a.fila)) filas.set(a.fila, []); filas.get(a.fila).push(a); } });
    const par = costoPuestos(1, 0), pegados = par.cerca + par.igual * s;
    let sala = [0];
    filas.forEach(l => {
      l.sort((a, b) => g.pos[a.id].x - g.pos[b.id].x);
      // Estado: cuántos seguidos hay hasta esta silla (0, 1 o 2 o más) y cuántos sentados van en la fila.
      let e = [[0], [], []];
      l.forEach((a, i) => {
        const junto = i > 0 && (!pasillo || l[i - 1].si === a.si) && Math.abs(g.pos[a.id].x - g.pos[l[i - 1].id].x) <= 1.6;
        const f = [[], [], []], pon = (z, j, v) => { if (f[z][j] == null || v < f[z][j]) f[z][j] = v; };
        const obligada = manual && x.ev.porId[a.id].disponible;
        e.forEach((h, z) => h.forEach((v, j) => {
          if (!obligada) pon(0, j, v);
          if (!junto || z === 0) pon(1, j + 1, v);
          else pon(2, j + 1, v + pegados + (z === 2 ? 3 * AMBOS_LADOS : 0));
        }));
        e = f;
      });
      const fila = [], suma = [];
      e.forEach(h => h.forEach((v, j) => { if (fila[j] == null || v < fila[j]) fila[j] = v; }));
      sala.forEach((v, a) => fila.forEach((w, j) => { if (suma[a + j] == null || v + w < suma[a + j]) suma[a + j] = v + w; }));
      sala = suma;
    });
    const total = sala.length - 1 - x.cap, base = sala[x.cap] || 0;
    // Si da lo mismo, las salas quedan parejas.
    return sala.slice(x.cap).map((v, k) => v - base + (total ? 0.05 * k * k / total : 0));
  };
})();
