// Public package APIs only. All fixtures are generated here; no external fixtures or implementation are imported.
import Flatbush from "flatbush";
import { graph, sugiyama } from "d3-dag";
import { loadOrthelModules } from "../src/engines/orthel-loader.ts";
import { computeQualityMetrics } from "../src/oracle/metrics.ts";
import assert from "node:assert/strict";

const { orthel, wasmBytes, reactFlow } = await loadOrthelModules();
const engine = await orthel.initOrthel(wasmBytes);
import { rng, fixtures } from "./fixtures.mjs";
const med = (a) => [...a].sort((x, y) => x - y)[Math.ceil(a.length * 0.5) - 1];
const p95 = (a) => [...a].sort((x, y) => x - y)[Math.ceil(a.length * 0.95) - 1];
const round = (a) => +a.toFixed(3);
function timed(fn) {
  const t = performance.now();
  const res = fn();
  return [performance.now() - t, res];
}
const opts = {
  direction: "down",
  nodeSpacing: 32,
  layerSpacing: 64,
  padding: 0,
};
function fromD3(g) {
  const graphObj = graph(),
    refs = g.nodes.map((n) => graphObj.node(n));
  for (const e of g.edges)
    graphObj.link(refs[e.sourceNode], refs[e.targetNode]);
  const bounds = sugiyama()
    .nodeSize((n) => [n.data.width, n.data.height])
    .gap([32, 64])(graphObj);
  return {
    ...bounds,
    nodes: refs.map((n) => ({
      ...n.data,
      x: n.x - n.data.width / 2,
      y: n.y - n.data.height / 2,
    })),
    edges: [...graphObj.links()].map((l) => ({
      points: l.points.map(([x, y]) => ({ x, y })),
    })),
  };
}
const dag = {};
for (const [name, fn] of [
  ["orthel", (g) => engine.layout(g, opts)],
  ["d3-dag", fromD3],
]) {
  const times = [],
    widths = [],
    cross = [];
  for (let seed = 1; seed <= 12; seed++) {
    const g = fixtures(seed, 32, false);
    fn(g);
    let r;
    for (let rep = 0; rep < 5; rep++) {
      const [ms, v] = timed(() => fn(g));
      times.push(ms);
      r = v;
    }
    widths.push(
      Math.max(...r.nodes.map((n) => n.x + n.width)) -
        Math.min(...r.nodes.map((n) => n.x)),
    );
    cross.push(
      computeQualityMetrics({ ...r, ports: [], groups: [] }).edgeCrossings,
    );
  }
  dag[name] = {
    medianMs: round(med(times)),
    p95Ms: round(p95(times)),
    medianNodeSpan: round(med(widths)),
    medianCrossings: med(cross),
  };
}
const gains = [],
  slow = [],
  baseline = [];
for (let seed = 1; seed <= 64; seed++) {
  const g = fixtures(seed, 48, true);
  const tree = { ...opts, algorithm: "tree" };
  const [t0, a] = timed(() => engine.layout(g, tree)),
    [t1, b] = timed(() =>
      engine.layout(g, { ...tree, placementStrategy: "compact" }),
    );
  assert.ok(b.width <= a.width + 0.001);
  gains.push(100 * (1 - b.width / a.width));
  baseline.push(t0);
  slow.push(t1);
}
const tree = {
  seeds: gains.length,
  improved: gains.filter((x) => x > 0.001).length,
  medianGainPercent: round(med(gains)),
  maxGainPercent: round(Math.max(...gains)),
  balancedMedianMs: round(med(baseline)),
  compactMedianMs: round(med(slow)),
};

function dragFixture() {
  const ns = Array.from({ length: 49 }, (_, i) => ({
    id: String(i),
    width: 108,
    height: 48,
    position: {
      x: (i % 7) * 190 + ((i * 17) % 47),
      y: Math.floor(i / 7) * 130 + ((i * 29) % 43),
    },
  }));
  const es = [];
  for (let i = 0; i < 49; i++)
    for (const j of [i % 7 !== 6 ? i + 1 : -1, i + 7])
      if (j >= 0 && j < 49)
        es.push({ id: i + "-" + j, source: String(i), target: String(j) });
  return [ns, es];
}
const drag = {};
for (const cache of [false, true]) {
  const [ns, es] = dragFixture();
  const old = ns[24].position;
  const session = new reactFlow.FlowRoutingSession();
  const ms = [];
  let reused = 0,
    missing = 0,
    last;
  for (let i = 0; i < 65; i++) {
    ns[24] = {
      ...ns[24],
      position: { x: old.x + (i % 20), y: old.y + (i % 20) },
    };
    const [t, out] = timed(() =>
      cache ? session.route(ns, es) : reactFlow.routeReactFlowEdges(ns, es),
    );
    if (i >= 5) {
      ms.push(t);
      reused += out.filter((e, k) => e === last[k]).length;
      missing += out.filter((e) => !e.data.orthelPoints.length).length;
    }
    last = out;
  }
  assert.equal(missing, 0);
  drag[cache ? "session" : "oneShot"] = {
    p50Ms: round(med(ms)),
    p95Ms: round(p95(ms)),
    reusedPercent: round((100 * reused) / (60 * es.length)),
    missing,
  };
}
// Compare identical rectangle-intersection queries, including Flatbush construction in each batch.
const index = {};
for (const count of [256, 4096]) {
  const r = rng(43);
  const segments = Array.from({ length: count }, (_, i) => {
    const x = r() * 3000,
      y = r() * 3000;
    return [x, y, x + (i % 2 ? 80 : 0), y + (i % 2 ? 0 : 80)];
  });
  for (const frames of [1, 60]) {
    const queries = Array.from({ length: frames }, () => {
      const x = r() * 2900,
        y = r() * 2900;
      return [x, y, x + 100, y + 80];
    });
    const linear = () =>
      queries.map(([a, b, c, d]) =>
        segments.reduce(
          (n, [x, y, X, Y]) => n + +(X >= a && Y >= b && x <= c && y <= d),
          0,
        ),
      );
    const packed = () => {
      const idx = new Flatbush(segments.length);
      for (const rect of segments) idx.add(...rect);
      idx.finish();
      return queries.map((q) => idx.search(...q).length);
    };
    assert.deepEqual(packed(), linear());
    const x = [],
      y = [];
    for (let rep = 0; rep < 17; rep++) {
      x.push(timed(linear)[0]);
      y.push(timed(packed)[0]);
    }
    index[count + "/" + frames] = {
      linearMs: round(med(x)),
      flatbushWithBuildMs: round(med(y)),
    };
  }
}
console.log(JSON.stringify({ dag, tree, drag, index }, null, 2));
