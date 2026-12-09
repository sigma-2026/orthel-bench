import { performance } from "node:perf_hooks";
import type { ElkCompatNode } from "@orthel/elk-compat";
import ELK from "elkjs";

/**
 * Strictly Black-Box `elkjs` runner.
 * Interacts ONLY through the public npm `ELK().layout(graph)` Promise interface.
 * Never inspects internal structures, classes, or source files.
 */
type ElkCtor = new () => { layout(graph: unknown): Promise<unknown> };

const ResolvedElk: ElkCtor =
  (ELK as unknown as { default?: ElkCtor }).default ?? (ELK as unknown as ElkCtor);

const elkInstance = new ResolvedElk();

export async function runElkJsBlackBox(
  inputGraph: ElkCompatNode,
): Promise<{ laidOut: ElkCompatNode; elapsedMs: number }> {
  // Deep-clone so elkjs never mutates caller fixtures
  const cloned = structuredClone(inputGraph);
  const t0 = performance.now();
  const laidOut = (await elkInstance.layout(cloned)) as ElkCompatNode;
  const elapsedMs = performance.now() - t0;
  return { laidOut, elapsedMs };
}
