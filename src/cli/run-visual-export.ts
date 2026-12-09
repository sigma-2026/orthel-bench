import { resolve } from "node:path";
import { buildFullCorpus } from "../corpus/topologies.js";
import { BENCH_ROOT } from "../engines/orthel-loader.js";
import { runDifferentialSuite } from "../shadow/shadow-replay.js";
import { exportVisualReviewPack } from "../visual/png-exporter.js";
import { GATES } from "../config/gates.config.js";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let topK: number = GATES.visualReview.defaultTopK;
  let outDir = resolve(BENCH_ROOT, "reports/visual");
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--top" && args[i + 1]) {
      topK = Number(args[i + 1]) || topK;
      i++;
    } else if (args[i] === "--out" && args[i + 1]) {
      outDir = resolve(args[i + 1]!);
      i++;
    }
  }

  const corpus = buildFullCorpus().filter((c) => c.compareWithElk !== false);
  console.log(`[visual:export] Running differential suite across ${corpus.length} comparable cases...`);
  const { reports } = await runDifferentialSuite(corpus);

  const manifest = exportVisualReviewPack(reports, outDir, topK);
  console.log(`[visual:export] Exported ${manifest.selectedCount} cases (SoM PNGs + Position-Swapped Blind A/B PNG pairs):`);
  console.log(`  Manifest:   ${resolve(outDir, "manifest.json")}`);
  console.log(`  Agent Pack: ${resolve(outDir, "AGENT_VISUAL_REVIEW.md")}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
