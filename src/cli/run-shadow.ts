import { resolve } from "node:path";
import { BENCH_ROOT, loadOrthelModules } from "../engines/orthel-loader.js";
import { writeGalleryArtifacts } from "../reports/gallery.js";
import {
  loadShadowTrafficJsonl,
  runDifferentialSuite,
} from "../shadow/shadow-replay.js";

function parseArgs(): { input: string; outDir: string } {
  const args = process.argv.slice(2);
  let input = resolve(BENCH_ROOT, "traffic/sample-frontend-traffic.jsonl");
  let outDir = resolve(BENCH_ROOT, "reports/shadow");
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--input" && args[i + 1]) {
      input = resolve(args[i + 1]!);
      i++;
    } else if (args[i] === "--out" && args[i + 1]) {
      outDir = resolve(args[i + 1]!);
      i++;
    }
  }
  return { input, outDir };
}

async function main(): Promise<void> {
  const { input, outDir } = parseArgs();
  const mods = await loadOrthelModules();
  const cases = loadShadowTrafficJsonl(input);

  console.log(`[shadow-replay] Loaded ${cases.length} recorded frontend graph(s) from ${input}`);

  const { reports, summary } = await runDifferentialSuite(cases);

  const artifacts = writeGalleryArtifacts(outDir, "shadow-", reports, summary, {
    title: "Shadow Traffic Differential Replay (elkjs vs @orthel/elk-compat)",
    generatedAt: new Date().toISOString(),
    wasmRawBytes: mods.wasmRawBytes,
    wasmGzipBytes: mods.wasmGzipBytes,
  });

  console.log("\n=== Shadow Replay Summary ===");
  console.log(`Replayed Graphs:          ${summary.totalCases}`);
  console.log(`Contract Parity Passed:   ${summary.contractParityPassed}/${summary.totalCases}`);
  console.log(`Orthel Hard Errors:       ${summary.orthelInvariantErrors}`);
  console.log(`Median Speedup:           ${summary.medianSpeedup.toFixed(1)}x`);
  console.log(`Crossings (Orthel/elkjs): ${summary.orthelTotalCrossings} / ${summary.elkjsTotalCrossings}`);
  console.log(`Gallery:                  ${artifacts.htmlPath}`);
  console.log(`Markdown:                 ${artifacts.mdPath}`);

  if (summary.contractParityPassed < summary.totalCases || summary.orthelInvariantErrors > 0) {
    console.error("\n[FAIL] Shadow traffic contract parity gate failed!");
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
