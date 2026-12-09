import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildFullCorpus } from "../src/corpus/topologies.js";
import { BENCH_ROOT } from "../src/engines/orthel-loader.js";
import {
  loadShadowTrafficJsonl,
  runDifferentialSuite,
} from "../src/shadow/shadow-replay.js";
import { GATES } from "../src/config/gates.config.js";

describe("04. Black-Box Shadow Differential Testing (elkjs vs @orthel/elk-compat)", () => {
  it("achieves 100% Contract Parity and strong speedup against black-box elkjs across the full original corpus", async () => {
    const corpus = buildFullCorpus();
    // Warmup
    await runDifferentialSuite(corpus.slice(0, 2));

    const { reports, summary } = await runDifferentialSuite(corpus);

    const contractFailures = reports
      .filter((r) => !r.contractParity.passed)
      .map((r) => `${r.caseId}: ${r.contractParity.issues.join("; ")}`);

    expect(contractFailures, contractFailures.join("\n")).toEqual([]);
    expect(summary.orthelInvariantErrors).toBe(GATES.shadowDifferential.maxOrthelHardErrors);
    expect(summary.orthelOkCount).toBe(corpus.length);
    // Orthel WASM should be markedly faster than elkjs across the corpus
    expect(summary.medianSpeedup).toBeGreaterThan(GATES.shadowDifferential.minMedianSpeedupVsElk);
  });

  it("replays recorded frontend shadow traffic (.jsonl) with 100% Contract Parity and zero hard errors", async () => {
    const trafficPath = resolve(BENCH_ROOT, "traffic/sample-frontend-traffic.jsonl");
    const cases = loadShadowTrafficJsonl(trafficPath);
    expect(cases.length).toBeGreaterThanOrEqual(6);

    const { reports, summary } = await runDifferentialSuite(cases);

    const failures = reports
      .filter((r) => !r.contractParity.passed)
      .map((r) => `${r.caseId}: ${r.contractParity.issues.join("; ")}`);

    expect(failures, failures.join("\n")).toEqual([]);
    expect(summary.orthelInvariantErrors).toBe(GATES.shadowDifferential.maxOrthelHardErrors);
    expect(summary.contractParityPassed).toBe(cases.length);
  });
});
