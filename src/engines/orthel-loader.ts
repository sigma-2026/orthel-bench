import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import type * as OrthelPkg from "orthel";
import type * as ElkCompatPkg from "@orthel/elk-compat";
import type * as ReactFlowPkg from "@orthel/react-flow";

export const BENCH_ROOT = resolve(import.meta.dirname, "../..");
export const ORTHEL_ROOT = process.env.ORTHEL_ROOT
  ? resolve(process.env.ORTHEL_ROOT)
  : resolve(BENCH_ROOT, "../orthel");

export const WASM_PATH = resolve(ORTHEL_ROOT, "packages/orthel/wasm/orthel.wasm");
export const RUST_BIN_PATH = resolve(BENCH_ROOT, "target/release/orthel-bench-rs");

export interface LoadedOrthelModules {
  orthel: typeof OrthelPkg;
  elkCompat: typeof ElkCompatPkg;
  reactFlow: typeof ReactFlowPkg;
  wasmBytes: Uint8Array<ArrayBuffer>;
  wasmRawBytes: number;
  wasmGzipBytes: number;
}

let cached: Promise<LoadedOrthelModules> | null = null;

export function loadOrthelModules(): Promise<LoadedOrthelModules> {
  if (!cached) {
    cached = (async () => {
      const orthelEntry = pathToFileURL(
        resolve(ORTHEL_ROOT, "packages/orthel/dist/index.js"),
      ).href;
      const elkCompatEntry = pathToFileURL(
        resolve(ORTHEL_ROOT, "packages/elk-compat/dist/index.js"),
      ).href;
      const reactFlowEntry = pathToFileURL(
        resolve(ORTHEL_ROOT, "packages/react-flow/dist/index.js"),
      ).href;

      const [orthel, elkCompat, reactFlow] = (await Promise.all([
        import(orthelEntry),
        import(elkCompatEntry),
        import(reactFlowEntry),
      ])) as [typeof OrthelPkg, typeof ElkCompatPkg, typeof ReactFlowPkg];

      const rawBuf = readFileSync(WASM_PATH);
      const gzBuf = gzipSync(rawBuf, { level: 9 });
      const arrayBuf = rawBuf.buffer.slice(
        rawBuf.byteOffset,
        rawBuf.byteOffset + rawBuf.byteLength,
      ) as ArrayBuffer;
      return {
        orthel,
        elkCompat,
        reactFlow,
        wasmBytes: new Uint8Array(arrayBuf),
        wasmRawBytes: statSync(WASM_PATH).size,
        wasmGzipBytes: gzBuf.byteLength,
      };
    })();
  }
  return cached;
}
