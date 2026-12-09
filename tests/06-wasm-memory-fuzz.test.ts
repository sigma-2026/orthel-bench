import { describe, expect, it } from "vitest";
import { SeededRng } from "../src/corpus/prng.js";
import { buildFullCorpus } from "../src/corpus/topologies.js";
import { loadOrthelModules } from "../src/engines/orthel-loader.js";
import { createRawWasmHarness } from "../src/engines/orthel-wasm.js";
import { GATES } from "../src/config/gates.config.js";

describe("06. WASM Linear Memory Leak & Malformed Binary FFI Resilience", () => {
  it("exhibits zero WASM linear memory growth across 2,000 consecutive layouts", async () => {
    const mods = await loadOrthelModules();
    const wasm = await createRawWasmHarness();

    const corpus = buildFullCorpus().filter(
      (c) => c.category !== "stress-scale" && c.id !== "edge-empty",
    );
    const requests = corpus.map((c) => {
      const tr = mods.elkCompat.fromElkGraph(c.elkGraph);
      return mods.orthel.encodeRequest(tr.graph, tr.options);
    });

    // Warmup so allocator pages stabilize
    for (let i = 0; i < 80; i++) {
      wasm.runEncoded(requests[i % requests.length]!);
    }
    const pagesAfterWarmup = wasm.memoryPages();

    // Sustained 2,000-iteration workload
    for (let i = 0; i < GATES.wasmMemoryAndSecurity.testLeakIterations; i++) {
      const { respBytes } = wasm.runEncoded(requests[i % requests.length]!);
      expect(respBytes.byteLength).toBeGreaterThan(0);
    }

    const pagesFinal = wasm.memoryPages();
    expect(pagesFinal - pagesAfterWarmup).toBeLessThanOrEqual(GATES.wasmMemoryAndSecurity.maxLinearMemoryPageGrowth);
  });

  it("handles 250 malformed/truncated/OOM-header OTHL v1 buffers directly in orthel.wasm without trapping or corrupting subsequent valid calls", async () => {
    const mods = await loadOrthelModules();
    const wasm = await createRawWasmHarness();

    const validReq = mods.orthel.encodeRequest(
      {
        nodes: [
          { id: 0, width: 120, height: 48 },
          { id: 1, width: 140, height: 48 },
        ],
        edges: [{ id: 0, sourceNode: 0, targetNode: 1 }],
      },
      { direction: "right" },
    );

    const rng = new SeededRng(314159);
    let traps = 0;

    for (let i = 0; i < GATES.wasmMemoryAndSecurity.wasmMalformedCount; i++) {
      let buf: Uint8Array;
      switch (i % 6) {
        case 0:
          buf = new Uint8Array(0);
          break;
        case 1:
          buf = validReq.slice(0, i % validReq.byteLength);
          break;
        case 2: {
          // OOM bomb: u32::MAX node/edge counts in header
          buf = new Uint8Array(validReq);
          const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
          dv.setUint32(8 + (i % 4) * 4, 0xffffffff, true);
          break;
        }
        case 3: {
          // NaN / Infinity in float payload
          buf = new Uint8Array(validReq);
          const pos = Math.min(buf.byteLength - 4, 32 + (i % Math.max(1, buf.byteLength - 36)));
          new DataView(buf.buffer, buf.byteOffset, buf.byteLength).setFloat32(
            pos,
            i % 2 === 0 ? Number.NaN : Number.POSITIVE_INFINITY,
            true,
          );
          break;
        }
        case 4: {
          // Random garbage bytes
          const len = rng.int(1, 128);
          buf = new Uint8Array(len);
          for (let b = 0; b < len; b++) buf[b] = rng.int(0, 255);
          break;
        }
        default: {
          // Valid magic + bad version + random body
          buf = new Uint8Array(64);
          buf.set([0x4f, 0x54, 0x48, 0x4c], 0); // "OTHL"
          buf[4] = 99;
          for (let b = 5; b < buf.byteLength; b++) buf[b] = rng.int(0, 255);
          break;
        }
      }

      try {
        const res = wasm.runEncoded(buf);
        // Empty, truncated, OOM-header, random, and bad-version buffers must be rejected;
        // bit-mutated payloads that accidentally remain valid u32 IDs may succeed cleanly,
        // in which case the decoded output must remain valid and finite.
        if (i % 6 !== 3) {
          expect(res.status, `malformed case i=${i} (mode=${i % 6}) should fail`).not.toBe(0);
        } else if (res.status === 0) {
          const decoded = mods.orthel.decodeResponse(res.respBytes);
          expect(Number.isFinite(decoded.width)).toBe(true);
          expect(Number.isFinite(decoded.height)).toBe(true);
        }
      } catch (err) {
        if (err instanceof WebAssembly.RuntimeError) {
          traps++;
        } else {
          throw err;
        }
      }
    }

    // Explicitly verify NaN / Infinity in float geometry fields are rejected (never status === 0)
    const badFloatCases = [
      mods.orthel.encodeRequest({ nodes: [{ id: 0, width: Number.NaN, height: 48 }], edges: [] }),
      mods.orthel.encodeRequest({ nodes: [{ id: 0, width: Number.POSITIVE_INFINITY, height: 48 }], edges: [] }),
      mods.orthel.encodeRequest(
        { nodes: [{ id: 0, width: 100, height: 48 }], edges: [] },
        { nodeSpacing: Number.NaN },
      ),
    ];
    for (const badBuf of badFloatCases) {
      const res = wasm.runEncoded(badBuf);
      expect(res.status).not.toBe(0);
    }

    expect(traps).toBe(0);

    // Crucial: WASM instance must still cleanly execute a valid layout after 250 malformed attacks!
    const after = wasm.runEncoded(validReq);
    expect(after.status).toBe(0);
    const decoded = mods.orthel.decodeResponse(after.respBytes);
    expect(decoded.nodes.length).toBe(2);
    expect(decoded.edges.length).toBe(1);
  });
});
