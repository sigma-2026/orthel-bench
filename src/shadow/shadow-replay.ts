import { readFileSync } from "node:fs";
import type { ElkCompatNode } from "@orthel/elk-compat";
import {
  DEFAULT_REFERENCE_ID,
  DEFAULT_SUBJECT_ID,
  getEngine,
  type LayoutEngineAdapter,
} from "../engines/registry.js";
import { verifyLayoutInvariants } from "../oracle/invariants.js";
import { computeQualityMetrics } from "../oracle/metrics.js";
import { extractExpectedIds, normalizeElkLayout } from "../oracle/normalize.js";
import type {
  CorpusCategory,
  DifferentialCaseReport,
  EngineRunResult,
} from "../types.js";

export interface ReplayInputCase {
  id: string;
  title: string;
  category: CorpusCategory | "shadow-traffic";
  description: string;
  elkGraph: ElkCompatNode;
  compareWithElk?: boolean;
}

export interface ShadowSummary {
  totalCases: number;
  orthelOkCount: number;
  elkjsOkCount: number;
  contractParityPassed: number;
  orthelInvariantErrors: number;
  orthelInvariantWarnings: number;
  elkjsInvariantErrors: number;
  elkjsInvariantWarnings: number;
  medianSpeedup: number;
  meanSpeedup: number;
  totalOrthelMs: number;
  totalElkjsMs: number;
  crossingsWinOrTieRate: number;
  bendsWinOrTieRate: number;
  orthelTotalCrossings: number;
  elkjsTotalCrossings: number;
  orthelTotalBends: number;
  elkjsTotalBends: number;
  orthelTotalEdgeThroughNode: number;
  elkjsTotalEdgeThroughNode: number;
}

export interface DifferentialEngines {
  /** Engine under test (fills the `orthel` report slot). Default: registered `orthel`. */
  subject?: LayoutEngineAdapter;
  /** Black-box comparison baseline (fills the `elkjs` report slot). Default: registered `elkjs`. */
  reference?: LayoutEngineAdapter;
}

async function runAdapter(
  adapter: LayoutEngineAdapter,
  input: ReplayInputCase,
): Promise<EngineRunResult> {
  try {
    const { laidOut, elapsedMs } = await adapter.layout(input.elkGraph);
    const layout = normalizeElkLayout(laidOut, adapter.engineTag, elapsedMs);
    const invariants = verifyLayoutInvariants(layout, input.elkGraph);
    const metrics = computeQualityMetrics(layout, invariants);
    return { ok: true, layout, invariants, metrics, elapsedMs };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      elapsedMs: 0,
    };
  }
}

