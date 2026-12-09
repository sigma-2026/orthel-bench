import { performance } from "node:perf_hooks";
import type { ElkCompatNode } from "@orthel/elk-compat";
import type { OrthelEngine, OrthelGraph, OrthelOptions, OrthelResult } from "orthel";
import { loadOrthelModules } from "./orthel-loader.js";

export interface OrthelWasmHandle {
  engine: OrthelEngine;
  rawWasmMemoryBytes: () => number;
  wasmRawBytes: number;
  wasmGzipBytes: number;
  initMs: number;
}

let sharedEngine: Promise<OrthelWasmHandle> | null = null;

export function getOrthelWasmHandle(): Promise<OrthelWasmHandle> {
  if (!sharedEngine) {
    sharedEngine = createFreshOrthelWasmHandle();
  }
  return sharedEngine;
}

interface OrthelWasmRawExports {
  memory: WebAssembly.Memory;
  orthel_abi_version(): number;
  orthel_alloc(len: number): number;
  orthel_dealloc(ptr: number, len: number): void;
  orthel_layout(ptr: number, len: number): number;
  orthel_result_ptr(): number;
  orthel_result_len(): number;
}

/**
 * Instantiate ONE fresh isolated `WebAssembly.Instance` of `orthel.wasm` and bind the
 * `OrthelEngine` to that exact same instance, so `rawWasmMemoryBytes()` always reports
 * the linear memory actually used by `engine.layout()` (cold-start TTI is measured here too).
 */
export async function createFreshOrthelWasmHandle(): Promise<OrthelWasmHandle> {
  const mods = await loadOrthelModules();
  const t0 = performance.now();
  const { instance } = await WebAssembly.instantiate(mods.wasmBytes, {});
  const exports = instance.exports as unknown as OrthelWasmRawExports;
  const engine = new mods.orthel.OrthelEngine(instance);
  const initMs = performance.now() - t0;

  return {
    engine,
    rawWasmMemoryBytes: () => exports.memory.buffer.byteLength,
    wasmRawBytes: mods.wasmRawBytes,
    wasmGzipBytes: mods.wasmGzipBytes,
    initMs,
  };
}

/**
 * Raw low-level WASM instance exposing direct `memory.buffer.byteLength` and
 * exact response `Uint8Array` bytes for bit-for-bit Rust-native vs WASM parity
 * and zero-leak memory stress testing.
 */
export interface RawWasmHarness {
  runEncoded(reqBytes: Uint8Array): { status: number; respBytes: Uint8Array; elapsedMs: number };
  memoryBytes(): number;
  memoryPages(): number;
}

export async function createRawWasmHarness(): Promise<RawWasmHarness> {
  const mods = await loadOrthelModules();
  const { instance } = await WebAssembly.instantiate(mods.wasmBytes, {});
  const ex = instance.exports as unknown as OrthelWasmRawExports;

  return {
    runEncoded(reqBytes: Uint8Array) {
      const t0 = performance.now();
      const allocLen = Math.max(1, reqBytes.byteLength);
      const reqPtr = ex.orthel_alloc(allocLen);
      if (reqPtr === 0) throw new Error("orthel_alloc returned 0 for request");
      try {
        if (reqBytes.byteLength > 0) {
          new Uint8Array(ex.memory.buffer, reqPtr, reqBytes.byteLength).set(reqBytes);
        }
        const status = ex.orthel_layout(reqPtr, reqBytes.byteLength);
        let respBytes = new Uint8Array(0);
        if (status === 0) {
          const resPtr = ex.orthel_result_ptr();
          const resLen = ex.orthel_result_len();
          respBytes = new Uint8Array(ex.memory.buffer, resPtr, resLen).slice();
        }
        return { status, respBytes, elapsedMs: performance.now() - t0 };
      } finally {
        ex.orthel_dealloc(reqPtr, allocLen);
      }
    },
    memoryBytes: () => ex.memory.buffer.byteLength,
    memoryPages: () => ex.memory.buffer.byteLength / 65536,
  };
}

export async function runOrthelWasmDirect(
  graph: OrthelGraph,
  options?: OrthelOptions,
): Promise<{ result: OrthelResult; elapsedMs: number }> {
  const { engine } = await getOrthelWasmHandle();
  const t0 = performance.now();
  const result = engine.layout(graph, options);
  return { result, elapsedMs: performance.now() - t0 };
}

export interface ExtendedStrategyFlags {
  layering?: "networkSimplex" | "longestPath";
  algorithm?: "layered" | "tree" | "force";
}

/**
 * Encode an `OrthelGraph` + `OrthelOptions` request with optional `layering` and
 * `algorithm` overrides using the native `encodeRequest` options contract.
 */
export async function encodeRequestWithStrategy(
  graph: OrthelGraph,
  options: OrthelOptions = {},
  strategy: ExtendedStrategyFlags = {},
): Promise<Uint8Array> {
  const mods = await loadOrthelModules();
  return mods.orthel.encodeRequest(graph, {
    ...options,
    ...(strategy.layering ? { layeringStrategy: strategy.layering } : {}),
    ...(strategy.algorithm ? { algorithm: strategy.algorithm } : {}),
  });
}

export async function runOrthelWasmWithStrategy(
  graph: OrthelGraph,
  options: OrthelOptions = {},
  strategy: ExtendedStrategyFlags = {},
): Promise<{ result: OrthelResult; elapsedMs: number; reqBytes: Uint8Array }> {
  const [mods, { engine }] = await Promise.all([loadOrthelModules(), getOrthelWasmHandle()]);
  const reqBytes = await encodeRequestWithStrategy(graph, options, strategy);
  const t0 = performance.now();
  const respBytes = engine.layoutRaw(reqBytes);
  const result = mods.orthel.decodeResponse(respBytes);
  return { result, elapsedMs: performance.now() - t0, reqBytes };
}

export async function runOrthelElkCompat(
  elkGraph: ElkCompatNode,
): Promise<{
  laidOut: ElkCompatNode;
  rawResult: OrthelResult;
  elapsedMs: number;
}> {
  const [mods, { engine }] = await Promise.all([loadOrthelModules(), getOrthelWasmHandle()]);
  const t0 = performance.now();
  const translation = mods.elkCompat.fromElkGraph(elkGraph);
  const rawResult = engine.layout(translation.graph, translation.options);
  const laidOut = mods.elkCompat.applyElkResult(elkGraph, rawResult, translation);
  const elapsedMs = performance.now() - t0;
  return { laidOut, rawResult, elapsedMs };
}
