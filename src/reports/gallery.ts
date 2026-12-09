import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { ShadowSummary } from "../shadow/shadow-replay.js";
import type { DifferentialCaseReport } from "../types.js";
import { renderLayoutToSvg } from "./svg-renderer.js";

const galleryCss = readFileSync(
  new URL("./gallery.css", import.meta.url),
  "utf8",
);
const galleryJs = readFileSync(
  new URL("./gallery-client.js", import.meta.url),
  "utf8",
);
const brandMark =
  '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 48 48"><path d="M6 40V16h21V6M13 41V23h21V6M20 42V30h21V6" fill="none" stroke="currentColor" stroke-width="3.6"/></svg>';

function escHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function fmtMs(ms: number | undefined): string {
  if (ms === undefined) return "—";
  return ms < 1 ? `${(ms * 1000).toFixed(0)}µs` : `${ms.toFixed(2)}ms`;
}

function fmtNum(n: number | undefined, digits = 0): string {
  if (n === undefined || !Number.isFinite(n)) return "—";
  return n.toFixed(digits);
}

export interface GalleryMeta {
  title: string;
  generatedAt: string;
  dragLabHref?: string;
  wasmRawBytes?: number;
  wasmGzipBytes?: number;
}

export function generateMarkdownSummary(
  reports: DifferentialCaseReport[],
  summary: ShadowSummary,
  meta: GalleryMeta,
): string {
  const lines: string[] = [];
  lines.push(`# ${meta.title}`);
  lines.push("");
  lines.push(`Generated: \`${meta.generatedAt}\``);
  if (meta.wasmRawBytes !== undefined && meta.wasmGzipBytes !== undefined) {
    lines.push(
      `WASM Footprint: **${(meta.wasmRawBytes / 1024).toFixed(1)} KB** raw / **${(meta.wasmGzipBytes / 1024).toFixed(1)} KB** gzip`,
    );
  }
  lines.push("");
  lines.push("## Executive Summary");
  lines.push("");
  lines.push("| Metric | Result |");
  lines.push("|---|---|");
  lines.push(`| Total Cases | ${summary.totalCases} |`);
  lines.push(
    `| Contract Parity Passed | **${summary.contractParityPassed} / ${summary.totalCases}** (${((summary.contractParityPassed / Math.max(1, summary.totalCases)) * 100).toFixed(1)}%) |`,
  );
  lines.push(
    `| Orthel Hard Invariant Errors | **${summary.orthelInvariantErrors}** (warnings: ${summary.orthelInvariantWarnings}) |`,
  );
  lines.push(
    `| Black-Box elkjs Hard Invariant Errors | ${summary.elkjsInvariantErrors} (warnings: ${summary.elkjsInvariantWarnings}) |`,
  );
  lines.push(
    `| Median Speedup (elkjs / orthel) | **${summary.medianSpeedup.toFixed(1)}x** (mean ${summary.meanSpeedup.toFixed(1)}x) |`,
  );
  lines.push(
    `| Total Latency (Orthel vs elkjs) | ${summary.totalOrthelMs.toFixed(1)}ms vs ${summary.totalElkjsMs.toFixed(1)}ms |`,
  );
  lines.push(
    `| Edge Crossings (Orthel vs elkjs) | ${summary.orthelTotalCrossings} vs ${summary.elkjsTotalCrossings} (win/tie ${(summary.crossingsWinOrTieRate * 100).toFixed(1)}%) |`,
  );
  lines.push(
    `| Total Bends (Orthel vs elkjs) | ${summary.orthelTotalBends} vs ${summary.elkjsTotalBends} (win/tie ${(summary.bendsWinOrTieRate * 100).toFixed(1)}%) |`,
  );
  lines.push(
    `| Edge-Through-Node Warnings | Orthel: ${summary.orthelTotalEdgeThroughNode} vs elkjs: ${summary.elkjsTotalEdgeThroughNode} |`,
  );
  lines.push("");

  // Sort by highest regressionScore first so top actionable items appear immediately in Markdown triage
  const sorted = [...reports].sort(
    (a, b) =>
      (b.deltas?.regressionScore ?? 0) - (a.deltas?.regressionScore ?? 0),
  );

  lines.push("## Per-Case Differential Table (Sorted by Attention Score)");
  lines.push("");
  lines.push(
    "| Case | Category | Nodes/Edges | Contract | Orthel ms | elkjs ms | Speedup | Crossings (O/E) | Bends (O/E) | Area Ratio | Score |",
  );
  lines.push("|---|---|---:|---|---:|---:|---:|---|---|---:|---:|");

  for (const r of sorted) {
    const om = r.orthel.metrics;
    const em = r.elkjs?.metrics;
    const d = r.deltas;
    const elkErrs = r.elkjs?.invariants?.errorCount ?? 0;
    const elkTag =
      r.elkjs && !r.elkjs.ok
        ? " [elkjs FAIL]"
        : elkErrs > 0
          ? ` [elkjs ${elkErrs}E]`
          : "";
    const contract = `${r.contractParity.passed ? "PASS" : "FAIL"}${elkTag}`;
    lines.push(
      `| \`${r.caseId}\` | ${r.category} | ${om?.nodeCount ?? 0}/${om?.edgeCount ?? 0} | ${contract} | ${fmtMs(r.orthel.elapsedMs)} | ${fmtMs(r.elkjs?.elapsedMs)} | ${d ? `${d.speedupRatio.toFixed(1)}x` : "—"} | ${om?.edgeCrossings ?? "—"} / ${em?.edgeCrossings ?? "—"} | ${om?.totalBends ?? "—"} / ${em?.totalBends ?? "—"} | ${d ? `${d.areaRatio.toFixed(2)}x` : "—"} | ${d ? d.regressionScore.toFixed(1) : "—"} |`,
    );
  }
  lines.push("");
  return lines.join("\n");
}

