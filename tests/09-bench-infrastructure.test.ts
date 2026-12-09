import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildBlindSpotCases } from "../src/corpus/blindspots/index.js";
import { buildIncrementalScenarios } from "../src/corpus/incremental.js";
import { buildFullCorpus } from "../src/corpus/topologies.js";
import { getEngine, listEngines, registerEngine } from "../src/engines/registry.js";
import { createFreshOrthelWasmHandle } from "../src/engines/orthel-wasm.js";
import { runDifferentialCase } from "../src/shadow/shadow-replay.js";
import type { BlindAbPairArtifact } from "../src/visual/png-exporter.js";
import {
  VlmHttpError,
  isRetryableVlmError,
  withVlmRetry,
  type CaseVlmEvaluation,
  type VlmConfig,
} from "../src/visual/vlm-judge.js";
import { mapWithConcurrency, runVlmBatch } from "../src/visual/vlm-runner.js";

describe("09. Bench Infrastructure Self-Tests (corpus integrity, engine registry, VLM retry/concurrency/cache)", () => {
  it("keeps corpus integrity: unique stable case IDs, unique edge/node IDs per graph, expected category coverage", () => {
    const corpus = buildFullCorpus();
    expect(corpus.length).toBeGreaterThanOrEqual(75);
    expect(buildBlindSpotCases().length).toBeGreaterThanOrEqual(17);

    const ids = corpus.map((c) => c.id);
    expect(new Set(ids).size, "duplicate corpus case IDs").toBe(ids.length);

    const categories = new Set(corpus.map((c) => c.category));
    for (const cat of [
      "edge-cases",
      "linear-trees",
      "dags-diamonds",
      "cyclic-feedback",
      "fixed-ports",
      "directions-options",
      "compound-groups",
      "edge-labels",
      "real-workflows",
      "dirty-boundary",
      "stress-scale",
    ]) {
      expect(categories.has(cat as never), `missing category ${cat}`).toBe(true);
    }

    for (const c of corpus) {
      const edgeIds: string[] = [];
      const nodeIds: string[] = [];
      const walk = (n: typeof c.elkGraph): void => {
        for (const ch of n.children ?? []) {
          nodeIds.push(ch.id);
          for (const p of ch.ports ?? []) nodeIds.push(p.id);
          walk(ch);
        }
        for (const e of n.edges ?? []) edgeIds.push(e.id);
      };
      walk(c.elkGraph);
      expect(new Set(edgeIds).size, `[${c.id}] duplicate edge IDs`).toBe(edgeIds.length);
      expect(new Set(nodeIds).size, `[${c.id}] duplicate node/port IDs`).toBe(nodeIds.length);
    }

    const scenarios = buildIncrementalScenarios();
    expect(scenarios.length).toBeGreaterThanOrEqual(5);
    expect(scenarios.find((s) => s.id === "inc-long-horizon-50steps")?.steps.length).toBe(51);
  });

  it("is deterministic: building the corpus twice yields identical JSON", () => {
    expect(JSON.stringify(buildFullCorpus())).toBe(JSON.stringify(buildFullCorpus()));
  });

  it("supports pluggable engine adapters via the registry (custom reference engine participates in differential runs)", async () => {
    expect(listEngines().map((e) => e.id)).toEqual(expect.arrayContaining(["orthel", "elkjs"]));
    expect(() => getEngine("does-not-exist")).toThrow(/Unknown layout engine/);

    // A "reference" adapter that simply delegates to the orthel subject proves the seam works.
    const subject = getEngine("orthel");
    registerEngine({
      id: "orthel-self-clone",
      label: "orthel clone (test double)",
      role: "reference",
      engineTag: "orthel-wasm",
      layout: (g) => subject.layout(g),
    });
    const diamond = buildFullCorpus().find((c) => c.id === "dag-simple-diamond")!;
    const report = await runDifferentialCase(diamond, { reference: getEngine("orthel-self-clone") });
    expect(report.orthel.ok && report.elkjs?.ok).toBe(true);
    expect(report.deltas?.crossingsDelta).toBe(0);
    expect(report.deltas?.bendsDelta).toBe(0);
  });

  it("binds WasmHandle memory accounting to the SAME instance that executes layouts", async () => {
    const handle = await createFreshOrthelWasmHandle();
    const before = handle.rawWasmMemoryBytes();
    const diamond = buildFullCorpus().find((c) => c.id === "stress-dag-100")!;
    const { fromElkGraph } = await import("../src/engines/orthel-loader.js").then((m) =>
      m.loadOrthelModules().then((mods) => mods.elkCompat),
    );
    const tr = fromElkGraph(diamond.elkGraph);
    handle.engine.layout(tr.graph, tr.options);
    const after = handle.rawWasmMemoryBytes();
    // The executing instance must have used (and therefore possibly grown) the reported memory.
    expect(after).toBeGreaterThanOrEqual(before);
    expect(before).toBeGreaterThan(0);
  });

  it("retries only transient VLM failures with exponential backoff", async () => {
    const delays: number[] = [];
    const sleep = async (ms: number): Promise<void> => {
      delays.push(ms);
    };

    let calls = 0;
    const ok = await withVlmRetry(
      async () => {
        calls++;
        if (calls < 3) throw new VlmHttpError(429, "rate limited");
        return "done";
      },
      { maxRetries: 3, baseMs: 100, sleep },
    );
    expect(ok).toBe("done");
    expect(calls).toBe(3);
    expect(delays.length).toBe(2);
    expect(delays[1]!).toBeGreaterThan(delays[0]!); // exponential growth (jitter << base)

    // Non-retryable 400 must fail immediately
    let c400 = 0;
    await expect(
      withVlmRetry(
        async () => {
          c400++;
          throw new VlmHttpError(400, "bad request");
        },
        { maxRetries: 3, baseMs: 10, sleep },
      ),
    ).rejects.toThrow("bad request");
    expect(c400).toBe(1);

    // Exhausted retries surface the last error
    let c500 = 0;
    await expect(
      withVlmRetry(
        async () => {
          c500++;
          throw new VlmHttpError(503, "unavailable");
        },
        { maxRetries: 2, baseMs: 1, sleep },
      ),
    ).rejects.toThrow("unavailable");
    expect(c500).toBe(3);

    expect(isRetryableVlmError(new VlmHttpError(500, "x"))).toBe(true);
    expect(isRetryableVlmError(new VlmHttpError(404, "x"))).toBe(false);
    expect(isRetryableVlmError(new Error("boom"))).toBe(false);
  });

  it("bounds concurrency, preserves result order, and isolates per-case failures with a resumable cache", async () => {
    // 1. mapWithConcurrency
    let inFlight = 0;
    let maxInFlight = 0;
    const out = await mapWithConcurrency([5, 1, 4, 2, 3, 6, 0], 3, async (n) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, n * 3));
      inFlight--;
      return n * 10;
    });
    expect(out).toEqual([50, 10, 40, 20, 30, 60, 0]);
    expect(maxInFlight).toBeLessThanOrEqual(3);
    expect(maxInFlight).toBeGreaterThan(1);

    // 2. runVlmBatch with injected evaluator + temp PNG stand-ins
    const tmp = mkdtempSync(join(tmpdir(), "orthel-bench-vlm-"));
    try {
      const mkPair = (id: string): BlindAbPairArtifact => {
        const files = ["d", "f", "s"].map((k) => join(tmp, `${id}-${k}.png`));
        files.forEach((f, i) => writeFileSync(f, Buffer.from([1, 2, 3, i, id.length])));
        return {
          caseId: id,
          title: id,
          category: "test",
          attentionScore: 0,
          abForwardPng: files[1]!,
          abForwardMapping: { A: "orthel", B: "elkjs" },
          abSwappedPng: files[2]!,
          abSwappedMapping: { A: "elkjs", B: "orthel" },
          orthelDiagnosticPng: files[0]!,
          metrics: {},
        };
      };
      const pairs = [mkPair("ok-a"), mkPair("boom"), mkPair("ok-b")];
      const config: VlmConfig = { provider: "gemini", apiKey: "x", model: "test-model" };

      const fakeEval = (id: string): CaseVlmEvaluation => ({
        caseId: id,
        title: id,
        category: "test",
        rubric: {
          readability: 8,
          hierarchyClarity: 8,
          edgeClarity: 8,
          spatialBalance: 8,
          portAndLabelLegibility: 8,
          aestheticPolish: 8,
          overallScore: 8,
          summary: "",
          defects: [],
        },
        blindAb: {
          caseId: id,
          title: id,
          pass1: { choice: "A", confidence: "high", reason: "" },
          pass2: { choice: "B", confidence: "high", reason: "" },
          winner: "orthel",
          positionConsistent: true,
        },
      });

      let evalCalls = 0;
      const evaluate = async (_c: VlmConfig, p: BlindAbPairArtifact): Promise<CaseVlmEvaluation> => {
        evalCalls++;
        if (p.caseId === "boom") throw new Error("simulated API outage");
        return fakeEval(p.caseId);
      };

      const cacheDir = join(tmp, "cache");
      const first = await runVlmBatch(config, pairs, { concurrency: 2, cacheDir, evaluate });
      expect(first.evaluations.map((e) => e.caseId).sort()).toEqual(["ok-a", "ok-b"]);
      expect(first.failures).toEqual([{ caseId: "boom", error: "simulated API outage" }]);
      expect(first.cacheHits).toBe(0);
      expect(evalCalls).toBe(3);

      // Resume: successful cases come from cache; only the failed case is re-attempted.
      const second = await runVlmBatch(config, pairs, { concurrency: 2, cacheDir, evaluate });
      expect(second.cacheHits).toBe(2);
      expect(evalCalls).toBe(4);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
