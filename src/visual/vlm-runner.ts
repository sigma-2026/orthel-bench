import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import type { BlindAbPairArtifact } from "./png-exporter.js";
import {
  buildBlindAbPrompt,
  buildRubricPrompt,
  evaluatePairWithVlm,
  type CaseVlmEvaluation,
  type VlmConfig,
} from "./vlm-judge.js";

/**
 * Run `worker` over `items` with at most `concurrency` in flight, preserving input order.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const lanes = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      for (;;) {
        const i = next++;
        if (i >= items.length) return;
        results[i] = await worker(items[i]!, i);
      }
    }),
  );
  return results;
}

/** Content-addressed cache key: model + exact prompts/metrics + exact PNG bytes the VLM sees. */
export function pairCacheKey(config: VlmConfig, pair: BlindAbPairArtifact): string {
  const h = createHash("sha256");
  h.update(`${config.provider}:${config.model}:${pair.caseId}`);
  h.update(buildRubricPrompt(pair.title, pair.metrics.orthel));
  h.update(buildBlindAbPrompt(pair.title));
  for (const f of [pair.orthelDiagnosticPng, pair.abForwardPng, pair.abSwappedPng]) {
    h.update(readFileSync(f));
  }
  return h.digest("hex").slice(0, 32);
}

function safeCacheFile(cacheDir: string, caseId: string, key: string): string {
  const safeId = caseId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 96) || "case";
  const base = resolve(cacheDir);
  const target = resolve(base, `${safeId}.${key}.json`);
  if (!target.startsWith(base + sep)) {
    throw new Error(`Refusing unsafe cache path for caseId '${caseId}'`);
  }
  return target;
}

export interface VlmBatchOptions {
  concurrency: number;
  cacheDir: string;
  onProgress?: (ev: CaseVlmEvaluation, info: { cached: boolean; done: number; total: number }) => void;
  /** Injected for tests; defaults to the real VLM evaluator. */
  evaluate?: (config: VlmConfig, pair: BlindAbPairArtifact) => Promise<CaseVlmEvaluation>;
}

export interface VlmBatchResult {
  evaluations: CaseVlmEvaluation[];
  failures: Array<{ caseId: string; error: string }>;
  cacheHits: number;
}

/**
 * Judge many pairs with bounded concurrency, per-case on-disk resume cache, and
 * per-case failure isolation (one failed case never loses the rest of the batch).
 */
export async function runVlmBatch(
  config: VlmConfig,
  pairs: readonly BlindAbPairArtifact[],
  opts: VlmBatchOptions,
): Promise<VlmBatchResult> {
  mkdirSync(opts.cacheDir, { recursive: true });
  const evaluate = opts.evaluate ?? evaluatePairWithVlm;
  const failures: Array<{ caseId: string; error: string }> = [];
  let cacheHits = 0;
  let done = 0;

  const results = await mapWithConcurrency(pairs, opts.concurrency, async (pair) => {
    try {
      const file = safeCacheFile(opts.cacheDir, pair.caseId, pairCacheKey(config, pair));
      if (existsSync(file)) {
        const cached = JSON.parse(readFileSync(file, "utf8")) as CaseVlmEvaluation;
        cacheHits++;
        opts.onProgress?.(cached, { cached: true, done: ++done, total: pairs.length });
        return cached;
      }
      const ev = await evaluate(config, pair);
      writeFileSync(file, JSON.stringify(ev), "utf8");
      opts.onProgress?.(ev, { cached: false, done: ++done, total: pairs.length });
      return ev;
    } catch (err) {
      failures.push({ caseId: pair.caseId, error: err instanceof Error ? err.message : String(err) });
      done++;
      return null;
    }
  });

  return {
    evaluations: results.filter((r): r is CaseVlmEvaluation => r !== null),
    failures,
    cacheHits,
  };
}
