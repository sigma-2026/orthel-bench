/**
 * Centralized Quality & Regression Gate Thresholds for `orthel-bench`.
 *
 * Tighten these thresholds over time as `orthel-core` improves.
 * Every Vitest suite and CLI gate imports from this single source of truth.
 */
export const GATES = Object.freeze({
  crossBoundary: {
    /** Minimum fraction of corpus cases with byte-for-byte identical native vs WASM response bytes. */
    minExactByteMatchRatio: 0.95,
    /** Maximum allowed float coordinate delta between native Rust and WASM. */
    maxFloatTolerance: 1e-3,
  },

  propertyFuzz: {
    /** Number of randomized TS/WASM property graphs per CI test run. */
    tsPropertyGraphCount: 100,
    /** Number of Rust native randomized layered graphs per Vitest run. */
    rustTestGraphCount: 400,
    /** Number of Rust native malformed OTHL v1 buffers per Vitest run. */
    rustTestMalformedCount: 1000,
    /** Deterministic master seed for reproducible CI runs. */
    seed: 20261207,
  },

  metamorphic: {
    /** Max allowed dimensional delta (px) for mirror/rotation symmetry pairs. */
    maxSymmetryDeltaPx: 2.0,
    /** Number of random input array permutations tested per target graph. */
    permutationTrials: 5,
    /** Maximum allowed area multiplier under input array permutation. */
    maxPermutationAreaMultiplier: 2.0,
  },

  shadowDifferential: {
    /** Orthel WASM median speedup required over black-box elkjs. */
    minMedianSpeedupVsElk: 2.0,
    /** Zero hard geometric errors allowed in orthel. */
    maxOrthelHardErrors: 0,
  },

  mentalMapChurn: {
    /** Maximum average pairwise relative order inversion rate on stateful incremental edits. */
    maxAvgOrderInversionRate: 0.12,
    /** Stability weight used for stateful Mental-Map evaluation. */
    stabilityWeight: 0.75,
  },

  wasmMemoryAndSecurity: {
    /** Number of sustained layouts in Vitest memory leak gate. */
    testLeakIterations: 2000,
    /** Number of sustained layouts in standalone `pnpm memory` stress CLI. */
    cliLeakIterations: 5000,
    /** Maximum allowed WASM linear memory growth (in 64KB pages) after warmup. */
    maxLinearMemoryPageGrowth: 2,
    /** Number of malformed OTHL v1 binary buffers sent directly to WASM FFI. */
    wasmMalformedCount: 250,
  },

  scalePerformance: {
    /** Max allowed WASM layout latency (ms) for 1,000-node DAG. */
    maxLatency1kNodesMs: 1000,
    /** Max allowed WASM layout latency (ms) for 2,000-node DAG. */
    maxLatency2kNodesMs: 2500,
  },

  visualReview: {
    /** Default number of highest-attention cases exported to multimodal PNG pack. */
    defaultTopK: 10,
    /** Default VLM concurrent case workers (avoids rate-limit spikes). */
    defaultVlmConcurrency: 3,
    /** Max retries per VLM API call on HTTP 429 / 5xx transient failures. */
    vlmMaxRetries: 3,
    /** Base exponential backoff delay (ms) for VLM retries. */
    vlmRetryBaseMs: 800,
  },
});
