import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { renderBeforeAfterSvg } from "../reports/svg-renderer.js";
import type {
  DifferentialCaseReport,
  NormalizedLayout,
  QualityMetrics,
} from "../types.js";
import { rasterizeSvgToPng } from "./png-exporter.js";

export interface BaselineEntry {
  caseId: string;
  title: string;
  category: string;
  layout: NormalizedLayout;
  metrics: QualityMetrics;
}

export interface BaselineSnapshot {
  name: string;
  createdAt: string;
  wasmRawBytes?: number;
  wasmGzipBytes?: number;
  entries: Record<string, BaselineEntry>;
}

export interface CaseBaselineDiff {
  caseId: string;
  title: string;
  category: string;
  geometryChanged: boolean;
  crossingsDelta: number;
  bendsDelta: number;
  areaRatio: number;
  edgeLengthRatio: number;
  latencyRatio: number;
  status: "improved" | "regressed" | "changed" | "unchanged";
  beforeAfterPngPath?: string;
}

export interface BaselineDiffSummary {
  baselineName: string;
  baselineCreatedAt: string;
  comparedAt: string;
  totalCompared: number;
  improvedCount: number;
  regressedCount: number;
  changedCount: number;
  unchangedCount: number;
  netCrossingsDelta: number;
  netBendsDelta: number;
  diffs: CaseBaselineDiff[];
}

export function saveBaselineSnapshot(
  filePath: string,
  name: string,
  reports: DifferentialCaseReport[],
  meta: { wasmRawBytes?: number; wasmGzipBytes?: number } = {},
): BaselineSnapshot {
  const entries: Record<string, BaselineEntry> = {};
  for (const r of reports) {
    if (!r.orthel.ok || !r.orthel.layout || !r.orthel.metrics) continue;
    entries[r.caseId] = {
      caseId: r.caseId,
      title: r.title,
      category: r.category,
      layout: r.orthel.layout,
      metrics: r.orthel.metrics,
    };
  }

  const snapshot: BaselineSnapshot = {
    name,
    createdAt: new Date().toISOString(),
    wasmRawBytes: meta.wasmRawBytes,
    wasmGzipBytes: meta.wasmGzipBytes,
    entries,
  };

  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, JSON.stringify(snapshot, null, 2), "utf8");
  return snapshot;
}

