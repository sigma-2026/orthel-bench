import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildFullCorpus } from "../corpus/topologies.js";
import { BENCH_ROOT } from "../engines/orthel-loader.js";
import { runDifferentialSuite } from "../shadow/shadow-replay.js";
import {
  exportVisualReviewPack,
  type VisualExportManifest,
} from "../visual/png-exporter.js";
import { GATES } from "../config/gates.config.js";
import { detectVlmConfigFromEnv, type CaseVlmEvaluation } from "../visual/vlm-judge.js";
import { runVlmBatch } from "../visual/vlm-runner.js";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let outDir = resolve(BENCH_ROOT, "reports/visual");
  let topK = 8;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--out" && args[i + 1]) {
      outDir = resolve(args[i + 1]!);
      i++;
    } else if (args[i] === "--top" && args[i + 1]) {
      topK = Number(args[i + 1]) || topK;
      i++;
    }
  }

  const manifestPath = resolve(outDir, "manifest.json");
  let manifest: VisualExportManifest;
  if (existsSync(manifestPath)) {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as VisualExportManifest;
  } else {
    const corpus = buildFullCorpus().filter((c) => c.compareWithElk !== false);
    const { reports } = await runDifferentialSuite(corpus);
    manifest = exportVisualReviewPack(reports, outDir, topK);
  }

  const config = detectVlmConfigFromEnv();
  if (!config) {
    console.log("[visual:judge] No VLM API key detected in environment (GEMINI_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY).");
    console.log("[visual:judge] Offline Agent-Ready Visual Review Pack is prepared at:");
    console.log(`  ${resolve(outDir, "AGENT_VISUAL_REVIEW.md")}`);
    console.log(`  ${manifestPath}`);
    console.log("Set GEMINI_API_KEY (recommended), OPENAI_API_KEY, or ANTHROPIC_API_KEY to run automated 6-dim Rubric + Position-Swapped Blind A/B judging.");
    return;
  }

  console.log(
    `[visual:judge] Evaluating ${manifest.pairs.length} cases using ${config.provider} (${config.model}) with 6-dim Rubric + Position-Swapped Blind A/B...`,
  );

  const batch = await runVlmBatch(config, manifest.pairs, {
    concurrency: GATES.visualReview.defaultVlmConcurrency,
    cacheDir: resolve(outDir, ".vlm-cache"),
    onProgress: (ev, info) =>
      console.log(
        `  [${info.done}/${info.total}] ${ev.caseId}${info.cached ? " (cached)" : ""}: overall=${ev.rubric.overallScore}/10 | Blind A/B=${ev.blindAb.winner} (consistent=${ev.blindAb.positionConsistent})`,
      ),
  });
  const evaluations: CaseVlmEvaluation[] = batch.evaluations;
  for (const f of batch.failures) {
    console.error(`  [FAILED] ${f.caseId}: ${f.error}`);
  }
  if (evaluations.length === 0) {
    process.exitCode = 1;
    return;
  }

  const avgOverall =
    evaluations.reduce((s, e) => s + e.rubric.overallScore, 0) / Math.max(1, evaluations.length);
  const orthelWins = evaluations.filter((e) => e.blindAb.winner === "orthel").length;
  const elkWins = evaluations.filter((e) => e.blindAb.winner === "elkjs").length;
  const ties = evaluations.filter((e) => e.blindAb.winner === "tie").length;
  const inconsistent = evaluations.filter((e) => !e.blindAb.positionConsistent).length;

  mkdirSync(outDir, { recursive: true });
  writeFileSync(
    resolve(outDir, "vlm-report.json"),
    JSON.stringify(
      {
        provider: config.provider,
        model: config.model,
        generatedAt: new Date().toISOString(),
        summary: {
          casesJudged: evaluations.length,
          avgOverallScore: Number(avgOverall.toFixed(2)),
          orthelWins,
          elkWins,
          ties,
          inconsistent,
        },
        evaluations,
      },
      null,
      2,
    ),
    "utf8",
  );

  const mdLines = [
    `# Hybrid VLM Visual Aesthetic Report (${config.provider} / ${config.model})`,
    "",
    `- **Cases Judged**: ${evaluations.length}`,
    `- **Orthel Average Aesthetic Score**: **${avgOverall.toFixed(2)} / 10**`,
    `- **Debiased Blind A/B**: Orthel wins **${orthelWins}** · elkjs wins **${elkWins}** · Ties **${ties}** · Position-Inconsistent **${inconsistent}**`,
    "",
    "| Case | Overall | Read | Hier | Edge | Balance | Port/Lbl | Polish | Blind A/B | Top Defect |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---|---|",
  ];
  for (const e of evaluations) {
    const r = e.rubric;
    const topDef = r.defects[0]?.description ?? "—";
    mdLines.push(
      `| \`${e.caseId}\` | **${r.overallScore}** | ${r.readability} | ${r.hierarchyClarity} | ${r.edgeClarity} | ${r.spatialBalance} | ${r.portAndLabelLegibility} | ${r.aestheticPolish} | ${e.blindAb.winner} | ${topDef.replaceAll("|", "/")} |`,
    );
  }
  writeFileSync(resolve(outDir, "vlm-summary.md"), mdLines.join("\n"), "utf8");
  console.log(`\n[visual:judge] Report written to ${resolve(outDir, "vlm-summary.md")}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
