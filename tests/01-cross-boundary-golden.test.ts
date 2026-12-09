import { describe, expect, it } from "vitest";
import type { OrthelGraph, OrthelOptions, OrthelResult } from "orthel";
import { buildFullCorpus } from "../src/corpus/topologies.js";
import { loadOrthelModules } from "../src/engines/orthel-loader.js";
import { runNativeRustBatch } from "../src/engines/orthel-native.js";
import { createRawWasmHarness } from "../src/engines/orthel-wasm.js";
import { GATES } from "../src/config/gates.config.js";

function assertResultsClose(a: OrthelResult, b: OrthelResult, label: string, tol = 1e-3): void {
  expect(a.width, `${label}: width`).toBeCloseTo(b.width, 3);
  expect(a.height, `${label}: height`).toBeCloseTo(b.height, 3);
  expect(a.nodes.length, `${label}: nodes.length`).toBe(b.nodes.length);
  expect(a.ports.length, `${label}: ports.length`).toBe(b.ports.length);
  expect(a.edges.length, `${label}: edges.length`).toBe(b.edges.length);
  expect(a.groups.length, `${label}: groups.length`).toBe(b.groups.length);
  expect(a.metrics.layerCount, `${label}: layerCount`).toBe(b.metrics.layerCount);
  expect(a.metrics.reversedEdges, `${label}: reversedEdges`).toBe(b.metrics.reversedEdges);
  expect(a.metrics.crossings, `${label}: crossings`).toBe(b.metrics.crossings);

  for (let i = 0; i < a.nodes.length; i++) {
    const na = a.nodes[i]!;
    const nb = b.nodes[i]!;
    expect(na.id, `${label}: node[${i}].id`).toBe(nb.id);
    expect(na.layer, `${label}: node[${i}].layer`).toBe(nb.layer);
    expect(na.order, `${label}: node[${i}].order`).toBe(nb.order);
    expect(Math.abs(na.x - nb.x), `${label}: node[${i}].x`).toBeLessThanOrEqual(tol);
    expect(Math.abs(na.y - nb.y), `${label}: node[${i}].y`).toBeLessThanOrEqual(tol);
  }

  for (let i = 0; i < a.ports.length; i++) {
    const pa = a.ports[i]!;
    const pb = b.ports[i]!;
    expect(pa.id, `${label}: port[${i}].id`).toBe(pb.id);
    expect(pa.side, `${label}: port[${i}].side`).toBe(pb.side);
    expect(Math.abs(pa.x - pb.x), `${label}: port[${i}].x`).toBeLessThanOrEqual(tol);
    expect(Math.abs(pa.y - pb.y), `${label}: port[${i}].y`).toBeLessThanOrEqual(tol);
  }

  for (let i = 0; i < a.edges.length; i++) {
    const ea = a.edges[i]!;
    const eb = b.edges[i]!;
    expect(ea.id, `${label}: edge[${i}].id`).toBe(eb.id);
    expect(ea.wasReversed, `${label}: edge[${i}].wasReversed`).toBe(eb.wasReversed);
    expect(ea.points.length, `${label}: edge[${i}].points.length`).toBe(eb.points.length);
    for (let p = 0; p < ea.points.length; p++) {
      expect(
        Math.abs(ea.points[p]!.x - eb.points[p]!.x),
        `${label}: edge[${i}].pt[${p}].x`,
      ).toBeLessThanOrEqual(tol);
      expect(
        Math.abs(ea.points[p]!.y - eb.points[p]!.y),
        `${label}: edge[${i}].pt[${p}].y`,
      ).toBeLessThanOrEqual(tol);
    }
  }
}

