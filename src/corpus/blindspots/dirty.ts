import type { BenchmarkCase } from "../../types.js";
import { node as nd, edge as ed, port as pt, root as rt } from "../builders.js";

export function buildDirtyBoundaryCases(): BenchmarkCase[] {
  const cases: BenchmarkCase[] = [];

  cases.push(
    {
      id: "dirty-tiny-1x1-nodes",
      title: "Micro 1x1 & 4x4 Nodes Mixed With Large Cards",
      category: "dirty-boundary",
      description: "Extreme size disparity: 1x1 junction dots and 4x4 pins wired to 240x96 cards.",
      elkGraph: rt(
        "dirty-tiny-1x1-nodes",
        [
          nd("big_a", 240, 96),
          nd("dot_1", 1, 1),
          nd("pin_4", 4, 4),
          nd("dot_2", 1, 1),
          nd("big_b", 240, 96),
        ],
        [
          ed("e0", "big_a", "dot_1"),
          ed("e1", "big_a", "pin_4"),
          ed("e2", "dot_1", "dot_2"),
          ed("e3", "pin_4", "big_b"),
          ed("e4", "dot_2", "big_b"),
        ],
      ),
      tags: ["dirty", "tiny-nodes"],
    },
    {
      id: "dirty-fractional-floats",
      title: "Sub-Pixel Fractional DOM Float Dimensions",
      category: "dirty-boundary",
      description: "Realistic unrounded getBoundingClientRect() float dimensions (e.g. 143.73x51.29) and fractional spacing.",
      elkGraph: rt(
        "dirty-fractional-floats",
        [
          nd("f0", 143.73, 51.29),
          nd("f1", 97.11, 38.87),
          nd("f2", 211.49, 63.17),
          nd("f3", 128.64, 47.93),
          nd("f4", 166.08, 54.41),
        ],
        [
          ed("e0", "f0", "f1"),
          ed("e1", "f0", "f2"),
          ed("e2", "f1", "f3"),
          ed("e3", "f2", "f3"),
          ed("e4", "f3", "f4"),
        ],
        {
          "elk.spacing.nodeNode": 27.5,
          "elk.layered.spacing.nodeNodeBetweenLayers": 58.25,
          "elk.spacing.edgeEdge": 9.75,
        },
      ),
      tags: ["dirty", "floats"],
    },
    {
      id: "dirty-mixed-bidirectional-parallel",
      title: "Mixed Bidirectional Parallel Multi-Edges + Self-Loops",
      category: "dirty-boundary",
      description: "Three parallel A->B edges, three parallel B->A edges, plus self-loops on both A and B.",
      elkGraph: rt(
        "dirty-mixed-bidirectional-parallel",
        [nd("alpha", 150, 72), nd("beta", 150, 72)],
        [
          ed("ab0", "alpha", "beta"),
          ed("ab1", "alpha", "beta"),
          ed("ab2", "alpha", "beta"),
          ed("ba0", "beta", "alpha"),
          ed("ba1", "beta", "alpha"),
          ed("ba2", "beta", "alpha"),
          ed("aa0", "alpha", "alpha"),
          ed("bb0", "beta", "beta"),
        ],
      ),
      tags: ["dirty", "cyclic", "multi-edge", "self-loop"],
    },
    {
      id: "dirty-unused-orphan-ports",
      title: "Nodes With Mostly Unconnected / Orphan Ports",
      category: "dirty-boundary",
      description: "Nodes declaring 6 ports each where only 1–2 ports have edges connected.",
      elkGraph: rt(
        "dirty-unused-orphan-ports",
        [
          nd("n0", 160, 120, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [
              pt("n0_p0", "WEST", 0),
              pt("n0_p1", "NORTH", 0),
              pt("n0_p2", "EAST", 0),
              pt("n0_p3", "EAST", 1),
              pt("n0_p4", "EAST", 2),
              pt("n0_p5", "SOUTH", 0),
            ],
          }),
          nd("n1", 160, 120, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [
              pt("n1_p0", "WEST", 0),
              pt("n1_p1", "WEST", 1),
              pt("n1_p2", "WEST", 2),
              pt("n1_p3", "EAST", 0),
              pt("n1_p4", "NORTH", 0),
              pt("n1_p5", "SOUTH", 0),
            ],
          }),
        ],
        [ed("only_edge", "n0_p3", "n1_p1")],
      ),
      tags: ["dirty", "ports"],
    },
  );

  return cases;
}