export async function runDifferentialCase(
  input: ReplayInputCase,
  engines: DifferentialEngines = {},
): Promise<DifferentialCaseReport> {
  const subject = engines.subject ?? getEngine(DEFAULT_SUBJECT_ID);
  const reference = engines.reference ?? getEngine(DEFAULT_REFERENCE_ID);

  const orthelRes = await runAdapter(subject, input);
  const elkRes =
    input.compareWithElk !== false ? await runAdapter(reference, input) : undefined;

  // 3. Evaluate Contract Parity
  const issues: string[] = [];
  const expected = extractExpectedIds(input.elkGraph);

  if (!orthelRes.ok) {
    issues.push(`Orthel failed: ${orthelRes.error}`);
  } else if (orthelRes.layout && orthelRes.invariants) {
    if (orthelRes.layout.nodes.length !== expected.leafNodeIds.size) {
      issues.push(
        `Orthel node count mismatch (${orthelRes.layout.nodes.length} vs ${expected.leafNodeIds.size})`,
      );
    }
    if (orthelRes.layout.ports.length !== expected.portIds.size) {
      issues.push(
        `Orthel port count mismatch (${orthelRes.layout.ports.length} vs ${expected.portIds.size})`,
      );
    }
    if (orthelRes.layout.edges.length !== expected.edgeIds.size) {
      issues.push(
        `Orthel edge count mismatch (${orthelRes.layout.edges.length} vs ${expected.edgeIds.size})`,
      );
    }
    if (!orthelRes.invariants.passed) {
      issues.push(
        `Orthel failed ${orthelRes.invariants.errorCount} hard geometric invariant(s)`,
      );
    }
  }

  if (elkRes && !elkRes.ok && orthelRes.ok) {
    // Not a contract failure for orthel; note for info only
  }

  // 4. Compute Pareto Metric Deltas (only when both succeeded)
  let deltas: DifferentialCaseReport["deltas"];
  if (orthelRes.ok && orthelRes.metrics && elkRes?.ok && elkRes.metrics) {
    const om = orthelRes.metrics;
    const em = elkRes.metrics;
    const speedupRatio = em.elapsedMs / Math.max(0.01, om.elapsedMs);
    const crossingsDelta = om.edgeCrossings - em.edgeCrossings;
    const bendsDelta = om.totalBends - em.totalBends;
    const edgeLengthRatio =
      em.totalEdgeLength > 1 ? om.totalEdgeLength / em.totalEdgeLength : 1;
    const areaRatio = em.area > 1 ? om.area / em.area : 1;

    // Higher regressionScore sorts cases needing human visual review to the top of the gallery.
    // If the reference elkjs layout itself has hard invariant errors, do NOT inflate Attention
    // with deltas against a broken reference (only score orthel's own invariant errors).
    const elkReferenceInvalid = (elkRes.invariants?.errorCount ?? 0) > 0;
    const regressionScore = elkReferenceInvalid
      ? (orthelRes.invariants?.errorCount ?? 0) * 1000
      : (orthelRes.invariants?.errorCount ?? 0) * 1000 +
        Math.max(0, crossingsDelta) * 25 +
        Math.max(0, om.edgeThroughNodeCount - em.edgeThroughNodeCount) * 40 +
        Math.max(0, areaRatio - 1.35) * 30 +
        Math.max(0, edgeLengthRatio - 1.35) * 25 +
        Math.max(0, bendsDelta) * 1.5;

    deltas = {
      speedupRatio,
      crossingsDelta,
      bendsDelta,
      edgeLengthRatio,
      areaRatio,
      regressionScore,
    };
  } else if (!orthelRes.ok) {
    deltas = {
      speedupRatio: 0,
      crossingsDelta: 999,
      bendsDelta: 999,
      edgeLengthRatio: 999,
      areaRatio: 999,
      regressionScore: 10_000,
    };
  }

  return {
    caseId: input.id,
    title: input.title,
    category: input.category,
    description: input.description,
    orthel: orthelRes,
    elkjs: elkRes,
    contractParity: {
      passed: issues.length === 0,
      issues,
    },
    deltas,
  };
}

export async function runDifferentialSuite(
  cases: ReplayInputCase[],
): Promise<{ reports: DifferentialCaseReport[]; summary: ShadowSummary }> {
  const reports: DifferentialCaseReport[] = [];
  for (const c of cases) {
    reports.push(await runDifferentialCase(c));
  }
  return { reports, summary: summarizeDifferentialReports(reports) };
}

