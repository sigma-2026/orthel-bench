import type { BenchmarkCase } from "../../types.js";
import { node as nd, edge as ed, port as pt, root as rt } from "../builders.js";

export function buildBlindPortCases(): BenchmarkCase[] {
  const cases: BenchmarkCase[] = [];

  cases.push(
    {
      id: "ports-single-port-fanout-1to8",
      title: "Single-Port 1-to-8 Hyper Fan-Out",
      category: "fixed-ports",
      description: "One single EAST handle emitting 8 edges to 8 target ports (classic React Flow Handle pattern).",
      elkGraph: rt(
        "ports-single-port-fanout-1to8",
        [
          nd("emitter", 160, 56, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [pt("em_out", "EAST", 0)],
          }),
          ...Array.from({ length: 8 }, (_, i) =>
            nd(`sub_${i}`, 130, 40, {
              layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
              ports: [pt(`sub_${i}_in`, "WEST", 0)],
            }),
          ),
        ],
        Array.from({ length: 8 }, (_, i) => ed(`fo_${i}`, "em_out", `sub_${i}_in`)),
      ),
      tags: ["ports", "fan-out", "react-flow"],
    },
    {
      id: "ports-single-port-fanin-8to1",
      title: "Single-Port 8-to-1 Hyper Fan-In",
      category: "fixed-ports",
      description: "Eight upstream nodes converging into a single WEST port on an aggregator.",
      elkGraph: rt(
        "ports-single-port-fanin-8to1",
        [
          ...Array.from({ length: 8 }, (_, i) =>
            nd(`src_${i}`, 130, 40, {
              layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
              ports: [pt(`src_${i}_out`, "EAST", 0)],
            }),
          ),
          nd("collector", 160, 56, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [pt("col_in", "WEST", 0)],
          }),
        ],
        Array.from({ length: 8 }, (_, i) => ed(`fi_${i}`, `src_${i}_out`, "col_in")),
      ),
      tags: ["ports", "fan-in", "react-flow"],
    },
    {
      id: "ports-asymmetric-20-on-short-node",
      title: "Asymmetric Dense 20-Port Side On Short Node",
      category: "fixed-ports",
      description: "1 West port vs 20 East FIXED_ORDER ports packed onto a short 64px-tall switch node.",
      elkGraph: rt(
        "ports-asymmetric-20-on-short-node",
        [
          nd("in_feed", 120, 44, {
            layoutOptions: { "elk.portConstraints": "FIXED_SIDE" },
            ports: [pt("feed_e", "EAST", 0)],
          }),
          nd("short_switch", 160, 64, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [
              pt("sw_in", "WEST", 0),
              ...Array.from({ length: 20 }, (_, i) => pt(`sw_o${i}`, "EAST", i)),
            ],
          }),
          ...Array.from({ length: 10 }, (_, i) =>
            nd(`dst_${i}`, 120, 44, {
              layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
              ports: [pt(`d_${i}_a`, "WEST", 0), pt(`d_${i}_b`, "WEST", 1)],
            }),
          ),
        ],
        [
          ed("e_feed", "feed_e", "sw_in"),
          ...Array.from({ length: 20 }, (_, i) =>
            ed(`e_sw_${i}`, `sw_o${i}`, `d_${Math.floor(i / 2)}_${i % 2 === 0 ? "a" : "b"}`),
          ),
        ],
      ),
      tags: ["ports", "dense", "asymmetric"],
    },
    {
      id: "ports-mixed-all-constraints",
      title: "Mixed Port Constraints (FREE + FIXED_SIDE + FIXED_ORDER + FIXED_POS + Portless)",
      category: "fixed-ports",
      description: "Single graph combining all 4 port constraint modes plus portless nodes.",
      elkGraph: rt(
        "ports-mixed-all-constraints",
        [
          nd("n_free", 140, 56, {
            layoutOptions: { "elk.portConstraints": "FREE" },
            ports: [pt("fp0", "EAST", 0), pt("fp1", "SOUTH", 1)],
          }),
          nd("n_side", 150, 64, {
            layoutOptions: { "elk.portConstraints": "FIXED_SIDE" },
            ports: [pt("sp_in", "WEST", 0), pt("sp_out0", "EAST", 0), pt("sp_out1", "EAST", 1)],
          }),
          nd("n_order", 150, 72, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [pt("op_in0", "WEST", 0), pt("op_in1", "WEST", 1), pt("op_out", "EAST", 0)],
          }),
          nd("n_pos", 160, 88, {
            layoutOptions: { "elk.portConstraints": "FIXED_POS" },
            ports: [
              pt("pp_in", "WEST", 0, { x: 0, y: 20 }),
              pt("pp_out", "EAST", 0, { x: 160, y: 68 }),
            ],
          }),
          nd("n_portless", 130, 48),
        ],
        [
          ed("m0", "fp0", "sp_in"),
          ed("m1", "fp1", "op_in1"),
          ed("m2", "sp_out0", "op_in0"),
          ed("m3", "sp_out1", "pp_in"),
          ed("m4", "op_out", "n_portless"),
          ed("m5", "pp_out", "n_portless"),
        ],
      ),
      tags: ["ports", "mixed-constraints"],
    },
  );

  return cases;
}
