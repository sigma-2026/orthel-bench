// Black-box comparison. Supply a previous WASM to capture a replacement baseline.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { loadOrthelModules } from "../src/engines/orthel-loader.ts";
import { computeQualityMetrics } from "../src/oracle/metrics.ts";
import { segmentIntersectsRectInterior } from "../src/oracle/invariants.ts";
import { fixtures, workflow, denseRanks } from "./fixtures.mjs";
import { comparisonSvg } from "./dag-figure.mjs";

const { values: args } = parseArgs({
  options: {
    check: { type: "boolean" },
    bends: { type: "boolean" },
    free: { type: "boolean" },
    ...Object.fromEntries(
      ["previous", "save-baseline", "json", "svg"].map((k) => [
        k,
        { type: "string" },
      ]),
    ),
  },
});
const { orthel, wasmBytes } = await loadOrthelModules();
const digest = (data) => createHash("sha256").update(data).digest("hex");
const previous = args.previous && readFileSync(args.previous);
const old = previous && (await orthel.initOrthel(previous)),
  engine = await orthel.initOrthel(wasmBytes);
const baseline = previous
  ? { wasmSha256: digest(previous), rows: {} }
  : JSON.parse(
      readFileSync(
        new URL(
          args.bends
            ? "./baselines/bends-" +
              (args.free ? "free" : "default") +
              "-2026-12-09.json"
            : "./baselines/dag-2026-12-09.json",
          import.meta.url,
        ),
      ),
    );
const options = {
  direction: "down",
  nodeSpacing: 32,
  layerSpacing: 64,
  padding: 0,
};
const dataset = {
  reference: Array.from({ length: 12 }, (_, i) => [i + 1, 32, fixtures]),
  extended: Array.from({ length: 36 }, (_, i) => [
    135791 + i * 1337,
    32 + (i % 3) * 12,
    fixtures,
  ]),
  "fork-join": Array.from({ length: 16 }, (_, i) => [
    39831 + i * 611,
    0,
    workflow,
  ]),
  blind: Array.from({ length: 30 }, (_, i) => [
    0x8bfa1d6d + i * 31121,
    [24, 48, 72, 96, 128][i % 5],
    fixtures,
  ]),
};
if (args.free && !args.bends) throw new Error("--free requires --bends");
if (args.bends)
  dataset["new-dense"] = Array.from({ length: 24 }, (_, i) => [
    0x63abf717 + i * 789221,
    5 + (i % 4),
    denseRanks,
  ]);
