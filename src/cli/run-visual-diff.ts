import { resolve } from "node:path";
import { buildFullCorpus } from "../corpus/topologies.js";
import { BENCH_ROOT, loadOrthelModules } from "../engines/orthel-loader.js";
import { runDifferentialSuite } from "../shadow/shadow-replay.js";
import {
  compareAgainstBaseline,
  saveBaselineSnapshot,
} from "../visual/baseline-diff.js";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const mode = args[0] === "save" ? "save" : "diff";
  const name = args[1] ?? "latest";
  const renderAll = args.includes("--all");

  const baselinePath = resolve(BENCH_ROOT, `reports/baselines/${name}.json`);
  const diffOutDir = resolve(BENCH_ROOT, `reports/visual/diff-${name}`);

  const mods = await loadOrthelModules();
  const corpus = buildFullCorpus().map((c) => ({ ...c, compareWithElk: false }));
  const { reports } = await runDifferentialSuite(corpus);

  if (mode === "save") {
    const snap = saveBaselineSnapshot(baselinePath, name, reports, {
      wasmRawBytes: mods.wasmRawBytes,
      wasmGzipBytes: mods.wasmGzipBytes,
    });
    console.log(
      `[visual:baseline] Saved baseline '${snap.name}' (${Object.keys(snap.entries).length} cases) -> ${baselinePath}`,
    );
    return;
  }

  const summary = compareAgainstBaseline(baselinePath, reports, diffOutDir, renderAll);
  console.log("=== Before / After Visual Regression Summary ===");
  console.log(`Baseline:         ${summary.baselineName} (${summary.baselineCreatedAt})`);
  console.log(`Compared Cases:   ${summary.totalCompared}`);
  console.log(`Improved:         ${summary.improvedCount}`);
  console.log(`Regressed:        ${summary.regressedCount}`);
  console.log(`Neutral Changed:  ${summary.changedCount}`);
  console.log(`Unchanged:        ${summary.unchangedCount}`);
  console.log(`Net Crossings Δ:  ${summary.netCrossingsDelta >= 0 ? "+" : ""}${summary.netCrossingsDelta}`);
  console.log(`Net Bends Δ:      ${summary.netBendsDelta >= 0 ? "+" : ""}${summary.netBendsDelta}`);
  console.log(`Report Markdown:  ${resolve(diffOutDir, "before-after.md")}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
