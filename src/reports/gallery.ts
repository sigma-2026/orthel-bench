import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { ShadowSummary } from "../shadow/shadow-replay.js";
import type { DifferentialCaseReport } from "../types.js";
import { renderLayoutToSvg } from "./svg-renderer.js";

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
    (a, b) => (b.deltas?.regressionScore ?? 0) - (a.deltas?.regressionScore ?? 0),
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
    const elkTag = r.elkjs && !r.elkjs.ok ? " [elkjs FAIL]" : elkErrs > 0 ? ` [elkjs ${elkErrs}E]` : "";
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
  else if (r.category === "fixed-ports" || r.category === "linear-trees") score += 110;
  else if (r.category === "edge-labels" || r.category === "dags-diamonds") score += 60;
  else if (r.category === "stress-scale") score -= 140;
  if (is_bipartite) score -= 180;

  if (d) {
    const crossWin = Math.max(-15, Math.min(15, (em?.edgeCrossings ?? 0) - (om?.edgeCrossings ?? 0)));
    const bendWin = Math.max(-15, Math.min(15, (em?.totalBends ?? 0) - (om?.totalBends ?? 0)));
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
    (a, b) => computeShowcaseScore(b) - computeShowcaseScore(a),
  );
  const categories = Array.from(new Set(reports.map((r) => r.category))).sort();

  const cardsHtml = sorted
    .map((r) => {
      const om = r.orthel.metrics;
      const em = r.elkjs?.metrics;
      const d = r.deltas;
      const hasViolation =
        !r.contractParity.passed ||
        (r.orthel.invariants?.errorCount ?? 0) > 0 ||
        (r.orthel.invariants?.warningCount ?? 0) > 0;
      const elkErrCount = r.elkjs?.invariants?.errorCount ?? 0;
      const elkWarnCount = r.elkjs?.invariants?.warningCount ?? 0;
      const elkRefInvalid = Boolean(r.elkjs && (!r.elkjs.ok || elkErrCount > 0));
      const crossingsWorse = !elkRefInvalid && (d?.crossingsDelta ?? 0) > 0;
      const showcase = computeShowcaseScore(r);

      const elkSvg =
        r.elkjs?.ok && r.elkjs.layout
          ? renderLayoutToSvg(r.elkjs.layout, r.elkjs.invariants)
          : `<div class="err-box">${escHtml(r.elkjs?.error ?? "Not compared")}</div>`;

      const orthelSvg =
        r.orthel.ok && r.orthel.layout
          ? renderLayoutToSvg(r.orthel.layout, r.orthel.invariants, { includeBridgePaths: true })
          : `<div class="err-box">${escHtml(r.orthel.error ?? "Failed")}</div>`;

      const violationsList = (r.orthel.invariants?.violations ?? [])
        .slice(0, 5)
        .map(
          (v) =>
            `<span class="pill pill-${v.severity}">${escHtml(v.code)}: ${escHtml(v.message)}</span>`,
        )
        .join(" ");

      const elkViolationsList = (r.elkjs?.invariants?.violations ?? [])
        .slice(0, 4)
        .map(
          (v) =>
            `<span class="pill pill-${v.severity}">${escHtml(v.code)}: ${escHtml(v.message)}</span>`,
        )
        .join(" ");
      const elkMoreCount = Math.max(0, (r.elkjs?.invariants?.violations.length ?? 0) - 4);

      const elkBadge = elkRefInvalid
        ? `<span class="badge fail">elkjs Ref: INVALID (${r.elkjs?.ok ? `${elkErrCount} err` : "failed"})</span>`
        : elkWarnCount > 0
          ? `<span class="badge warn">elkjs Ref: ${elkWarnCount} warn</span>`
          : "";

      const elkPaneStatus = elkRefInvalid
        ? `<span class="pane-flag pane-flag-err">INVALID · ${elkErrCount} error${elkErrCount === 1 ? "" : "s"}${elkWarnCount > 0 ? `, ${elkWarnCount} warn` : ""}</span>`
        : elkWarnCount > 0
          ? `<span class="pane-flag pane-flag-warn">${elkWarnCount} warning${elkWarnCount === 1 ? "" : "s"}</span>`
          : "";

      return `
      <article class="card"
        data-category="${escHtml(r.category)}"
        data-violation="${hasViolation ? "1" : "0"}"
        data-elk-error="${elkRefInvalid ? "1" : "0"}"
        data-crossings-worse="${crossingsWorse ? "1" : "0"}"
        data-showcase="${showcase.toFixed(2)}"
        data-score="${(d?.regressionScore ?? 0).toFixed(2)}"
        data-speedup="${(d?.speedupRatio ?? 0).toFixed(2)}"
        data-id="${escHtml(r.caseId)}">
        <header class="card-head">
          <div>
            <span class="cat-badge">${escHtml(r.category)}</span>
            <h3>${escHtml(r.title)} <code class="slug">${escHtml(r.caseId)}</code></h3>
            <p class="desc">${escHtml(r.description)}</p>
          </div>
          <div class="badges">
            <span class="badge ${r.contractParity.passed ? "ok" : "fail"}">Contract: ${r.contractParity.passed ? "PASS" : "FAIL"}</span>
            ${elkBadge}
            ${d ? `<span class="badge speed">${d.speedupRatio.toFixed(1)}x faster</span>` : ""}
            ${d ? `<span class="badge ${!elkRefInvalid && d.regressionScore > 30 ? "warn" : "neutral"}">Attention: ${d.regressionScore.toFixed(1)}${elkRefInvalid ? " (Ref Invalid)" : ""}</span>` : ""}
          </div>
        </header>

        ${violationsList ? `<div class="violations">${violationsList}</div>` : ""}

        <div class="compare-grid">
          <section class="pane${elkRefInvalid ? " pane-invalid" : ""}">
            <div class="pane-title">
              <strong>elkjs (Black-Box Reference) ${elkPaneStatus}</strong>
              <span>${fmtMs(r.elkjs?.elapsedMs)} · Crossings: <b>${fmtNum(em?.edgeCrossings)}</b> · Bends: <b>${fmtNum(em?.totalBends)}</b> · Area: <b>${em ? Math.round(em.area / 1000) + "k" : "—"}</b></span>
            </div>
            ${elkViolationsList ? `<div class="pane-violations">${elkViolationsList}${elkMoreCount > 0 ? `<span class="pill pill-more">+${elkMoreCount} more</span>` : ""}</div>` : ""}
            <div class="svg-box">${elkSvg}</div>
          </section>
          <section class="pane">
            <div class="pane-title">
              <strong>orthel (Clean-Room WASM)</strong>
              <span>${fmtMs(r.orthel.elapsedMs)} · Crossings: <b>${fmtNum(om?.edgeCrossings)}</b> · Bends: <b>${fmtNum(om?.totalBends)}</b> · Area: <b>${om ? Math.round(om.area / 1000) + "k" : "—"}</b></span>
            </div>
            <div class="svg-box">${orthelSvg}</div>
          </section>
        </div>
      </article>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escHtml(meta.title)}</title>
  <style>
    :root { --bg:#0b1020; --surface:#111827; --card:#161f33; --border:#24314c; --text:#e5e7eb; --muted:#94a3b8; --blue:#3b82f6; --green:#10b981; --red:#ef4444; --amber:#f59e0b; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--text); }
    .wrap { max-width: 1560px; margin: 0 auto; padding: 24px; }
    header.top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 12px; border-bottom: 1px solid var(--border); padding-bottom: 16px; margin-bottom: 20px; }
    header.top h1 { margin: 0; font-size: 24px; }
    header.top .meta { color: var(--muted); font-size: 13px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; margin-bottom: 20px; }
    .kpi { background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 14px 16px; }
    .kpi .label { font-size: 12px; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
    .kpi .val { font-size: 24px; font-weight: 700; margin-top: 4px; }
    .kpi .sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
    .controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 18px; position: sticky; top: 0; z-index: 10; background: rgba(11,16,32,0.92); backdrop-filter: blur(8px); padding: 10px 0; border-bottom: 1px solid var(--border); }
    button.chip { background: var(--card); color: var(--text); border: 1px solid var(--border); border-radius: 999px; padding: 6px 12px; font-size: 12px; cursor: pointer; }
    button.chip.active { background: var(--blue); border-color: var(--blue); color: #fff; font-weight: 600; }
    select, input[type=search] { background: var(--card); color: var(--text); border: 1px solid var(--border); border-radius: 8px; padding: 6px 10px; font-size: 13px; }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 16px; margin-bottom: 18px; }
    .card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; margin-bottom: 12px; }
    .card-head h3 { margin: 4px 0 4px; font-size: 16px; }
    .slug { font-size: 12px; color: var(--muted); font-weight: 400; margin-left: 6px; }
    .desc { margin: 0; font-size: 13px; color: var(--muted); }
    .cat-badge { display: inline-block; font-size: 11px; padding: 2px 8px; border-radius: 999px; background: #1e293b; color: #93c5fd; text-transform: uppercase; letter-spacing: .04em; }
    .badges { display: flex; gap: 6px; flex-wrap: wrap; }
    .badge { font-size: 12px; padding: 4px 9px; border-radius: 6px; font-weight: 600; }
    .badge.ok { background: rgba(16,185,129,.18); color: #34d399; }
    .badge.fail { background: rgba(239,68,68,.2); color: #f87171; }
    .badge.warn { background: rgba(245,158,11,.2); color: #fbbf24; }
    .badge.speed { background: rgba(59,130,246,.2); color: #60a5fa; }
    .badge.neutral { background: #1e293b; color: var(--muted); }
    .violations { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
    .pill { font-size: 11px; padding: 3px 8px; border-radius: 5px; font-family: ui-monospace, monospace; }
    .pill-error { background: rgba(239,68,68,.2); color: #fca5a5; border: 1px solid rgba(239,68,68,.4); }
    .pill-warning { background: rgba(245,158,11,.15); color: #fde68a; border: 1px solid rgba(245,158,11,.35); }
    .compare-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    @media (max-width: 960px) { .compare-grid { grid-template-columns: 1fr; } }
    .pane { border: 1px solid var(--border); border-radius: 8px; overflow: hidden; background: #0f172a; }
    .pane-invalid { border-color: rgba(239,68,68,.55); }
    .pane-title { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; padding: 8px 12px; font-size: 12px; background: #1e293b; color: var(--muted); }
    .pane-title strong { color: var(--text); display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .pane-flag { font-size: 10px; padding: 2px 6px; border-radius: 4px; font-weight: 700; letter-spacing: .02em; text-transform: uppercase; }
    .pane-flag-err { background: rgba(239,68,68,.24); color: #fca5a5; border: 1px solid rgba(239,68,68,.45); }
    .pane-flag-warn { background: rgba(245,158,11,.2); color: #fde68a; border: 1px solid rgba(245,158,11,.4); }
    .pane-violations { display: flex; flex-wrap: wrap; gap: 5px; padding: 7px 10px; background: rgba(239,68,68,.08); border-bottom: 1px solid rgba(239,68,68,.25); }
    .pill-more { background: #1e293b; color: var(--muted); border: 1px solid var(--border); }
    .svg-box { height: 340px; background: #fff; display: flex; align-items: center; justify-content: center; padding: 6px; }
    .err-box { color: #b91c1c; padding: 16px; font-family: ui-monospace, monospace; font-size: 12px; }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="top">
      <div>
        <h1>${escHtml(meta.title)}</h1>
        <div class="meta">Clean-Room Black-Box Differential Gallery · Generated ${escHtml(meta.generatedAt)}</div>
      </div>
      <div class="meta">
        ${meta.wasmRawBytes ? `orthel.wasm: <b>${(meta.wasmRawBytes / 1024).toFixed(1)} KB</b> raw / <b>${((meta.wasmGzipBytes ?? 0) / 1024).toFixed(1)} KB</b> gzip` : ""}
      </div>
    </header>

    <section class="kpi-grid">
      <div class="kpi">
        <div class="label">Contract Parity</div>
        <div class="val" style="color:${summary.contractParityPassed === summary.totalCases ? "var(--green)" : "var(--red)"}">${summary.contractParityPassed} / ${summary.totalCases}</div>
        <div class="sub">Orthel hard errors: ${summary.orthelInvariantErrors}</div>
      </div>
      <div class="kpi">
        <div class="label">Median Speedup</div>
        <div class="val" style="color:var(--blue)">${summary.medianSpeedup.toFixed(1)}x</div>
        <div class="sub">Total ${summary.totalOrthelMs.toFixed(1)}ms vs ${summary.totalElkjsMs.toFixed(1)}ms</div>
      </div>
      <div class="kpi">
        <div class="label">Edge Crossings (O vs E)</div>
        <div class="val">${summary.orthelTotalCrossings} vs ${summary.elkjsTotalCrossings}</div>
        <div class="sub">Win/Tie rate: ${(summary.crossingsWinOrTieRate * 100).toFixed(1)}%</div>
      </div>
      <div class="kpi">
        <div class="label">Total Bends (O vs E)</div>
        <div class="val">${summary.orthelTotalBends} vs ${summary.elkjsTotalBends}</div>
        <div class="sub">Win/Tie rate: ${(summary.bendsWinOrTieRate * 100).toFixed(1)}%</div>
      </div>
      <div class="kpi">
        <div class="label">Edge-Thru-Node Warnings</div>
        <div class="val">${summary.orthelTotalEdgeThroughNode} vs ${summary.elkjsTotalEdgeThroughNode}</div>
        <div class="sub">Orthel vs elkjs</div>
      </div>
    </section>

    <div class="controls">
      <button class="chip active" data-filter="all">All (${reports.length})</button>
      <button class="chip" data-filter="violations">Orthel Warnings/Errors</button>
      <button class="chip" data-filter="elk-errors">elkjs Ref Errors</button>
      <button class="chip" data-filter="crossings">Crossings Worse</button>
      ${categories.map((c) => `<button class="chip" data-filter="cat:${escHtml(c)}">${escHtml(c)}</button>`).join("")}
      <input id="search" type="search" placeholder="Filter case id..." />
      <select id="sort">
        <option value="showcase" selected>Sort: Best Showcase First</option>
        <option value="score">Sort: Attention Score (Worst First)</option>
        <option value="speedup">Sort: Highest Speedup</option>
        <option value="id">Sort: Case ID (A-Z)</option>
      </select>
      <button id="bridges-toggle" class="chip" type="button">Orthel Bridges: Off</button>
    </div>

    <main id="cards">${cardsHtml}</main>
  </div>

  <script>
    const cardsEl = document.getElementById('cards');
    const chips = Array.from(document.querySelectorAll('.chip'));
    const searchEl = document.getElementById('search');
    const sortEl = document.getElementById('sort');
    let activeFilter = 'all';

    function apply() {
      const q = searchEl.value.trim().toLowerCase();
      const cards = Array.from(cardsEl.children);
      for (const el of cards) {
        const cat = el.dataset.category;
        const viol = el.dataset.violation === '1';
        const elkErr = el.dataset.elkError === '1';
        const cw = el.dataset.crossingsWorse === '1';
        const id = (el.dataset.id || '').toLowerCase();
        let show = true;
        if (activeFilter === 'violations') show = viol;
        else if (activeFilter === 'elk-errors') show = elkErr;
        else if (activeFilter === 'crossings') show = cw;
        else if (activeFilter.startsWith('cat:')) show = cat === activeFilter.slice(4);
        if (show && q && !id.includes(q)) show = false;
        el.style.display = show ? '' : 'none';
      }
      const mode = sortEl.value;
      cards.sort((a, b) => {
        if (mode === 'showcase') return Number(b.dataset.showcase) - Number(a.dataset.showcase);
        if (mode === 'score') return Number(b.dataset.score) - Number(a.dataset.score);
        if (mode === 'speedup') return Number(b.dataset.speedup) - Number(a.dataset.speedup);
        return (a.dataset.id || '').localeCompare(b.dataset.id || '');
      });
      for (const el of cards) cardsEl.appendChild(el);
    }

    const filterChips = chips.filter((c) => c.dataset.filter);
    filterChips.forEach((btn) => btn.addEventListener('click', () => {
      filterChips.forEach((c) => c.classList.remove('active'));
      btn.classList.add('active');
      activeFilter = btn.dataset.filter;
      apply();
    }));
    const bridgesBtn = document.getElementById('bridges-toggle');
    let bridgesOn = false;
    bridgesBtn.addEventListener('click', () => {
      bridgesOn = !bridgesOn;
      bridgesBtn.classList.toggle('active', bridgesOn);
      bridgesBtn.textContent = bridgesOn ? 'Orthel Bridges: Arc + Rounded' : 'Orthel Bridges: Off';
      document.querySelectorAll('path.edge-path').forEach((p) => {
        p.setAttribute('d', bridgesOn ? p.dataset.bridgeD : p.dataset.plainD);
      });
    });
    searchEl.addEventListener('input', apply);
    sortEl.addEventListener('change', apply);
  </script>
</body>
</html>`;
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
  writeFileSync(mdPath, generateMarkdownSummary(reports, summary, meta), "utf8");
  writeFileSync(htmlPath, generateHtmlGallery(reports, summary, meta), "utf8");
  return { jsonPath, mdPath, htmlPath };
}