function computeShowcaseScore(r: DifferentialCaseReport): number {
  const om = r.orthel.metrics;
  const em = r.elkjs?.metrics;
  const d = r.deltas;
  if (!r.contractParity.passed || (r.orthel.invariants?.errorCount ?? 0) > 0) {
    return -10000;
  }
  const nodes = om?.nodeCount ?? 0;
  const edges = om?.edgeCount ?? 0;
  // Highlight clean, legible 4-35 node workflows/ports/trees first; keep dense bipartite/stress meshes lower
  let is_bipartite = r.caseId.includes("bipartite");
  let score =
    edges >= 4 && nodes >= 4 && nodes <= 35 && !is_bipartite
      ? 240
      : edges >= 2 && nodes <= 60
        ? 90
        : -120;
  if (r.category === "real-workflows") score += 200;
  else if (r.category === "fixed-ports" || r.category === "linear-trees")
    score += 110;
  else if (r.category === "edge-labels" || r.category === "dags-diamonds")
    score += 60;
  else if (r.category === "stress-scale") score -= 140;
  if (is_bipartite) score -= 180;

  if (d) {
    const crossWin = Math.max(
      -15,
      Math.min(15, (em?.edgeCrossings ?? 0) - (om?.edgeCrossings ?? 0)),
    );
    const bendWin = Math.max(
      -15,
      Math.min(15, (em?.totalBends ?? 0) - (om?.totalBends ?? 0)),
    );
    score += crossWin * 10 + bendWin * 4;
    score += Math.min(d.speedupRatio, 50) * 1.2;
    score -= d.regressionScore * 3.0;
  } else {
    score -= 150;
  }
  return score;
}

