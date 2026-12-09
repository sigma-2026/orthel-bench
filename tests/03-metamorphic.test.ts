import { describe, expect, it } from "vitest";
import type { Direction, OrthelGraph, OrthelOptions } from "orthel";
import { SeededRng } from "../src/corpus/prng.js";
import { buildFullCorpus } from "../src/corpus/topologies.js";
import { loadOrthelModules } from "../src/engines/orthel-loader.js";
import { runOrthelElkCompat, runOrthelWasmDirect } from "../src/engines/orthel-wasm.js";
import { verifyLayoutInvariants } from "../src/oracle/invariants.js";
import { computeQualityMetrics } from "../src/oracle/metrics.js";
import { normalizeElkLayout } from "../src/oracle/normalize.js";
import { GATES } from "../src/config/gates.config.js";

function swapNodeDimensions(g: OrthelGraph): OrthelGraph {
  return {
    ...g,
    nodes: g.nodes.map((n) => ({ ...n, width: n.height, height: n.width })),
  };
}

describe("03. Metamorphic Testing (Determinism, 4-Direction Symmetry, Permutation Resilience)", () => {
  it("is 100% deterministic across repeated executions on diverse corpus graphs", async () => {
    const corpus = buildFullCorpus().filter((c) => c.category !== "stress-scale");

    for (const c of corpus) {
      const r1 = await runOrthelElkCompat(c.elkGraph);
      const r2 = await runOrthelElkCompat(c.elkGraph);
      const r3 = await runOrthelElkCompat(c.elkGraph);
      expect(r2.rawResult, `[${c.id}] run 1 vs run 2`).toEqual(r1.rawResult);
      expect(r3.rawResult, `[${c.id}] run 1 vs run 3`).toEqual(r1.rawResult);
    }
  });

  it("preserves topological & dimensional symmetry across all 4 flow directions (RIGHT / LEFT / DOWN / UP)", async () => {
    const mods = await loadOrthelModules();
    const targetIds = [
      "dag-simple-diamond",
      "dag-long-skip-edges",
      "dag-hourglass-layers",
      "real-cicd-release-dag",
      "tree-binary-depth3",
    ];
    const corpus = buildFullCorpus().filter((c) => targetIds.includes(c.id));

    for (const c of corpus) {
      const base = mods.elkCompat.fromElkGraph(c.elkGraph);
      const swapped = swapNodeDimensions(base.graph);

      const resR = (await runOrthelWasmDirect(base.graph, { ...base.options, direction: "right" }))
        .result;
      const resL = (await runOrthelWasmDirect(base.graph, { ...base.options, direction: "left" }))
        .result;
      const resD = (await runOrthelWasmDirect(swapped, { ...base.options, direction: "down" }))
        .result;
      const resU = (await runOrthelWasmDirect(swapped, { ...base.options, direction: "up" }))
        .result;

      // Mirror pairs (RIGHT <-> LEFT, DOWN <-> UP) must have identical layers, crossings, and dimensions
      expect(resL.metrics.layerCount, `[${c.id}] R vs L layerCount`).toBe(resR.metrics.layerCount);
      expect(resL.metrics.crossings, `[${c.id}] R vs L crossings`).toBe(resR.metrics.crossings);
      expect(Math.abs(resL.width - resR.width), `[${c.id}] R vs L width`).toBeLessThan(GATES.metamorphic.maxSymmetryDeltaPx);
      expect(Math.abs(resL.height - resR.height), `[${c.id}] R vs L height`).toBeLessThan(GATES.metamorphic.maxSymmetryDeltaPx);

      expect(resU.metrics.layerCount, `[${c.id}] D vs U layerCount`).toBe(resD.metrics.layerCount);
      expect(resU.metrics.crossings, `[${c.id}] D vs U crossings`).toBe(resD.metrics.crossings);
      expect(Math.abs(resU.width - resD.width), `[${c.id}] D vs U width`).toBeLessThan(GATES.metamorphic.maxSymmetryDeltaPx);
      expect(Math.abs(resU.height - resD.height), `[${c.id}] D vs U height`).toBeLessThan(GATES.metamorphic.maxSymmetryDeltaPx);

      // 90-degree rotation (RIGHT vs DOWN with transposed node w/h):
      // layerCount and crossings should match, and (width, height) should transpose cleanly!
      expect(resD.metrics.layerCount, `[${c.id}] R vs D layerCount`).toBe(resR.metrics.layerCount);
      expect(resD.metrics.crossings, `[${c.id}] R vs D crossings`).toBe(resR.metrics.crossings);
      expect(Math.abs(resD.width - resR.height), `[${c.id}] R.h vs D.w`).toBeLessThan(GATES.metamorphic.maxSymmetryDeltaPx);
      expect(Math.abs(resD.height - resR.width), `[${c.id}] R.w vs D.h`).toBeLessThan(GATES.metamorphic.maxSymmetryDeltaPx);
    }
  });

  it("passes all geometric invariants for both placement strategies (balanced & compact) across all 4 directions", async () => {
    const sampleCases = buildFullCorpus().filter((c) =>
      [
        "dag-simple-diamond",
        "dag-ladder-6",
        "cyclic-nested-feedback-loops",
        "ports-fixed-order-bus",
        "group-two-sibling-groups",
        "real-ai-rag-pipeline",
      ].includes(c.id),
    );
    const directions: Direction[] = ["right", "down", "left", "up"];
    const strategies: Array<NonNullable<OrthelOptions["placementStrategy"]>> = [
      "balanced",
      "compact",
    ];

    for (const c of sampleCases) {
      for (const dir of directions) {
        for (const strat of strategies) {
          const cloned = structuredClone(c.elkGraph);
          cloned.layoutOptions = {
            ...(cloned.layoutOptions ?? {}),
            "elk.direction": dir.toUpperCase(),
            "elk.layered.nodePlacement.strategy":
              strat === "balanced" ? "BRANDES_KOEPF" : "SIMPLE",
          };
          const { laidOut, elapsedMs } = await runOrthelElkCompat(cloned);
          const norm = normalizeElkLayout(laidOut, "orthel-wasm", elapsedMs);
          const report = verifyLayoutInvariants(norm, cloned);
          expect(
            report.passed,
            `[${c.id} dir=${dir} strat=${strat}] ${report.violations.map((v) => v.message).join("; ")}`,
          ).toBe(true);
        }
      }
    }
  });

  it("remains invariant-clean and quality-bounded under random input node & edge permutations", async () => {
    const rng = new SeededRng(998877);
    const targetCases = buildFullCorpus().filter((c) =>
      ["dag-hourglass-layers", "real-cicd-release-dag", "real-etl-data-lineage"].includes(c.id),
    );

    for (const c of targetCases) {
      const baseline = await runOrthelElkCompat(c.elkGraph);
      const baseNorm = normalizeElkLayout(baseline.laidOut, "orthel-wasm", baseline.elapsedMs);
      const baseMetrics = computeQualityMetrics(baseNorm);

      for (let p = 0; p < GATES.metamorphic.permutationTrials; p++) {
        const permuted = structuredClone(c.elkGraph);
        permuted.children = rng.shuffle(permuted.children ?? []);
        permuted.edges = rng.shuffle(permuted.edges ?? []);

        const run = await runOrthelElkCompat(permuted);
        const norm = normalizeElkLayout(run.laidOut, "orthel-wasm", run.elapsedMs);
        const inv = verifyLayoutInvariants(norm, permuted);
        const m = computeQualityMetrics(norm, inv);

        expect(inv.passed, `[${c.id} perm=${p}] invariant failure`).toBe(true);
        // Area shouldn't explode wildly just from input array order shuffling
        expect(m.area, `[${c.id} perm=${p}] area blow-up`).toBeLessThanOrEqual(
          Math.max(baseMetrics.area * GATES.metamorphic.maxPermutationAreaMultiplier, baseMetrics.area + 50_000),
        );
      }
    }
  });
});
