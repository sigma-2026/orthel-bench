export function rng(seed) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
export function fixtures(seed, n, tree) {
  const random = rng(seed);
  const nodes = Array.from({ length: n }, (_, id) => ({
    id,
    width: 48 + Math.floor(random() * 160),
    height: 30 + Math.floor(random() * 38),
  }));
  const edges = [];
  for (let i = 1; i < n; i++) {
    const p = Math.floor(random() * i);
    edges.push({ id: edges.length, sourceNode: p, targetNode: i });
    if (!tree && i > 2 && random() < 0.45) {
      const q = Math.floor(random() * (i - 1));
      edges.push({
        id: edges.length,
        sourceNode: q >= p ? q + 1 : q,
        targetNode: i,
      });
    }
  }
  return { nodes, edges };
}

export function workflow(seed) {
  const r = rng(seed),
    nodes = [],
    edges = [];
  const tiers = [[0]];
  nodes.push({ id: 0, width: 125, height: 52 });
  for (let k = 0; k < 6; k++) {
    const layer = Array.from(
      { length: k === 5 ? 1 : 3 + Math.floor(r() * 4) },
      () => {
        const id = nodes.length;
        nodes.push({
          id,
          width: 80 + Math.round(r() * 100),
          height: 40 + Math.round(r() * 30),
        });
        return id;
      },
    );
    const prev = tiers.at(-1);
    const add = (a, b) => {
      if (!edges.some((e) => e.sourceNode === a && e.targetNode === b))
        edges.push({ id: edges.length, sourceNode: a, targetNode: b });
    };
    prev.forEach((a, i) => add(a, layer[i % layer.length]));
    for (const b of layer) {
      add(prev[Math.floor(r() * prev.length)], b);
      if (k > 1 && r() < 0.32) {
        const row = tiers[k - 2];
        add(row[Math.floor(r() * row.length)], b);
      }
    }
    tiers.push(layer);
  }
  return { nodes, edges };
}

// Separate bend-validation family: dense ranks with shared joins and skipped
// layers, rather than the random-recursive DAG used for earlier comparisons.
export function denseRanks(seed, width) {
  const r = rng(seed),
    nodes = [],
    edges = [],
    seen = new Set();
  const addNode = () => {
    let id = nodes.length;
    nodes.push({
      id,
      width: 55 + Math.floor(r() * 110),
      height: 31 + Math.floor(r() * 44),
    });
    return id;
  };
  const link = (s, t) => {
    const key = s + "/" + t;
    if (!seen.has(key)) {
      seen.add(key);
      edges.push({ id: edges.length, sourceNode: s, targetNode: t });
    }
  };
  let prev = [addNode()],
    prev2 = [];
  for (let k = 0; k < 5; k++) {
    const row = Array.from({ length: width }, addNode);
    for (let i = 0; i < row.length; i++) {
      link(prev[i % prev.length], row[i]);
      for (let j = 0; j < 2; j++)
        link(prev[Math.floor(r() * prev.length)], row[i]);
      if (prev2.length && r() < 0.25)
        link(prev2[Math.floor(r() * prev2.length)], row[i]);
    }
    prev2 = prev;
    prev = row;
  }
  const sink = addNode();
  for (const u of prev) link(u, sink);
  return { nodes, edges };
}
