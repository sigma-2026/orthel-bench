import { performance } from "node:perf_hooks";
import { buildFullCorpus } from "../corpus/topologies.js";
import { loadOrthelModules } from "../engines/orthel-loader.js";
import { createRawWasmHarness } from "../engines/orthel-wasm.js";
import { GATES } from "../config/gates.config.js";

async function main(): Promise<void> {
  const iterations = Number(process.argv[2] ?? String(GATES.wasmMemoryAndSecurity.cliLeakIterations));
  const mods = await loadOrthelModules();
  const harness = await createRawWasmHarness();

  const corpus = buildFullCorpus().filter(
    (c) => c.category !== "stress-scale" && c.id !== "edge-empty",
  );
  const encodedRequests = corpus.map((c) => {
    const t = mods.elkCompat.fromElkGraph(c.elkGraph);
    return mods.orthel.encodeRequest(t.graph, t.options);
  });

  // Warmup pass so allocator reaches steady-state heap pages
  for (let i = 0; i < 100; i++) {
    harness.runEncoded(encodedRequests[i % encodedRequests.length]!);
  }
  const pagesAfterWarmup = harness.memoryPages();
  const bytesAfterWarmup = harness.memoryBytes();

  const t0 = performance.now();
  let totalRespBytes = 0;
  for (let i = 0; i < iterations; i++) {
    const { status, respBytes } = harness.runEncoded(encodedRequests[i % encodedRequests.length]!);
    if (status !== 0) {
      throw new Error(`WASM layout returned non-zero status ${status} at iteration ${i}`);
    }
    totalRespBytes += respBytes.byteLength;
  }
  const elapsedMs = performance.now() - t0;

  const pagesAfterStress = harness.memoryPages();
  const bytesAfterStress = harness.memoryBytes();
  const pageDelta = pagesAfterStress - pagesAfterWarmup;

  console.log("=== WASM Linear Memory Leak & Throughput Stress ===");
  console.log(`Iterations:           ${iterations}`);
  console.log(`Total Elapsed:        ${elapsedMs.toFixed(1)} ms (${(iterations / (elapsedMs / 1000)).toFixed(0)} layouts/sec)`);
  console.log(`Avg Per Layout:       ${(elapsedMs / iterations).toFixed(3)} ms`);
  console.log(`Total Response Bytes: ${(totalRespBytes / 1024 / 1024).toFixed(2)} MB`);
  console.log(`WASM Memory Warmup:   ${pagesAfterWarmup} pages (${(bytesAfterWarmup / 1024).toFixed(0)} KB)`);
  console.log(`WASM Memory Final:    ${pagesAfterStress} pages (${(bytesAfterStress / 1024).toFixed(0)} KB)`);
  console.log(`Memory Growth Delta:  +${pageDelta} pages`);

  if (pageDelta > GATES.wasmMemoryAndSecurity.maxLinearMemoryPageGrowth) {
    console.error(`[FAIL] Potential WASM linear memory leak detected (+${pageDelta} pages)!`);
    process.exitCode = 1;
  } else {
    console.log("[PASS] Zero WASM linear memory leak verified.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