const median = (v) => [...v].sort((a, b) => a - b)[Math.ceil(v.length / 2) - 1];
const round = (x) => +x.toFixed(3);
function check(g, r) {
  assert.equal(r.nodes.length, g.nodes.length);
  assert.equal(r.edges.length, g.edges.length);
  for (const [i, n] of r.nodes.entries()) {
    assert.ok([n.x, n.y, n.width, n.height].every(Number.isFinite));
    for (const b of r.nodes.slice(i + 1))
      assert.ok(
        n.x + n.width <= b.x + 0.01 ||
          b.x + b.width <= n.x + 0.01 ||
          n.y + n.height <= b.y + 0.01 ||
          b.y + b.height <= n.y + 0.01,
      );
  }
  for (const [i, e] of r.edges.entries()) {
    assert.ok(e.points.length >= 2);
    if (args.bends) {
      const src = r.nodes[g.edges[i].sourceNode],
        dst = r.nodes[g.edges[i].targetNode];
      const u = e.points[0],
        v = e.points.at(-1);
      const srcForward =
        Math.abs(u.y - src.y - src.height) < 0.01 &&
        e.points[1].x === u.x &&
        e.points[1].y > u.y;
      const dstForward =
        Math.abs(v.y - dst.y) < 0.01 &&
        e.points.at(-2).x === v.x &&
        e.points.at(-2).y < v.y;
      assert.ok(srcForward || (args.free && dstForward));
      assert.ok(dstForward || args.free);
    }
    for (const [p, j] of [
      [e.points[0], g.edges[i].sourceNode],
      [e.points.at(-1), g.edges[i].targetNode],
    ]) {
      const n = r.nodes[j],
        x = p.x - n.x,
        y = p.y - n.y,
        tol = 0.01;
      assert.ok(
        x >= -tol &&
          y >= -tol &&
          x <= n.width + tol &&
          y <= n.height + tol &&
          Math.min(
            Math.abs(x),
            Math.abs(y),
            Math.abs(x - n.width),
            Math.abs(y - n.height),
          ) < tol,
      );
    }
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1],
        b = e.points[i];
      assert.ok(a.x === b.x || a.y === b.y);
      for (const n of r.nodes)
        assert.ok(!segmentIntersectsRectInterior(a, b, n, 0.01));
    }
  }
}
function measure(worker, g) {
  worker.layout(g, options);
  const samples = [];
  let layout;
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    layout = worker.layout(g, options);
    samples.push(performance.now() - t);
  }
  const m = computeQualityMetrics(layout);
  return {
    layout,
    stats: {
      crossings: m.edgeCrossings,
      width:
        Math.max(...layout.nodes.map((n) => n.x + n.width)) -
        Math.min(...layout.nodes.map((n) => n.x)),
      bends: m.totalBends,
      length: m.totalEdgeLength,
      height: layout.height,
      ms: median(samples),
    },
  };
}
const report = {
  previousWasm: baseline.wasmSha256,
  currentWasm: digest(wasmBytes),
  options,
  portConstraint: args.free ? "free" : "fixedOrder",
  summary: {},
  graphs: {},
};
for (const [name, list] of Object.entries(dataset)) {
  const rows = [];
  for (const [seed, n, gen] of list) {
    const g = gen(seed, n, false);
    if (args.free) for (const node of g.nodes) node.portConstraint = "free";
    const id = name + "/" + seed,
      hash = digest(JSON.stringify(g));
    if (old) {
      const { stats, layout } = measure(old, g);
      baseline.rows[id] = { hash, stats };
      if (id === "reference/1") baseline.example = layout;
    }
    assert.equal(baseline.rows[id]?.hash, hash, "fixture changed: " + id);
    const { stats, layout } = measure(engine, g);
    try {
      check(g, layout);
    } catch (e) {
      throw new Error("invalid geometry: " + id, { cause: e });
    }
    const row = {
      nodes: g.nodes.length,
      edges: g.edges.length,
      before: baseline.rows[id].stats,
      after: stats,
    };
    if (id === "reference/1" && args.svg)
      writeFileSync(
        args.svg,
        comparisonSvg(baseline.example, layout, row, args.bends),
      );
    report.graphs[id] = row;
    rows.push(row);
  }
  const metrics = Object.keys(rows[0].before);
  report.summary[name] = {
    n: rows.length,
    medians: Object.fromEntries(
      metrics.map((k) => [
        k,
        ["before", "after"].map((phase) =>
          round(median(rows.map((r) => r[phase][k]))),
        ),
      ]),
    ),
    improved: Object.fromEntries(
      ["crossings", "width", "bends", "length"].map((k) => [
        k,
        rows.filter((r) => r.after[k] < r.before[k] - 0.01).length,
      ]),
    ),
    regressed: Object.fromEntries(
      ["crossings", "width", "bends", "length"].map((k) => [
        k,
        rows.filter((r) => r.after[k] > r.before[k] + 0.01).length,
      ]),
    ),
  };
  console.log(name, JSON.stringify(report.summary[name]));
}
if (args["save-baseline"]) {
  assert.ok(old, "--save-baseline requires --previous");
  writeFileSync(args["save-baseline"], JSON.stringify(baseline) + "\n");
}
if (args.json) writeFileSync(args.json, JSON.stringify(report, null, 2) + "\n");

if (args.check) {
  for (const [name, r] of Object.entries(report.summary)) {
    assert.equal(
      r.regressed.crossings,
      0,
      name + ": graph with more crossings",
    );
    assert.equal(r.regressed.width, 0, name + ": graph with a wider node span");
    if (args.bends) {
      assert.equal(r.regressed.bends, 0, name + ": additional bends");
      assert.equal(r.regressed.length, 0, name + ": longer routes");
    }
  }
  if (args.bends) {
    assert.ok(
      report.summary.reference.medians.bends[1] <= (args.free ? 51 : 56),
      "reference bend floor",
    );
    assert.ok(
      report.summary["fork-join"].medians.bends[1] <= (args.free ? 53 : 58),
      "workflow bend floor",
    );
  }
  // Guard a meaningful cohort gain as well: returning the old drawing for every
  // graph must not silently pass. Timings vary by host and are not hard gates.
  for (const [key, maxCross, maxWidth] of [
    ["reference", 22, 1400],
    ["extended", 40, 2200],
    ["fork-join", 20, 950],
  ]) {
    const m = report.summary[key].medians;
    assert.ok(
      m.crossings[1] <= maxCross && m.width[1] <= maxWidth,
      key + ": cohort quality below floor",
    );
  }
}
