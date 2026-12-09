import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildFullCorpus } from "../corpus/topologies.js";
import {
  BENCH_ROOT,
  loadOrthelModules,
  ORTHEL_ROOT,
} from "../engines/orthel-loader.js";
import {
  generateHtmlGallery,
  writeGalleryArtifacts,
} from "../reports/gallery.js";
import { runDifferentialSuite } from "../shadow/shadow-replay.js";

const MAX_WASM_RAW_BYTES = 160 * 1024;
const MAX_WASM_GZIP_BYTES = 70 * 1024;

function readProvenance(): {
  gitHead: string;
  gitDirty: boolean;
  wasmSha256: string;
} {
  let gitHead = "unknown";
  let gitDirty = false;
  try {
    gitHead = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: ORTHEL_ROOT,
      encoding: "utf8",
    }).trim();
    const status = execFileSync("git", ["status", "--porcelain"], {
      cwd: ORTHEL_ROOT,
      encoding: "utf8",
    }).trim();
    gitDirty = status.length > 0;
  } catch {
    // Ignore when git metadata is unavailable
  }
  const wasmBytes = readFileSync(
    resolve(ORTHEL_ROOT, "packages/orthel/wasm/orthel.wasm"),
  );
  const wasmSha256 = createHash("sha256")
    .update(wasmBytes)
    .digest("hex")
    .slice(0, 16);
  return { gitHead, gitDirty, wasmSha256 };
}

async function main(): Promise<void> {
  const outDir = resolve(BENCH_ROOT, "reports");
  const mods = await loadOrthelModules();
  const prov = readProvenance();
  const corpus = buildFullCorpus();

  console.log(
    `[orthel-bench] Running full differential benchmark across ${corpus.length} original topologies...`,
  );
  console.log(
    `[orthel-bench] orthel.wasm footprint: ${(mods.wasmRawBytes / 1024).toFixed(1)} KB raw / ${(mods.wasmGzipBytes / 1024).toFixed(1)} KB gzip (HEAD=${prov.gitHead}${prov.gitDirty ? "-dirty" : ""}, sha256=${prov.wasmSha256})`,
  );

  // Warmup both engines before timing
  await runDifferentialSuite(corpus.slice(0, 3));

  const { reports, summary } = await runDifferentialSuite(corpus);

  const meta = {
    title: "orthel vs elkjs — Black-Box Verification & Differential Gallery",
    generatedAt: new Date().toISOString(),
    wasmRawBytes: mods.wasmRawBytes,
    wasmGzipBytes: mods.wasmGzipBytes,
  };
  const artifacts = writeGalleryArtifacts(outDir, "", reports, summary, meta);
  if (process.argv.includes("--public-site")) {
    const dir = resolve(BENCH_ROOT, "dist/site/plates");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      resolve(BENCH_ROOT, "dist/site/index.html"),
      generateHtmlGallery(
        reports,
        summary,
        {
          ...meta,
          dragLabHref: "./drag/",
        },
        (caseId, html) => {
          // Pages replaces the whole site at once. A tab with yesterday's index
          // must still find the drawing even when its timing or geometry changes.
          if (!/^[a-z0-9][a-z0-9-]*$/.test(caseId))
            throw new Error("Unsafe public case ID: " + caseId);
          const name = caseId + ".html";
          const version = createHash("sha256")
            .update(html)
            .digest("hex")
            .slice(0, 24);
          writeFileSync(resolve(dir, name), html);
          return "./plates/" + name + "?v=" + version;
        },
      ),
    );
  }

  console.log("\n=== Benchmark Summary ===");
  console.log(`Total Cases:              ${summary.totalCases}`);
  console.log(
    `Contract Parity:          ${summary.contractParityPassed}/${summary.totalCases}`,
  );
  console.log(
    `Orthel Hard Errors:       ${summary.orthelInvariantErrors} (warnings: ${summary.orthelInvariantWarnings})`,
  );
  console.log(
    `elkjs Hard Errors:        ${summary.elkjsInvariantErrors} (warnings: ${summary.elkjsInvariantWarnings})`,
  );
  console.log(
    `Median Speedup:           ${summary.medianSpeedup.toFixed(1)}x (total ${summary.totalOrthelMs.toFixed(1)}ms vs ${summary.totalElkjsMs.toFixed(1)}ms)`,
  );
  console.log(
    `Crossings (Orthel/elkjs): ${summary.orthelTotalCrossings} / ${summary.elkjsTotalCrossings} (win/tie ${(summary.crossingsWinOrTieRate * 100).toFixed(1)}%)`,
  );
  console.log(
    `Bends (Orthel/elkjs):     ${summary.orthelTotalBends} / ${summary.elkjsTotalBends} (win/tie ${(summary.bendsWinOrTieRate * 100).toFixed(1)}%)`,
  );
  console.log(
    `Edge-Thru-Node (O/E):     ${summary.orthelTotalEdgeThroughNode} / ${summary.elkjsTotalEdgeThroughNode}`,
  );
  console.log("\nArtifacts written:");
  console.log(`  HTML Gallery: ${artifacts.htmlPath}`);
  console.log(`  Markdown:     ${artifacts.mdPath}`);
  console.log(`  JSON Report:  ${artifacts.jsonPath}`);

  const sizeExceeded =
    mods.wasmRawBytes > MAX_WASM_RAW_BYTES ||
    mods.wasmGzipBytes > MAX_WASM_GZIP_BYTES;
  if (sizeExceeded) {
    console.error(
      `\n[FAIL] WASM budget exceeded: raw=${mods.wasmRawBytes} (max ${MAX_WASM_RAW_BYTES}), gzip=${mods.wasmGzipBytes} (max ${MAX_WASM_GZIP_BYTES})`,
    );
    process.exitCode = 1;
  }

  if (
    summary.orthelInvariantErrors > 0 ||
    summary.contractParityPassed < summary.totalCases
  ) {
    console.error(
      "\n[FAIL] Hard invariant or contract parity failure detected!",
    );
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