function layoutsGeometricallyEqual(a: NormalizedLayout, b: NormalizedLayout): boolean {
  if (
    Math.abs(a.width - b.width) > 0.5 ||
    Math.abs(a.height - b.height) > 0.5 ||
    a.nodes.length !== b.nodes.length ||
    a.edges.length !== b.edges.length
  ) {
    return false;
  }
  for (let i = 0; i < a.nodes.length; i++) {
    const na = a.nodes[i]!;
    const nb = b.nodes[i]!;
    if (na.id !== nb.id || Math.abs(na.x - nb.x) > 0.5 || Math.abs(na.y - nb.y) > 0.5) {
      return false;
    }
  }
  for (let i = 0; i < a.edges.length; i++) {
    const ea = a.edges[i]!;
    const eb = b.edges[i]!;
    if (ea.points.length !== eb.points.length) return false;
    for (let p = 0; p < ea.points.length; p++) {
      if (
        Math.abs(ea.points[p]!.x - eb.points[p]!.x) > 0.5 ||
        Math.abs(ea.points[p]!.y - eb.points[p]!.y) > 0.5
      ) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Compare current `orthel` layout reports against a saved baseline snapshot,
 * rasterizing crisp Before/After composite PNGs for changed cases and writing
 * JSON + Markdown + interactive HTML Before/After visual regression artifacts.
 */
export function compareAgainstBaseline(
  baselinePath: string,
  currentReports: DifferentialCaseReport[],
  outDir: string,
  renderAll = false,
): BaselineDiffSummary {
  if (!existsSync(baselinePath)) {
    throw new Error(
      `Baseline file not found at ${baselinePath}. Run \`pnpm visual:baseline\` first.`,
    );
  }
  const baseline = JSON.parse(readFileSync(baselinePath, "utf8")) as BaselineSnapshot;
  const pngDir = resolve(outDir, "png");
  mkdirSync(pngDir, { recursive: true });

  const diffs: CaseBaselineDiff[] = [];
  let improvedCount = 0;
  let regressedCount = 0;
  let changedCount = 0;
  let unchangedCount = 0;
  let netCrossingsDelta = 0;
  let netBendsDelta = 0;

  for (const r of currentReports) {
    const base = baseline.entries[r.caseId];
    if (!base || !r.orthel.ok || !r.orthel.layout || !r.orthel.metrics) continue;

    const bm = base.metrics;
    const cm = r.orthel.metrics;
    const geometryChanged = !layoutsGeometricallyEqual(base.layout, r.orthel.layout);
    const crossingsDelta = cm.edgeCrossings - bm.edgeCrossings;
    const bendsDelta = cm.totalBends - bm.totalBends;
    const areaRatio = bm.area > 1 ? cm.area / bm.area : 1;
    const edgeLengthRatio = bm.totalEdgeLength > 1 ? cm.totalEdgeLength / bm.totalEdgeLength : 1;
    const latencyRatio = bm.elapsedMs > 0.01 ? cm.elapsedMs / bm.elapsedMs : 1;

    netCrossingsDelta += crossingsDelta;
    netBendsDelta += bendsDelta;

    let status: CaseBaselineDiff["status"] = "unchanged";
    if (!geometryChanged) {
      unchangedCount++;
    } else if (
      crossingsDelta < 0 ||
      (crossingsDelta === 0 && (bendsDelta < 0 || areaRatio < 0.95))
    ) {
      status = "improved";
      improvedCount++;
    } else if (crossingsDelta > 0 || bendsDelta > 3 || areaRatio > 1.15) {
      status = "regressed";
      regressedCount++;
    } else {
      status = "changed";
      changedCount++;
    }

    let beforeAfterPngPath: string | undefined;
    if ((geometryChanged || renderAll) && cm.nodeCount <= 120) {
      const svg = renderBeforeAfterSvg(
        r.title,
        base.layout,
        r.orthel.layout,
        bm,
        cm,
        `BEFORE (${baseline.name})`,
        "AFTER (Current)",
      );
      beforeAfterPngPath = resolve(pngDir, `${r.caseId}-before-after.png`);
      writeFileSync(beforeAfterPngPath, rasterizeSvgToPng(svg, { width: 1600 }).png);
    }

    diffs.push({
      caseId: r.caseId,
      title: r.title,
      category: r.category,
      geometryChanged,
      crossingsDelta,
      bendsDelta,
      areaRatio,
      edgeLengthRatio,
      latencyRatio,
      status,
      ...(beforeAfterPngPath ? { beforeAfterPngPath } : {}),
    });
  }

  const summary: BaselineDiffSummary = {
    baselineName: baseline.name,
    baselineCreatedAt: baseline.createdAt,
    comparedAt: new Date().toISOString(),
    totalCompared: diffs.length,
    improvedCount,
    regressedCount,
    changedCount,
    unchangedCount,
    netCrossingsDelta,
    netBendsDelta,
    diffs,
  };

  writeFileSync(resolve(outDir, "before-after.json"), JSON.stringify(summary, null, 2), "utf8");

  const mdLines = [
    `# Before / After Visual Regression Report`,
    "",
    `Baseline: \`${baseline.name}\` (${baseline.createdAt}) → Current (${summary.comparedAt})`,
    "",
    `| Improved | Regressed | Neutral Changed | Unchanged | Net Crossings Δ | Net Bends Δ |`,
    `|---:|---:|---:|---:|---:|---:|`,
    `| **${improvedCount}** | **${regressedCount}** | ${changedCount} | ${unchangedCount} | ${netCrossingsDelta >= 0 ? "+" : ""}${netCrossingsDelta} | ${netBendsDelta >= 0 ? "+" : ""}${netBendsDelta} |`,
    "",
    "| Case | Status | Crossings Δ | Bends Δ | Area Ratio | EdgeLen Ratio | PNG |",
    "|---|---|---:|---:|---:|---:|---|",
  ];
  for (const d of diffs.filter((x) => x.geometryChanged || renderAll)) {
    mdLines.push(
      `| \`${d.caseId}\` | ${d.status.toUpperCase()} | ${d.crossingsDelta >= 0 ? "+" : ""}${d.crossingsDelta} | ${d.bendsDelta >= 0 ? "+" : ""}${d.bendsDelta} | ${d.areaRatio.toFixed(2)}x | ${d.edgeLengthRatio.toFixed(2)}x | ${d.beforeAfterPngPath ? `\`${d.beforeAfterPngPath}\`` : "—"} |`,
    );
  }
  writeFileSync(resolve(outDir, "before-after.md"), mdLines.join("\n"), "utf8");

  return summary;
}