describe("01. Cross-Boundary Golden Parity (TS codec <-> Rust orthel-abi <-> WASM)", () => {
  it("achieves 100% byte-for-byte OTHL v1 request codec parity and Native Rust vs WASM output parity across the full corpus", async () => {
    const mods = await loadOrthelModules();
    const wasm = await createRawWasmHarness();
    const corpus = buildFullCorpus();

    const encodedFrames: Uint8Array[] = corpus.map((c) => {
      const t = mods.elkCompat.fromElkGraph(c.elkGraph);
      return mods.orthel.encodeRequest(t.graph, t.options);
    });

    // Execute entire corpus natively in Rust via a single batch call
    const nativeResults = runNativeRustBatch(encodedFrames);
    expect(nativeResults.length).toBe(corpus.length);

    let exactByteMatches = 0;

    for (let i = 0; i < corpus.length; i++) {
      const c = corpus[i]!;
      const reqBytes = encodedFrames[i]!;
      const nat = nativeResults[i]!;

      // 1. TS encodeRequest <-> Rust decode_request + encode_request byte-for-byte match
      expect(nat.status, `[${c.id}] native Rust layout error: ${nat.errorText ?? ""}`).toBe(0);
      expect(nat.codecExact, `[${c.id}] OTHL v1 request bytes mismatch between TS and Rust`).toBe(
        true,
      );

      // 2. Run the exact same OTHL v1 request bytes through orthel.wasm
      const wasmRun = wasm.runEncoded(reqBytes);
      expect(wasmRun.status, `[${c.id}] WASM status`).toBe(0);

      if (Buffer.compare(Buffer.from(nat.payload), Buffer.from(wasmRun.respBytes)) === 0) {
        exactByteMatches++;
      }

      // 3. Decode both response buffers and assert strict numerical & structural parity
      const natDecoded = mods.orthel.decodeResponse(nat.payload);
      const wasmDecoded = mods.orthel.decodeResponse(wasmRun.respBytes);
      assertResultsClose(natDecoded, wasmDecoded, c.id, GATES.crossBoundary.maxFloatTolerance);
    }

    // Report exact byte-match ratio (expected 100% or near-100% on deterministic IEEE-754)
    expect(exactByteMatches).toBeGreaterThanOrEqual(Math.floor(corpus.length * GATES.crossBoundary.minExactByteMatchRatio));
  });

  it("maintains exact TS <-> Rust <-> WASM parity for PreviousLayout, nested groups, fixedPosition ports, and labels", async () => {
    const mods = await loadOrthelModules();
    const wasm = await createRawWasmHarness();

    const richGraph: OrthelGraph = {
      nodes: [
        { id: 10, width: 150, height: 60, groupId: 2, portConstraint: "fixedPosition", layerHint: 0 },
        { id: 20, width: 170, height: 70, groupId: 2, portConstraint: "fixedOrder" },
        { id: 30, width: 140, height: 50, groupId: 1, portConstraint: "fixedSide" },
        { id: 40, width: 160, height: 52, portConstraint: "free" },
      ],
      ports: [
        { id: 100, nodeIndex: 0, side: "east", order: 0, offsetX: 150, offsetY: 18 },
        { id: 101, nodeIndex: 0, side: "east", order: 1, offsetX: 150, offsetY: 44 },
        { id: 102, nodeIndex: 1, side: "west", order: 0 },
        { id: 103, nodeIndex: 2, side: "west", order: 0 },
      ],
      edges: [
        { id: 500, sourceNode: 0, sourcePort: 0, targetNode: 1, targetPort: 2, labelWidth: 72, labelHeight: 18 },
        { id: 501, sourceNode: 0, sourcePort: 1, targetNode: 2, targetPort: 3, labelWidth: 64, labelHeight: 16 },
        { id: 502, sourceNode: 1, targetNode: 3 },
        { id: 503, sourceNode: 2, targetNode: 3 },
      ],
      groups: [
        { id: 1 },
        { id: 2, parentGroup: 1 },
      ],
      previousLayout: {
        nodes: [
          { nodeId: 10, x: 24, y: 24, layer: 0, order: 0 },
          { nodeId: 20, x: 240, y: 24, layer: 1, order: 0 },
          { nodeId: 30, x: 240, y: 140, layer: 1, order: 1 },
        ],
      },
    };

    const optionsList: OrthelOptions[] = [
      { direction: "right", placementStrategy: "balanced", stabilityWeight: 0.75 },
      { direction: "down", placementStrategy: "compact", stabilityWeight: 0.5, crossingSweeps: 10 },
      { direction: "left", nodeSpacing: 20, layerSpacing: 48, edgeSpacing: 8, padding: 16, groupPadding: 16 },
      { direction: "up", stabilityWeight: 1.0 },
    ];

    const frames = optionsList.map((opts) => mods.orthel.encodeRequest(richGraph, opts));
    const nativeResults = runNativeRustBatch(frames);

    for (let i = 0; i < frames.length; i++) {
      const nat = nativeResults[i]!;
      expect(nat.status).toBe(0);
      expect(nat.codecExact).toBe(true);

      const wasmRun = wasm.runEncoded(frames[i]!);
      expect(wasmRun.status).toBe(0);
      const natDec = mods.orthel.decodeResponse(nat.payload);
      const wasmDec = mods.orthel.decodeResponse(wasmRun.respBytes);
      assertResultsClose(natDec, wasmDec, `rich-opts-${i}`, GATES.crossBoundary.maxFloatTolerance);
    }
  });
});
