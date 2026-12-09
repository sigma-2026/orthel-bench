import { describe, expect, it } from "vitest";
import type { ElkCompatEdge, ElkCompatNode, ElkCompatPort } from "@orthel/elk-compat";
import { SeededRng } from "../src/corpus/prng.js";
import { buildFullCorpus } from "../src/corpus/topologies.js";
import { runNativeRustFuzz } from "../src/engines/orthel-native.js";
import { runOrthelElkCompat } from "../src/engines/orthel-wasm.js";
import { verifyLayoutInvariants } from "../src/oracle/invariants.js";
import { normalizeElkLayout } from "../src/oracle/normalize.js";
import { GATES } from "../src/config/gates.config.js";

function generateRandomElkGraph(rng: SeededRng, idx: number): ElkCompatNode {
  const n = rng.int(1, 28);
  const dirs = ["RIGHT", "DOWN", "LEFT", "UP"] as const;
  const dir = rng.pick(dirs);
  const usePorts = rng.chance(0.5);
  const useGroups = n >= 6 && rng.chance(0.35);

  const leaves: ElkCompatNode[] = [];
  const nodePorts: string[][] = [];

  for (let i = 0; i < n; i++) {
    const w = rng.int(60, 220);
    const h = rng.int(32, 110);
    const ports: ElkCompatPort[] = [];
    const pIds: string[] = [];
    if (usePorts) {
      const inCount = rng.int(1, 3);
      const outCount = rng.int(1, 3);
      const inSide = dir === "RIGHT" ? "WEST" : dir === "LEFT" ? "EAST" : dir === "DOWN" ? "NORTH" : "SOUTH";
      const outSide = dir === "RIGHT" ? "EAST" : dir === "LEFT" ? "WEST" : dir === "DOWN" ? "SOUTH" : "NORTH";
      for (let k = 0; k < inCount; k++) {
        const pid = `n${i}_in${k}`;
        pIds.push(pid);
        ports.push({ id: pid, layoutOptions: { "elk.port.side": inSide, "elk.port.index": k } });
      }
      for (let k = 0; k < outCount; k++) {
        const pid = `n${i}_out${k}`;
        pIds.push(pid);
        ports.push({ id: pid, layoutOptions: { "elk.port.side": outSide, "elk.port.index": k } });
      }
    }
    nodePorts.push(pIds);
    leaves.push({
      id: `n${i}`,
      width: w,
      height: h,
      ...(ports.length > 0
        ? { ports, layoutOptions: { "elk.portConstraints": "FIXED_ORDER" } }
        : {}),
    });
  }

  const edgeCount = rng.int(0, Math.min(60, n * 2));
  const edges: ElkCompatEdge[] = [];
  const allowCycles = rng.chance(0.5);

  for (let e = 0; e < edgeCount; e++) {
    let u = rng.int(0, n - 1);
    let v = rng.int(0, n - 1);
    if (!allowCycles && u > v) [u, v] = [v, u];
    const src =
      usePorts && nodePorts[u]!.length > 0 ? rng.pick(nodePorts[u]!) : `n${u}`;
    const tgt =
      usePorts && nodePorts[v]!.length > 0 ? rng.pick(nodePorts[v]!) : `n${v}`;
    edges.push({
      id: `e${e}`,
      sources: [src],
      targets: [tgt],
      ...(rng.chance(0.2)
        ? { labels: [{ id: `l${e}`, text: `L${e}`, width: rng.int(32, 80), height: 16 }] }
        : {}),
    });
  }

  let children: ElkCompatNode[] = leaves;
  if (useGroups) {
    const mid = Math.floor(leaves.length / 2);
    children = [
      {
        id: "grp_a",
        layoutOptions: { "elk.padding": "[top=20,left=20,bottom=20,right=20]" },
        children: leaves.slice(0, mid),
      },
      {
        id: "grp_b",
        layoutOptions: { "elk.padding": "[top=20,left=20,bottom=20,right=20]" },
        children: leaves.slice(mid),
      },
    ];
  }

  return {
    id: `prop_${idx}`,
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": dir,
      "elk.spacing.nodeNode": rng.int(16, 48),
      "elk.layered.spacing.nodeNodeBetweenLayers": rng.int(40, 96),
      "elk.spacing.edgeEdge": rng.int(6, 16),
      "elk.layered.nodePlacement.strategy": rng.chance(0.7) ? "BRANDES_KOEPF" : "SIMPLE",
    },
    children,
    edges,
  };
}

describe("02. Geometric Invariant Oracle & Property-Based Fuzzing", () => {
  it("satisfies ALL hard geometric invariants (zero overlap, strict 90° orthogonality, complete IDs, finite coords) across every topology in the corpus", async () => {
    const corpus = buildFullCorpus();
    const failures: string[] = [];

    for (const c of corpus) {
      const { laidOut, elapsedMs } = await runOrthelElkCompat(c.elkGraph);
      const norm = normalizeElkLayout(laidOut, "orthel-wasm", elapsedMs);
      const report = verifyLayoutInvariants(norm, c.elkGraph);
      if (!report.passed) {
        const summary = report.violations
          .filter((v) => v.severity === "error")
          .slice(0, 3)
          .map((v) => `${v.code}: ${v.message}`)
          .join("; ");
        failures.push(`[${c.id}] ${summary}`);
      }
    }

    expect(failures, failures.join("\n")).toEqual([]);
  });

  it("satisfies ALL hard geometric invariants across 100 seeded randomized TS/WASM property graphs", async () => {
    const rng = new SeededRng(GATES.propertyFuzz.seed);
    const failures: string[] = [];

    for (let i = 0; i < GATES.propertyFuzz.tsPropertyGraphCount; i++) {
      const graph = generateRandomElkGraph(rng, i);
      const { laidOut, elapsedMs } = await runOrthelElkCompat(graph);
      const norm = normalizeElkLayout(laidOut, "orthel-wasm", elapsedMs);
      const report = verifyLayoutInvariants(norm, graph);
      if (!report.passed) {
        const errs = report.violations
          .filter((v) => v.severity === "error")
          .slice(0, 3)
          .map((v) => `${v.code}: ${v.message}`)
          .join("; ");
        failures.push(`[prop_${i}] ${errs}`);
      }
    }

    expect(failures, failures.join("\n")).toEqual([]);
  });

  it("passes Rust native 400-graph property fuzzer + 1,000 malformed binary fuzz gate with zero failures and zero panics", () => {
    const { exitCode, report } = runNativeRustFuzz({
      graphs: GATES.propertyFuzz.rustTestGraphCount,
      malformed: GATES.propertyFuzz.rustTestMalformedCount,
      seed: GATES.propertyFuzz.seed,
      algo: "layered",
    });

    expect(exitCode, JSON.stringify(report.sampleFailures)).toBe(0);
    expect(report.abiRoundtripPassed).toBe(GATES.propertyFuzz.rustTestGraphCount);
    expect(report.determinismPassed).toBe(GATES.propertyFuzz.rustTestGraphCount);
    expect(report.graphFailureCount).toBe(0);
    expect(report.malformedPanics).toBe(0);
  });
});
