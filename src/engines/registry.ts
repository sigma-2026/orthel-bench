import type { ElkCompatNode } from "@orthel/elk-compat";
import { runElkJsBlackBox } from "./elkjs-blackbox.js";
import { runOrthelElkCompat } from "./orthel-wasm.js";

/**
 * Pluggable layout engine contract for differential benchmarking.
 *
 * Every engine consumes the same ELK-shaped JSON graph and returns the laid-out graph,
 * so adding a new competitor/baseline (dagre-adapter, a previous orthel build, ...)
 * only requires implementing this interface and registering it.
 */
export interface LayoutEngineAdapter {
  /** Stable machine id (also used as `NormalizedLayout.engine` tag when applicable). */
  readonly id: string;
  readonly label: string;
  /** `subject` = the engine under test; `reference` = black-box comparison baseline. */
  readonly role: "subject" | "reference";
  readonly engineTag: "orthel-wasm" | "orthel-native" | "elkjs";
  layout(graph: ElkCompatNode): Promise<{ laidOut: ElkCompatNode; elapsedMs: number }>;
}

export const orthelWasmAdapter: LayoutEngineAdapter = {
  id: "orthel",
  label: "orthel (Clean-Room WASM via @orthel/elk-compat)",
  role: "subject",
  engineTag: "orthel-wasm",
  async layout(graph) {
    const { laidOut, elapsedMs } = await runOrthelElkCompat(graph);
    return { laidOut, elapsedMs };
  },
};

export const elkjsAdapter: LayoutEngineAdapter = {
  id: "elkjs",
  label: "elkjs (opaque black-box npm package)",
  role: "reference",
  engineTag: "elkjs",
  layout: runElkJsBlackBox,
};

const registry = new Map<string, LayoutEngineAdapter>();

export function registerEngine(adapter: LayoutEngineAdapter): void {
  registry.set(adapter.id, adapter);
}

export function getEngine(id: string): LayoutEngineAdapter {
  const found = registry.get(id);
  if (!found) {
    throw new Error(`Unknown layout engine '${id}'. Registered: ${[...registry.keys()].join(", ")}`);
  }
  return found;
}

export function listEngines(): LayoutEngineAdapter[] {
  return [...registry.values()];
}

registerEngine(orthelWasmAdapter);
registerEngine(elkjsAdapter);

export const DEFAULT_SUBJECT_ID = "orthel";
export const DEFAULT_REFERENCE_ID = "elkjs";