export function summarizeDifferentialReports(
  reports: DifferentialCaseReport[],
): ShadowSummary {
  let orthelOkCount = 0;
  let elkjsOkCount = 0;
  let contractParityPassed = 0;
  let orthelInvariantErrors = 0;
  let orthelInvariantWarnings = 0;
  let elkjsInvariantErrors = 0;
  let elkjsInvariantWarnings = 0;
  let totalOrthelMs = 0;
  let totalElkjsMs = 0;
  let crossingsWinOrTie = 0;
  let bendsWinOrTie = 0;
  let comparedCount = 0;
  let orthelTotalCrossings = 0;
  let elkjsTotalCrossings = 0;
  let orthelTotalBends = 0;
  let elkjsTotalBends = 0;
  let orthelTotalEdgeThroughNode = 0;
  let elkjsTotalEdgeThroughNode = 0;
  const speedups: number[] = [];

  for (const r of reports) {
    if (r.orthel.ok) {
      orthelOkCount++;
      totalOrthelMs += r.orthel.elapsedMs;
      orthelInvariantErrors += r.orthel.invariants?.errorCount ?? 0;
      orthelInvariantWarnings += r.orthel.invariants?.warningCount ?? 0;
    }
    if (r.elkjs?.ok) {
      elkjsOkCount++;
      totalElkjsMs += r.elkjs.elapsedMs;
      elkjsInvariantErrors += r.elkjs.invariants?.errorCount ?? 0;
      elkjsInvariantWarnings += r.elkjs.invariants?.warningCount ?? 0;
    }
    if (r.contractParity.passed) contractParityPassed++;

    if (r.orthel.ok && r.orthel.metrics && r.elkjs?.ok && r.elkjs.metrics && r.deltas) {
      comparedCount++;
      speedups.push(r.deltas.speedupRatio);
      if (r.deltas.crossingsDelta <= 0) crossingsWinOrTie++;
      if (r.deltas.bendsDelta <= 0) bendsWinOrTie++;
      orthelTotalCrossings += r.orthel.metrics.edgeCrossings;
      elkjsTotalCrossings += r.elkjs.metrics.edgeCrossings;
      orthelTotalBends += r.orthel.metrics.totalBends;
      elkjsTotalBends += r.elkjs.metrics.totalBends;
      orthelTotalEdgeThroughNode += r.orthel.metrics.edgeThroughNodeCount;
      elkjsTotalEdgeThroughNode += r.elkjs.metrics.edgeThroughNodeCount;
    }
  }

  speedups.sort((a, b) => a - b);
  const medianSpeedup =
    speedups.length > 0 ? speedups[Math.floor(speedups.length / 2)]! : 1;
  const meanSpeedup =
    speedups.length > 0
      ? speedups.reduce((s, v) => s + v, 0) / speedups.length
      : 1;

  return {
    totalCases: reports.length,
    orthelOkCount,
    elkjsOkCount,
    contractParityPassed,
    orthelInvariantErrors,
    orthelInvariantWarnings,
    elkjsInvariantErrors,
    elkjsInvariantWarnings,
    medianSpeedup,
    meanSpeedup,
    totalOrthelMs,
    totalElkjsMs,
    crossingsWinOrTieRate: comparedCount > 0 ? crossingsWinOrTie / comparedCount : 1,
    bendsWinOrTieRate: comparedCount > 0 ? bendsWinOrTie / comparedCount : 1,
    orthelTotalCrossings,
    elkjsTotalCrossings,
    orthelTotalBends,
    elkjsTotalBends,
    orthelTotalEdgeThroughNode,
    elkjsTotalEdgeThroughNode,
  };
}

/**
 * Load a `.jsonl` shadow traffic recording file where each non-empty line is either:
 *   - `{ "id": "...", "title"?: "...", "description"?: "...", "graph": ElkCompatNode }`
 *   - or directly an `ElkCompatNode` object (`{ "id": "root", "children": [...], "edges": [...] }`)
 */
export function loadShadowTrafficJsonl(filePath: string): ReplayInputCase[] {
  const raw = readFileSync(filePath, "utf8");
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("//"));

  return lines.map((line, idx) => {
    const parsed = JSON.parse(line) as Record<string, unknown>;
    if (parsed.graph && typeof parsed.graph === "object") {
      const id = typeof parsed.id === "string" ? parsed.id : `traffic-${idx}`;
      const title = typeof parsed.title === "string" ? parsed.title : id;
      const description =
        typeof parsed.description === "string"
          ? parsed.description
          : `Recorded shadow traffic #${idx}`;
      return {
        id,
        title,
        category: "shadow-traffic" as const,
        description,
        elkGraph: parsed.graph as ElkCompatNode,
      };
    }
    const g = parsed as unknown as ElkCompatNode;
    const id = g.id || `traffic-${idx}`;
    return {
      id,
      title: `Shadow Traffic: ${id}`,
      category: "shadow-traffic" as const,
      description: `Raw ELK-JSON recording #${idx}`,
      elkGraph: g,
    };
  });
}
