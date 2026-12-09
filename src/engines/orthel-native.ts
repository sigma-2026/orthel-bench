import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { BENCH_ROOT, RUST_BIN_PATH } from "./orthel-loader.js";

export interface NativeBatchItem {
  status: number; // 0=ok, 1=decode_err, 2=layout_err, 3=panic
  codecExact: boolean;
  elapsedUs: number;
  payload: Uint8Array;
  errorText?: string;
}

export interface RustFuzzReport {
  seed: number;
  algoMode: string;
  graphsTested: number;
  abiRoundtripPassed: number;
  determinismPassed: number;
  incrementalPassed: number;
  graphFailureCount: number;
  malformedTested: number;
  malformedRejected: number;
  malformedAcceptedSafely: number;
  malformedDosRisks: number;
  malformedPanics: number;
  elapsedMs: number;
  slowestCaseMs: number;
  slowestMalformedMs: number;
  slowestCase: string;
  sampleFailures: string[];
}

export function ensureRustBenchBinary(): string {
  if (!existsSync(RUST_BIN_PATH)) {
    const build = spawnSync("cargo", ["build", "--release", "--manifest-path", "Cargo.toml"], {
      cwd: BENCH_ROOT,
      encoding: "utf8",
    });
    if (build.status !== 0) {
      throw new Error(`Failed building orthel-bench-rs:\n${build.stderr}`);
    }
  }
  return RUST_BIN_PATH;
}

/**
 * Send a batch of TS-encoded OTHL v1 request buffers to native Rust `orthel-bench-rs batch`
 * in a single process call. Returns Rust's byte-for-byte codec check and raw OTHL v1
 * response bytes for every frame.
 */
export function runNativeRustBatch(frames: Uint8Array[]): NativeBatchItem[] {
  const bin = ensureRustBenchBinary();

  let totalBytes = 0;
  for (const f of frames) totalBytes += 4 + f.byteLength;
  const input = Buffer.allocUnsafe(totalBytes);
  let offset = 0;
  for (const f of frames) {
    input.writeUInt32LE(f.byteLength, offset);
    offset += 4;
    input.set(f, offset);
    offset += f.byteLength;
  }

  const proc = spawnSync(bin, ["batch"], {
    input,
    maxBuffer: 256 * 1024 * 1024,
  });

  if (proc.status !== 0) {
    throw new Error(
      `orthel-bench-rs batch failed (exit=${proc.status}): ${proc.stderr?.toString("utf8") ?? ""}`,
    );
  }

  const out = proc.stdout as Buffer;
  const results: NativeBatchItem[] = [];
  let pos = 0;

  while (pos < out.byteLength) {
    const status = out.readUInt8(pos);
    const codecExact = out.readUInt8(pos + 1) === 1;
    const elapsedUs = Number(out.readBigUInt64LE(pos + 2));
    const payloadLen = out.readUInt32LE(pos + 10);
    pos += 14;
    const slice = out.subarray(pos, pos + payloadLen);
    pos += payloadLen;
    const payload = new Uint8Array(slice.buffer, slice.byteOffset, slice.byteLength);
    results.push({
      status,
      codecExact,
      elapsedUs,
      payload,
      ...(status !== 0 ? { errorText: Buffer.from(payload).toString("utf8") } : {}),
    });
  }

  if (results.length !== frames.length) {
    throw new Error(
      `Native batch count mismatch: sent ${frames.length}, received ${results.length}`,
    );
  }

  return results;
}

/**
 * Invoke native Rust deterministic property & malformed-ABI fuzzer.
 */
export function runNativeRustFuzz(opts: {
  graphs?: number;
  malformed?: number;
  seed?: number;
  algo?: "layered" | "all";
} = {}): { exitCode: number; report: RustFuzzReport } {
  const bin = ensureRustBenchBinary();
  const args = [
    "fuzz",
    "--graphs",
    String(opts.graphs ?? 500),
    "--malformed",
    String(opts.malformed ?? 1000),
    "--seed",
    String(opts.seed ?? 20261207),
    "--algo",
    opts.algo ?? "layered",
  ];

  const proc = spawnSync(bin, args, {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });

  const stdout = (proc.stdout ?? "").trim();
  if (!stdout) {
    throw new Error(`orthel-bench-rs fuzz produced empty stdout. stderr: ${proc.stderr}`);
  }
  const report = JSON.parse(stdout) as RustFuzzReport;
  return { exitCode: proc.status ?? 1, report };
}
