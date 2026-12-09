import { describe, expect, it } from "vitest";
import type { PreviousLayout } from "orthel";
import { buildIncrementalScenarios } from "../src/corpus/incremental.js";
import { runElkJsBlackBox } from "../src/engines/elkjs-blackbox.js";
import { loadOrthelModules } from "../src/engines/orthel-loader.js";
import { getOrthelWasmHandle } from "../src/engines/orthel-wasm.js";
import { verifyLayoutInvariants } from "../src/oracle/invariants.js";
import { computeQualityMetrics, computeStepChurn } from "../src/oracle/metrics.js";
import { normalizeElkLayout } from "../src/oracle/normalize.js";
import type { NormalizedLayout, StepChurnMetrics } from "../src/types.js";
import { GATES } from "../src/config/gates.config.js";

describe("05. Multi-Step Incremental Mental-Map Churn Verification", () => {
  it("preserves geometric invariants at every step and keeps order inversions & drift bounded compared to stateless elkjs", async () => {
    const mods = await loadOrthelModules();
    const { engine } = await getOrthelWasmHandle();
    const scenarios = buildIncrementalScenarios();

    for (const scenario of scenarios) {
      let prevOrthelNorm: NormalizedLayout | null = null;
      let prevOrthelById = new Map<string, { x: number; y: number; layer: number; order: number }>();
      let prevElkNorm: NormalizedLayout | null = null;

      const orthelChurn: StepChurnMetrics[] = [];
      const elkChurn: StepChurnMetrics[] = [];

      for (let s = 0; s < scenario.steps.length; s++) {
        const step = scenario.steps[s]!;

        // --- Stateful Orthel (Mental-Map enabled) ---
        const tr = mods.elkCompat.fromElkGraph(step.elkGraph);
        const prevNodes: PreviousLayout["nodes"] = [];
        for (const [strId, nodeIdx] of tr.nodeIndexById.entries()) {
          const hist = prevOrthelById.get(strId);
          if (hist) {
            prevNodes.push({
              nodeId: tr.graph.nodes[nodeIdx]!.id,
              x: hist.x,
              y: hist.y,
              layer: hist.layer,
              order: hist.order,
            });
          }
        }
        if (prevNodes.length > 0) {
          tr.graph.previousLayout = { nodes: prevNodes };
        }

        const t0 = performance.now();
        const rawRes = engine.layout(tr.graph, { ...tr.options, stabilityWeight: GATES.mentalMapChurn.stabilityWeight });
        const oMs = performance.now() - t0;
        const laidOut = mods.elkCompat.applyElkResult(step.elkGraph, rawRes, tr);
        const oNorm = normalizeElkLayout(laidOut, "orthel-wasm", oMs);
        const oInv = verifyLayoutInvariants(oNorm, step.elkGraph);
        const oMetrics = computeQualityMetrics(oNorm, oInv);

        expect(
          oInv.passed,
          `[${scenario.id} step ${s}: ${step.label}] invariant errors: ${oInv.violations.map((v) => v.message).join("; ")}`,
        ).toBe(true);

        orthelChurn.push(computeStepChurn(s, step.label, prevOrthelNorm, oNorm, oMetrics));

        // Save history keyed by string node ID for next step
        const nextHistory = new Map<string, { x: number; y: number; layer: number; order: number }>();
        for (const [strId, nodeIdx] of tr.nodeIndexById.entries()) {
          const placed = rawRes.nodes[nodeIdx]!;
          nextHistory.set(strId, {
            x: placed.x,
            y: placed.y,
            layer: placed.layer,
            order: placed.order,
          });
        }
        prevOrthelById = nextHistory;
        prevOrthelNorm = oNorm;

        // --- Stateless Black-Box elkjs ---
        const elkRun = await runElkJsBlackBox(step.elkGraph);
        const eNorm = normalizeElkLayout(elkRun.laidOut, "elkjs", elkRun.elapsedMs);
        const eMetrics = computeQualityMetrics(eNorm);
        elkChurn.push(computeStepChurn(s, step.label, prevElkNorm, eNorm, eMetrics));
        prevElkNorm = eNorm;
      }

      const avgOrthelInversion =
        orthelChurn.slice(1).reduce((sum, x) => sum + x.orderInversionRate, 0) /
        Math.max(1, orthelChurn.length - 1);
      const avgElkInversion =
        elkChurn.slice(1).reduce((sum, x) => sum + x.orderInversionRate, 0) /
        Math.max(1, elkChurn.length - 1);

      // Stateful orthel must keep average pairwise order inversion rate very low (< 12%)
      expect(
        avgOrthelInversion,
        `[${scenario.id}] orthel order inversion=${avgOrthelInversion.toFixed(4)} vs elk=${avgElkInversion.toFixed(4)}`,
      ).toBeLessThan(GATES.mentalMapChurn.maxAvgOrderInversionRate);

      // Drift check: final incremental step vs fresh stateless orthel layout should not wildly degrade crossings
      const finalStep = scenario.steps[scenario.steps.length - 1]!;
      const freshTr = mods.elkCompat.fromElkGraph(finalStep.elkGraph);
      const freshRaw = engine.layout(freshTr.graph, { ...freshTr.options, stabilityWeight: 0.0 });
      const freshLaidOut = mods.elkCompat.applyElkResult(finalStep.elkGraph, freshRaw, freshTr);
      const freshMetrics = computeQualityMetrics(
        normalizeElkLayout(freshLaidOut, "orthel-wasm", 0),
      );
      const finalIncCrossings = orthelChurn[orthelChurn.length - 1]!.crossings;

      expect(
        finalIncCrossings,
        `[${scenario.id}] final incremental crossings (${finalIncCrossings}) drifted too far from fresh (${freshMetrics.edgeCrossings})`,
      ).toBeLessThanOrEqual(Math.max(freshMetrics.edgeCrossings * 2 + 4, 8));
    }
  });
});
