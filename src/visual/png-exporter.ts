import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import {
  renderBlindAbCompositeSvg,
  renderLayoutToSvg,
} from "../reports/svg-renderer.js";
import type { DifferentialCaseReport, QualityMetrics } from "../types.js";

export interface RasterizeOptions {
  /** Target PNG width in pixels (height scales proportionally). Default: 1200. */
  width?: number;
  background?: string;
}

/**
 * Rasterize any SVG string directly to a crisp PNG Buffer using `@resvg/resvg-js`
 * (pure Rust, sub-10ms per diagram, zero headless browser overhead).
 */
export function rasterizeSvgToPng(
  svg: string,
  opts: RasterizeOptions = {},
): { png: Uint8Array; width: number; height: number } {
  const resvg = new Resvg(svg, {
    fitTo: opts.width ? { mode: "width", value: opts.width } : { mode: "original" },
    background: opts.background ?? "#ffffff",
    font: {
      loadSystemFonts: true,
      defaultFontFamily: "Helvetica",
    },
  });
  const rendered = resvg.render();
  const png = rendered.asPng();
  return {
    png: new Uint8Array(png.buffer, png.byteOffset, png.byteLength),
    width: rendered.width,
    height: rendered.height,
  };
}

export interface BlindAbPairArtifact {
  caseId: string;
  title: string;
  category: string;
  attentionScore: number;
  /** Pass 1 image: Layout A = orthel, Layout B = elkjs */
  abForwardPng: string;
  abForwardMapping: { A: "orthel"; B: "elkjs" };
  /** Pass 2 image (position-swapped): Layout A = elkjs, Layout B = orthel */
  abSwappedPng: string;
  abSwappedMapping: { A: "elkjs"; B: "orthel" };
  /** Standalone SoM-annotated diagnostic PNG for orthel */
  orthelDiagnosticPng: string;
  /** Standalone SoM-annotated diagnostic PNG for elkjs (if compared) */
  elkjsDiagnosticPng?: string;
  metrics: {
    orthel?: QualityMetrics;
    elkjs?: QualityMetrics;
    deltas?: DifferentialCaseReport["deltas"];
  };
}

export interface VisualExportManifest {
  generatedAt: string;
  outDir: string;
  selectedCount: number;
  pairs: BlindAbPairArtifact[];
}

/**
 * Select the most informative cases for multimodal VLM review:
 * - Top `topAttentionCount` cases sorted by highest regression/attention score
 * - Plus key representative workflows (AI RAG, CI/CD, ports, groups, cycles, labels)
 */
export function selectCasesForVisualReview(
  reports: DifferentialCaseReport[],
  topAttentionCount = 10,
): DifferentialCaseReport[] {
  const comparable = reports.filter(
    (r) =>
      r.orthel.ok &&
      r.orthel.layout &&
      r.elkjs?.ok &&
      r.elkjs.layout &&
      (r.orthel.metrics?.nodeCount ?? 0) > 1 &&
      (r.orthel.metrics?.nodeCount ?? 0) <= 120,
  );

  const byScore = [...comparable].sort(
    (a, b) => (b.deltas?.regressionScore ?? 0) - (a.deltas?.regressionScore ?? 0),
  );

  const selected = new Map<string, DifferentialCaseReport>();
  for (const r of byScore.slice(0, topAttentionCount)) {
    selected.set(r.caseId, r);
  }

  const representativeIds = [
    "real-ai-rag-pipeline",
    "real-cicd-release-dag",
    "real-microservices-grouped",
    "ports-crossed-swizzle",
    "ports-single-port-fanout-1to8",
    "group-nested-3level-cloud",
    "labels-dense-long-collision",
    "cyclic-nested-feedback-loops",
  ];
  for (const id of representativeIds) {
    const found = comparable.find((r) => r.caseId === id);
    if (found) selected.set(found.caseId, found);
  }

  return Array.from(selected.values());
}

/**
 * Export diagnostic SoM PNGs + Position-Swapped Blind A/B PNG pairs + manifest.json
 * + AGENT_VISUAL_REVIEW.md ready for either automated VLM API judging or direct
 * inspection by a multimodal coding agent (like Antigravity).
 */
