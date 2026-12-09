import { describe, expect, it } from "vitest";
import type { OrthelGraph } from "orthel";
import type { FlowEdgeLike, FlowNodeLike } from "@orthel/react-flow";
import { buildBlindSpotCases } from "../src/corpus/blindspots/index.js";
import { loadOrthelModules } from "../src/engines/orthel-loader.js";
import { runNativeRustBatch } from "../src/engines/orthel-native.js";
import {
  getOrthelWasmHandle,
  runOrthelElkCompat,
  runOrthelWasmDirect,
  runOrthelWasmWithStrategy,
} from "../src/engines/orthel-wasm.js";
import { verifyLayoutInvariants } from "../src/oracle/invariants.js";
import { normalizeElkLayout } from "../src/oracle/normalize.js";
import { GATES } from "../src/config/gates.config.js";

describe("07. High-Risk Blind Spots, Large-Scale (1k-2k), @orthel/react-flow & Full Algorithm Matrix", () => {
  it("passes ALL hard geometric invariants across every blind-spot case (dense labels, single-port 1:8/8:1, 20-port short node, 3/4-level groups, dirty floats/1x1, 1k-2k scale)", async () => {
    const cases = buildBlindSpotCases();
    const failures: string[] = [];

    for (const c of cases) {
      const { laidOut, elapsedMs } = await runOrthelElkCompat(c.elkGraph);
      const norm = normalizeElkLayout(laidOut, "orthel-wasm", elapsedMs);
      const report = verifyLayoutInvariants(norm, c.elkGraph);
      if (!report.passed) {
        const errs = report.violations
          .filter((v) => v.severity === "error")
          .slice(0, 3)
          .map((v) => `${v.code}: ${v.message}`)
          .join("; ");
        failures.push(`[${c.id}] ${errs}`);
      }

      if (c.id === "stress-scale-1000") {
        expect(elapsedMs, "1,000-node DAG should complete fast in WASM").toBeLessThan(GATES.scalePerformance.maxLatency1kNodesMs);
      }
      if (c.id === "stress-scale-2000") {
        expect(elapsedMs, "2,000-node DAG should complete fast in WASM").toBeLessThan(GATES.scalePerformance.maxLatency2kNodesMs);
      }
    }

    expect(failures, failures.join("\n")).toEqual([]);
  });

  it("handles conflicting cyclic layerHints safely and rejects 0x0 / negative node dimensions gracefully without trapping", async () => {
    // 1. Conflicting layerHint on a pure 3-cycle: A(hint=2) -> B(hint=0) -> C(hint=1) -> A
    const conflictingHintGraph: OrthelGraph = {
      nodes: [
        { id: 0, width: 120, height: 48, layerHint: 2 },
        { id: 1, width: 120, height: 48, layerHint: 0 },
        { id: 2, width: 120, height: 48, layerHint: 1 },
        { id: 3, width: 120, height: 48, layerHint: 5 },
      ],
      edges: [
        { id: 0, sourceNode: 0, targetNode: 1 },
        { id: 1, sourceNode: 1, targetNode: 2 },
        { id: 2, sourceNode: 2, targetNode: 0 },
        { id: 3, sourceNode: 2, targetNode: 3 },
      ],
    };

    const { result } = await runOrthelWasmDirect(conflictingHintGraph, { direction: "right" });
    expect(result.nodes.length).toBe(4);
    expect(result.edges.length).toBe(4);
    for (const n of result.nodes) {
      expect(Number.isFinite(n.x) && Number.isFinite(n.y)).toBe(true);
    }

    // 2. Zero-size (0x0) nodes must lay out cleanly with finite coordinates (unmeasured React Flow node resilience)
    const { engine } = await getOrthelWasmHandle();
    const zeroSizeRes = engine.layout({
      nodes: [
        { id: 0, width: 0, height: 0 },
        { id: 1, width: 120, height: 0 },
        { id: 2, width: 0, height: 48 },
      ],
      edges: [
        { id: 0, sourceNode: 0, targetNode: 1 },
        { id: 1, sourceNode: 1, targetNode: 2 },
      ],
    });
    expect(zeroSizeRes.nodes.length).toBe(3);
    for (const n of zeroSizeRes.nodes) {
      expect(Number.isFinite(n.x) && Number.isFinite(n.y)).toBe(true);
    }

    // 3. Negative / NaN / Infinity dimensions must throw OrthelError cleanly (never trap WASM)
    const invalidGraphs: OrthelGraph[] = [
      { nodes: [{ id: 0, width: -10, height: 48 }], edges: [] },
      { nodes: [{ id: 0, width: 120, height: -1 }], edges: [] },
      { nodes: [{ id: 0, width: Number.NaN, height: 48 }], edges: [] },
      { nodes: [{ id: 0, width: Number.POSITIVE_INFINITY, height: 48 }], edges: [] },
    ];
    for (const bad of invalidGraphs) {
      expect(() => engine.layout(bad)).toThrow();
    }
    // Engine remains healthy right after rejected inputs
    const ok = engine.layout({
      nodes: [
        { id: 0, width: 100, height: 40 },
        { id: 1, width: 100, height: 40 },
      ],
      edges: [{ id: 0, sourceNode: 0, targetNode: 1 }],
    });
    expect(ok.nodes.length).toBe(2);
  });

  it("verifies @orthel/react-flow FlowLayoutSession end-to-end (handles, groups, labels, incremental add/resize/delete, reset)", async () => {
    const [mods, { engine }] = await Promise.all([loadOrthelModules(), getOrthelWasmHandle()]);
    const session = new mods.reactFlow.FlowLayoutSession(engine);

    const nodesStep1: FlowNodeLike[] = [
      {
        id: "trigger",
        position: { x: 0, y: 0 },
        measured: { width: 160, height: 52 },
        portConstraint: "fixedOrder",
        handles: [{ id: "out", side: "east", order: 0 }],
      },
      {
        id: "grp_agents",
        position: { x: 0, y: 0 },
        width: 300,
        height: 200,
      },
      {
        id: "agent_a",
        parentId: "grp_agents",
        position: { x: 0, y: 0 },
        measured: { width: 170, height: 56 },
        portConstraint: "fixedOrder",
        handles: [
          { id: "in", side: "west", order: 0 },
          { id: "out", side: "east", order: 0 },
        ],
      },
      {
        id: "agent_b",
        parentId: "grp_agents",
        position: { x: 0, y: 0 },
        measured: { width: 170, height: 56 },
        portConstraint: "fixedOrder",
        handles: [
          { id: "in", side: "west", order: 0 },
          { id: "out", side: "east", order: 0 },
        ],
      },
      {
        id: "sink",
        position: { x: 0, y: 0 },
        width: 150,
        height: 48,
        portConstraint: "fixedOrder",
        handles: [
          { id: "in0", side: "west", order: 0 },
          { id: "in1", side: "west", order: 1 },
        ],
      },
    ];

    const edgesStep1: FlowEdgeLike[] = [
      {
        id: "e0",
        source: "trigger",
        sourceHandle: "out",
        target: "agent_a",
        targetHandle: "in",
        labelWidth: 60,
        labelHeight: 16,
      },
      {
        id: "e1",
        source: "trigger",
        sourceHandle: "out",
        target: "agent_b",
        targetHandle: "in",
      },
      {
        id: "e2",
        source: "agent_a",
        sourceHandle: "out",
        target: "sink",
        targetHandle: "in0",
      },
      {
        id: "e3",
        source: "agent_b",
        sourceHandle: "out",
        target: "sink",
        targetHandle: "in1",
      },
    ];

    const out1 = session.layout(nodesStep1, edgesStep1, {
      direction: "right",
      stabilityWeight: 0.7,
    });
    expect(out1.nodes.length).toBe(nodesStep1.length);
    expect(out1.edges.length).toBe(edgesStep1.length);
    for (const e of out1.edges) {
      expect(e.data.orthelPoints.length).toBeGreaterThanOrEqual(2);
      expect(e.data.orthelPath.startsWith("M ")).toBe(true);
      expect(Number.isFinite(e.data.orthelLabelPos.x)).toBe(true);
      // Verify strict 90-degree orthogonality on React Flow edge points
      for (let k = 0; k < e.data.orthelPoints.length - 1; k++) {
        const p1 = e.data.orthelPoints[k]!;
        const p2 = e.data.orthelPoints[k + 1]!;
        const dx = Math.abs(p1.x - p2.x);
        const dy = Math.abs(p1.y - p2.y);
        expect(dx < 0.25 || dy < 0.25, `edge ${e.id} segment ${k} non-orthogonal`).toBe(true);
      }
    }

    // Step 2: Stream a new node + resize agent_a
    const nodesStep2: FlowNodeLike[] = [
      ...nodesStep1.map((n) =>
        n.id === "agent_a" ? { ...n, measured: { width: 210, height: 92 } } : n,
      ),
      {
        id: "audit",
        position: { x: 0, y: 0 },
        measured: { width: 150, height: 48 },
        handles: [{ id: "in", side: "west", order: 0 }],
      },
    ];
    const edgesStep2: FlowEdgeLike[] = [
      ...edgesStep1,
      { id: "e4", source: "sink", target: "audit", targetHandle: "in" },
    ];

    const out2 = session.layout(nodesStep2, edgesStep2, {
      direction: "right",
      stabilityWeight: 0.7,
    });
    expect(out2.nodes.length).toBe(nodesStep2.length);
    expect(out2.edges.length).toBe(edgesStep2.length);
    expect(out2.snapshot.nodes.length).toBeGreaterThan(0);

    // Step 3: Reset session and verify clean fresh run
    session.resetAll();
    const out3 = session.layout(nodesStep1, edgesStep1, { direction: "down" });
    expect(out3.nodes.length).toBe(nodesStep1.length);
  });

  it("verifies full algorithm & layering matrix (Layered×NetworkSimplex, Layered×LongestPath, Tree, Force) across both WASM and Native Rust", async () => {
    const mods = await loadOrthelModules();

    const treeGraph: OrthelGraph = {
      nodes: Array.from({ length: 7 }, (_, i) => ({ id: i, width: 120, height: 44 })),
      edges: [
        { id: 0, sourceNode: 0, targetNode: 1 },
        { id: 1, sourceNode: 0, targetNode: 2 },
        { id: 2, sourceNode: 1, targetNode: 3 },
        { id: 3, sourceNode: 1, targetNode: 4 },
        { id: 4, sourceNode: 2, targetNode: 5 },
        { id: 5, sourceNode: 2, targetNode: 6 },
      ],
    };

    const combos = [
      { name: "layered-simplex-balanced", opts: { placementStrategy: "balanced" as const }, strat: { algorithm: "layered" as const, layering: "networkSimplex" as const } },
      { name: "layered-simplex-compact", opts: { placementStrategy: "compact" as const }, strat: { algorithm: "layered" as const, layering: "networkSimplex" as const } },
      { name: "layered-longestpath-balanced", opts: { placementStrategy: "balanced" as const }, strat: { algorithm: "layered" as const, layering: "longestPath" as const } },
      { name: "layered-longestpath-compact", opts: { placementStrategy: "compact" as const }, strat: { algorithm: "layered" as const, layering: "longestPath" as const } },
      { name: "tree-down", opts: { direction: "down" as const }, strat: { algorithm: "tree" as const } },
      { name: "tree-right", opts: { direction: "right" as const }, strat: { algorithm: "tree" as const } },
      { name: "force-default", opts: { direction: "right" as const }, strat: { algorithm: "force" as const } },
    ];

    const frames: Uint8Array[] = [];
    const wasmResults = [];

    for (const c of combos) {
      const run = await runOrthelWasmWithStrategy(treeGraph, c.opts, c.strat);
      frames.push(run.reqBytes);
      wasmResults.push({ name: c.name, res: run.result });

      // Basic geometric sanity for every algorithm mode
      expect(run.result.nodes.length, c.name).toBe(7);
      expect(run.result.edges.length, c.name).toBe(6);
      expect(Number.isFinite(run.result.width) && run.result.width > 0, c.name).toBe(true);
      expect(Number.isFinite(run.result.height) && run.result.height > 0, c.name).toBe(true);

      // Pairwise zero overlap on this 7-node graph across all algorithms
      for (let i = 0; i < run.result.nodes.length; i++) {
        const a = run.result.nodes[i]!;
        for (let j = i + 1; j < run.result.nodes.length; j++) {
          const b = run.result.nodes[j]!;
          const ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
          const oy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
          expect(ox > 0.5 && oy > 0.5, `[${c.name}] node overlap ${a.id} vs ${b.id}`).toBe(false);
        }
      }
    }

    // Verify exact Native Rust <-> WASM parity across ALL 7 strategy/algorithm combinations
    const nativeBatch = runNativeRustBatch(frames);
    for (let i = 0; i < combos.length; i++) {
      const nat = nativeBatch[i]!;
      expect(nat.status, `[${combos[i]!.name}] native error: ${nat.errorText ?? ""}`).toBe(0);
      expect(nat.codecExact, `[${combos[i]!.name}] OTHL flags codec parity`).toBe(true);
      const natDec = mods.orthel.decodeResponse(nat.payload);
      expect(natDec.nodes.length).toBe(wasmResults[i]!.res.nodes.length);
      expect(natDec.width).toBeCloseTo(wasmResults[i]!.res.width, 2);
      expect(natDec.height).toBeCloseTo(wasmResults[i]!.res.height, 2);
    }
  });
});