export function generateHtmlGallery(
  reports: DifferentialCaseReport[],
  summary: ShadowSummary,
  meta: GalleryMeta,
): string {
  const sorted = [...reports].sort(
    (a, b) =>
      Number(b.caseId === "dag-hourglass-layers") -
        Number(a.caseId === "dag-hourglass-layers") ||
      computeShowcaseScore(b) - computeShowcaseScore(a),
  );
  const categories = [...new Set(reports.map((r) => r.category))].sort();
  const templates = sorted
    .map((r, i) => {
      const pane = (
        run: typeof r.orthel | undefined,
        engine: string,
        letter: string,
      ) => {
        const m = run?.metrics,
          errs = run?.invariants?.errorCount ?? 0,
          warnings = run?.invariants?.warningCount ?? 0;
        const status = !run
          ? "No reference"
          : !run.ok
            ? "Run failed"
            : errs
              ? errs + " errors"
              : warnings
                ? warnings + " warnings"
                : "";
        const svg =
          run?.ok && run.layout
            ? renderLayoutToSvg(run.layout, run.invariants, {
                markerPrefix: "case" + i + letter,
                includeBridgePaths: engine === "orthel",
              })
            : "";
        return `<figure class="pane"><figcaption class="pane-head"><span class="letter">Fig. ${letter}</span><strong>${engine}</strong><span class="flag ${errs || !run?.ok ? "bad" : "warn"}">${status}</span>${svg ? '<button class="expand" aria-label="Enlarge ' + engine + ' drawing" title="Enlarge drawing">⤢</button>' : ""}</figcaption>
      <div class="drawing">${svg || escHtml(run?.error ?? "No drawing available")}</div>
      <div class="pane-foot"><span><b>${fmtNum(m?.edgeCrossings)}</b> crossings</span><span><b>${fmtNum(m?.totalBends)}</b> bends</span><span>${fmtMs(run?.elapsedMs)}</span></div></figure>`;
      };
      const invalid =
        !!r.elkjs && (!r.elkjs.ok || (r.elkjs.invariants?.errorCount ?? 0) > 0);
      const violations =
        !r.contractParity.passed ||
        !r.orthel.ok ||
        !!r.orthel.invariants?.violations.length;
      const issues = [
        ...r.contractParity.issues,
        ...[r.orthel, r.elkjs].flatMap((run, j) =>
          (run?.invariants?.violations ?? []).map(
            (v) =>
              (j ? "elkjs" : "orthel") +
              " · " +
              v.severity +
              " · " +
              v.code +
              ": " +
              v.message,
          ),
        ),
      ];
      return `<template data-id="${escHtml(r.caseId)}" data-title="${escHtml(r.title)}" data-category="${escHtml(r.category)}" data-violation="${+violations}" data-elk-error="${+invalid}" data-crossings="${+(!invalid && (r.deltas?.crossingsDelta ?? 0) > 0)}" data-score="${r.deltas?.regressionScore ?? 0}" data-speedup="${r.deltas?.speedupRatio ?? 0}">

      <div class="compare">${pane(r.orthel, "orthel", "A")}${pane(r.elkjs, "elkjs", "B")}</div>
      <div class="case-foot"><span class="category">Both figures at the same scale</span><span class="status ${r.contractParity.passed ? "" : "bad"}">${r.contractParity.passed ? "✓ Contract passed" : "× Contract failed"}</span><button id="bridges-toggle" class="btn" aria-pressed="false">Orthel bridges</button></div>
      <details class="details"><summary>Case details${issues.length ? " · " + issues.length + " issues" : ""}</summary><div class="info"><p><code>${escHtml(r.caseId)}</code></p><p>${escHtml(r.description)}</p><p>Drawing area (orthel / elkjs): ${fmtNum(r.orthel.metrics?.area)} / ${fmtNum(r.elkjs?.metrics?.area)} px²</p>
      <p>Speed ratio (elkjs / orthel): ${fmtNum(r.deltas?.speedupRatio, 1)}× · Attention score: ${fmtNum(r.deltas?.regressionScore, 1)}</p>${issues.length ? '<ul class="issue-list">' + issues.map((v) => "<li>" + escHtml(v) + "</li>").join("") + "</ul>" : ""}</div></details></template>`;
    })
    .join("\n");
  const row = (label: string, a: number, b: number) =>
    `<tr><th scope="row">${label}</th><td>${a}</td><td>${b}</td></tr>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${reports.some((r) => r.category === "shadow-traffic") ? "Replay Atlas" : "Layout Atlas"} · orthel Bench</title><style>${galleryCss}</style></head><body>
    <header><div class="mast wrap"><div class="brand">${brandMark}<b>orthel</b><i>/</i> <span>Bench</span></div><nav>${meta.dragLabHref ? '<a href="' + escHtml(meta.dragLabHref) + '">Drag lab ↗</a>' : ""}<a href="https://github.com/sigma-2026/orthel-bench">GitHub ↗</a></nav></div></header>
    <main class="wrap">
    <div class="heading"><h1>${reports.some((r) => r.category === "shadow-traffic") ? "Replay" : "Layout"} <em>Atlas</em></h1><div class="collection"><span>${reports.length} cases</span><button id="run">Run summary ↗</button></div></div>
    <div class="plate-head"><div class="plate-number" id="plate-number" aria-hidden="true">01</div><div class="plate-name"><p class="eyebrow" id="plate-category"></p><h2 id="plate-title">Choose a case</h2></div><div class="picker"><label class="contents">Contents ▾<select id="case-select" aria-label="Choose a case"></select></label><button class="btn" id="filter-toggle" aria-controls="filters" aria-expanded="false">Filter</button><div class="pager"><button class="btn" id="prev" aria-label="Previous case">←</button><span class="counter" id="index" aria-live="polite"></span><button class="btn" id="next" aria-label="Next case">→</button></div></div></div>
    <div class="filter-grid" id="filters" hidden><label>Search<input type="search" placeholder="Title or case ID" id="search"></label><label>Show<select id="filter"><option value="all">All cases</option><option value="violation">Orthel warnings / errors</option><option value="elkError">Invalid reference</option><option value="crossings">More crossings in orthel</option>${categories.map((c) => '<option value="cat:' + escHtml(c) + '">' + escHtml(c) + "</option>").join("")}</select></label><label>Sort<select id="sort"><option value="collection">Collection</option><option value="score">Highest attention</option><option value="speedup">Highest speed ratio</option><option value="id">Case ID</option></select></label></div>
    <article id="case"></article><p id="empty" hidden>No matching cases. <button class="btn" id="clear">Clear filters</button></p><noscript>Enable JavaScript to browse drawings, or open the Markdown summary.</noscript>${templates}</main>
    <dialog id="run-dialog" aria-labelledby="run-title"><div class="dialog-head"><h2 id="run-title">Run summary</h2><button class="btn close" aria-label="Close summary">×</button></div><p>${escHtml(meta.title)}</p><p class="subtle">${escHtml(meta.generatedAt)}</p><table><thead><tr><th>Metric</th><th>orthel</th><th>elkjs</th></tr></thead><tbody>
    ${row("Crossings", summary.orthelTotalCrossings, summary.elkjsTotalCrossings)}${row("Bends", summary.orthelTotalBends, summary.elkjsTotalBends)}${row("Hard errors", summary.orthelInvariantErrors, summary.elkjsInvariantErrors)}${row("Warnings", summary.orthelInvariantWarnings, summary.elkjsInvariantWarnings)}${row("Edge through node", summary.orthelTotalEdgeThroughNode, summary.elkjsTotalEdgeThroughNode)}${row("Total time (ms)", +summary.totalOrthelMs.toFixed(2), +summary.totalElkjsMs.toFixed(2))}</tbody></table>
    <p>Contracts passed: ${summary.contractParityPassed} / ${summary.totalCases} · Median speed ratio: ${summary.medianSpeedup.toFixed(1)}×</p><p class="subtle">Orthel wins or ties: ${(100 * summary.crossingsWinOrTieRate).toFixed(1)}% on crossings, ${(100 * summary.bendsWinOrTieRate).toFixed(1)}% on bends.</p>
    ${meta.wasmRawBytes !== undefined && meta.wasmGzipBytes !== undefined ? '<p class="subtle">WASM: ' + (meta.wasmRawBytes / 1024).toFixed(1) + " KiB raw / " + (meta.wasmGzipBytes / 1024).toFixed(1) + " KiB gzip</p>" : ""}</dialog>
    <dialog id="drawing-dialog" aria-labelledby="drawing-title"><div class="dialog-head"><h2 id="drawing-title"></h2><button class="btn close" aria-label="Close drawing">×</button></div><div id="large-graph" tabindex="0" aria-label="Scrollable drawing"></div><div class="zoom-tools"><button class="btn" id="drawing-out" aria-label="Zoom drawing out">−</button><button class="btn" id="drawing-fit">Fit</button><button class="btn" id="drawing-in" aria-label="Zoom drawing in">+</button></div></dialog>
    <script>${galleryJs}</script></body></html>`;
}

export function writeGalleryArtifacts(
  outDir: string,
  prefix: string,
  reports: DifferentialCaseReport[],
  summary: ShadowSummary,
  meta: GalleryMeta,
): { jsonPath: string; mdPath: string; htmlPath: string } {
  const jsonPath = `${outDir}/${prefix}report.json`;
  const mdPath = `${outDir}/${prefix}summary.md`;
  const htmlPath = `${outDir}/${prefix}gallery.html`;
  mkdirSync(dirname(jsonPath), { recursive: true });

  // Strip massive polyline points? No, keep full metrics & invariants in JSON for CI diffing
  writeFileSync(
    jsonPath,
    JSON.stringify({ meta, summary, reports }, null, 2),
    "utf8",
  );
  writeFileSync(
    mdPath,
    generateMarkdownSummary(reports, summary, meta),
    "utf8",
  );
  writeFileSync(htmlPath, generateHtmlGallery(reports, summary, meta), "utf8");
  return { jsonPath, mdPath, htmlPath };
}