export function exportVisualReviewPack(
  reports: DifferentialCaseReport[],
  outDir: string,
  topAttentionCount = 10,
): VisualExportManifest {
  const chosen = selectCasesForVisualReview(reports, topAttentionCount);
  const casesDir = resolve(outDir, "cases");
  const abDir = resolve(outDir, "ab");
  mkdirSync(casesDir, { recursive: true });
  mkdirSync(abDir, { recursive: true });

  const pairs: BlindAbPairArtifact[] = [];

  for (const r of chosen) {
    const oLayout = r.orthel.layout!;
    const eLayout = r.elkjs!.layout!;

    // 1. Diagnostic SoM PNGs (for defect pinning)
    const oSvg = renderLayoutToSvg(oLayout, r.orthel.invariants, {
      theme: "engine",
      somAnnotations: true,
      fixedWidth: 1200,
      fixedHeight: 720,
    });
    const oPngPath = resolve(casesDir, `${r.caseId}-orthel.png`);
    writeFileSync(oPngPath, rasterizeSvgToPng(oSvg, { width: 1200 }).png);

    const eSvg = renderLayoutToSvg(eLayout, r.elkjs!.invariants, {
      theme: "engine",
      somAnnotations: true,
      fixedWidth: 1200,
      fixedHeight: 720,
    });
    const ePngPath = resolve(casesDir, `${r.caseId}-elkjs.png`);
    writeFileSync(ePngPath, rasterizeSvgToPng(eSvg, { width: 1200 }).png);

    // 2. Position-Swapped Blind A/B composite PNGs (neutral identical palette, zero brand hints!)
    const abForwardSvg = renderBlindAbCompositeSvg(
      r.title,
      oLayout,
      eLayout,
      "Layout A",
      "Layout B",
    );
    const abForwardPng = resolve(abDir, `${r.caseId}-ab-pass1.png`);
    writeFileSync(abForwardPng, rasterizeSvgToPng(abForwardSvg, { width: 1600 }).png);

    const abSwappedSvg = renderBlindAbCompositeSvg(
      r.title,
      eLayout,
      oLayout,
      "Layout A",
      "Layout B",
    );
    const abSwappedPng = resolve(abDir, `${r.caseId}-ab-pass2.png`);
    writeFileSync(abSwappedPng, rasterizeSvgToPng(abSwappedSvg, { width: 1600 }).png);

    pairs.push({
      caseId: r.caseId,
      title: r.title,
      category: r.category,
      attentionScore: r.deltas?.regressionScore ?? 0,
      abForwardPng,
      abForwardMapping: { A: "orthel", B: "elkjs" },
      abSwappedPng,
      abSwappedMapping: { A: "elkjs", B: "orthel" },
      orthelDiagnosticPng: oPngPath,
      elkjsDiagnosticPng: ePngPath,
      metrics: {
        orthel: r.orthel.metrics,
        elkjs: r.elkjs!.metrics,
        deltas: r.deltas,
      },
    });
  }

  const manifest: VisualExportManifest = {
    generatedAt: new Date().toISOString(),
    outDir,
    selectedCount: pairs.length,
    pairs,
  };

  const manifestPath = resolve(outDir, "manifest.json");
  mkdirSync(dirname(manifestPath), { recursive: true });
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf8");

  // Also emit a crisp Agent-ready visual review guide
  const mdLines: string[] = [
    "# Agent Multimodal Visual Review Pack",
    "",
    `Generated: \`${manifest.generatedAt}\` · Selected Cases: **${pairs.length}**`,
    "",
    "Each case includes:",
    "- **SoM Diagnostic PNG** (`cases/<id>-orthel.png`): grid + edge ID tags for pinpointing exact ugly routes",
    "- **Position-Swapped Blind A/B PNGs** (`ab/<id>-ab-pass1.png` & `ab-pass2.png`): neutral identical colors, zero engine names",
    "",
    "| Case | Category | Attention | Orthel Crossings / Bends | elkjs Crossings / Bends | Diagnostic PNG | Blind A/B Pass 1 |",
    "|---|---|---:|---|---|---|---|",
  ];
  for (const p of pairs) {
    const om = p.metrics.orthel;
    const em = p.metrics.elkjs;
    mdLines.push(
      `| \`${p.caseId}\` | ${p.category} | ${p.attentionScore.toFixed(1)} | ${om?.edgeCrossings ?? 0} / ${om?.totalBends ?? 0} | ${em?.edgeCrossings ?? 0} / ${em?.totalBends ?? 0} | \`${p.orthelDiagnosticPng}\` | \`${p.abForwardPng}\` |`,
    );
  }
  writeFileSync(resolve(outDir, "AGENT_VISUAL_REVIEW.md"), mdLines.join("\n"), "utf8");

  return manifest;
}
