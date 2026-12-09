import type { BenchmarkCase } from "../../types.js";
import { node, edge, port, root } from "../builders.js";
import { makeRandomDag } from "../generators.js";

export function buildPortCases(): BenchmarkCase[] {
  const cases: BenchmarkCase[] = [];

  cases.push(
    {
      id: "ports-fixed-order-bus",
      title: "Fixed-Order 4-Lane Parallel Bus",
      category: "fixed-ports",
      description: "Four ordered East ports wired straight to four ordered West ports.",
      elkGraph: root(
        "ports-fixed-order-bus",
        [
          node("tx", 160, 140, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [
              port("tx_0", "EAST", 0),
              port("tx_1", "EAST", 1),
              port("tx_2", "EAST", 2),
              port("tx_3", "EAST", 3),
            ],
          }),
          node("rx", 160, 140, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            // ELK clockwise spec: WEST port.index increases bottom->top (3 = top, 0 = bottom)
            ports: [
              port("rx_0", "WEST", 3),
              port("rx_1", "WEST", 2),
              port("rx_2", "WEST", 1),
              port("rx_3", "WEST", 0),
            ],
          }),
        ],
        [
          edge("b0", "tx_0", "rx_0"),
          edge("b1", "tx_1", "rx_1"),
          edge("b2", "tx_2", "rx_2"),
          edge("b3", "tx_3", "rx_3"),
        ],
      ),
      tags: ["ports", "fixed-order"],
    },
    {
      id: "ports-crossed-swizzle",
      title: "Fixed-Order Crossed Bus Swizzle (0->3, 1->2, 2->1, 3->0)",
      category: "fixed-ports",
      description: "Reversed port wiring forcing orthogonal channel lane separation.",
      elkGraph: root(
        "ports-crossed-swizzle",
        [
          node("src", 160, 140, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [0, 1, 2, 3].map((i) => port(`s_${i}`, "EAST", i)),
          }),
          node("dst", 160, 140, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            // ELK clockwise spec: WEST port.index 3 = top (d_0) .. 0 = bottom (d_3)
            ports: [0, 1, 2, 3].map((i) => port(`d_${i}`, "WEST", 3 - i)),
          }),
        ],
        [
          edge("x0", "s_0", "d_3"),
          edge("x1", "s_1", "d_2"),
          edge("x2", "s_2", "d_1"),
          edge("x3", "s_3", "d_0"),
        ],
      ),
      tags: ["ports", "fixed-order", "crossings"],
    },
    {
      id: "ports-all-four-sides",
      title: "All-4-Sides Ports (N/E/S/W Routing)",
      category: "fixed-ports",
      description: "Central hub with explicit NORTH, EAST, SOUTH, and WEST ports connected to surrounding nodes.",
      elkGraph: root(
        "ports-all-four-sides",
        [
          node("left", 130, 52, {
            layoutOptions: { "elk.portConstraints": "FIXED_SIDE" },
            ports: [port("l_e", "EAST", 0)],
          }),
          node("hub", 180, 110, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [
              port("h_w", "WEST", 0),
              port("h_n", "NORTH", 0),
              port("h_e", "EAST", 0),
              port("h_s", "SOUTH", 0),
            ],
          }),
          node("top", 130, 52, {
            layoutOptions: { "elk.portConstraints": "FIXED_SIDE" },
            ports: [port("t_s", "SOUTH", 0)],
          }),
          node("right", 130, 52, {
            layoutOptions: { "elk.portConstraints": "FIXED_SIDE" },
            ports: [port("r_w", "WEST", 0)],
          }),
          node("bottom", 130, 52, {
            layoutOptions: { "elk.portConstraints": "FIXED_SIDE" },
            ports: [port("b_n", "NORTH", 0)],
          }),
        ],
        [
          edge("e_w", "l_e", "h_w"),
          edge("e_n", "h_n", "t_s"),
          edge("e_e", "h_e", "r_w"),
          edge("e_s", "h_s", "b_n"),
        ],
      ),
      tags: ["ports", "four-sides"],
    },
    {
      id: "ports-fixed-position",
      title: "Fixed-Position Explicit Offset Ports",
      category: "fixed-ports",
      description: "Nodes using FIXED_POS with explicit (x, y) anchor coordinates.",
      elkGraph: root(
        "ports-fixed-position",
        [
          node("a", 160, 120, {
            layoutOptions: { "elk.portConstraints": "FIXED_POS" },
            ports: [
              port("a_p0", "EAST", 0, { x: 160, y: 20 }),
              port("a_p1", "EAST", 1, { x: 160, y: 100 }),
            ],
          }),
          node("b", 160, 120, {
            layoutOptions: { "elk.portConstraints": "FIXED_POS" },
            ports: [
              port("b_p0", "WEST", 0, { x: 0, y: 30 }),
              port("b_p1", "WEST", 1, { x: 0, y: 90 }),
            ],
          }),
        ],
        [edge("e0", "a_p0", "b_p0"), edge("e1", "a_p1", "b_p1")],
      ),
      tags: ["ports", "fixed-pos"],
    },
    {
      id: "ports-dense-10port-router",
      title: "Dense 10-Port Mux / Demux Network",
      category: "fixed-ports",
      description: "10-port switch node fanning out to 5 dual-port consumers.",
      elkGraph: root(
        "ports-dense-10port-router",
        [
          node("mux", 180, 260, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: Array.from({ length: 10 }, (_, i) => port(`m_${i}`, "EAST", i)),
          }),
          ...Array.from({ length: 5 }, (_, i) =>
            node(`sink_${i}`, 150, 68, {
              layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
              ports: [port(`sk_${i}_0`, "WEST", 0), port(`sk_${i}_1`, "WEST", 1)],
            }),
          ),
        ],
        Array.from({ length: 10 }, (_, i) =>
          edge(`ew_${i}`, `m_${i}`, `sk_${Math.floor(i / 2)}_${i % 2}`),
        ),
      ),
      tags: ["ports", "dense"],
    },
    makeRandomDag("ports-random-dag-18", "Random Port-Constrained DAG (n=18)", "fixed-ports", 18, 1.8, 3001, {
      withPorts: true,
    }),
  );

  return cases;
}
