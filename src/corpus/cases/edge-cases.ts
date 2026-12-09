import type { BenchmarkCase } from "../../types.js";
import { node, edge, root } from "../builders.js";

export function buildEdgeCases(): BenchmarkCase[] {
  const cases: BenchmarkCase[] = [];

  cases.push(
    {
      id: "edge-empty",
      title: "Empty Graph (0 nodes)",
      category: "edge-cases",
      description: "Empty root graph with zero children and zero edges.",
      elkGraph: root("edge-empty", [], []),
      tags: ["edge-case", "empty"],
    },
    {
      id: "edge-single-node",
      title: "Single Isolated Node",
      category: "edge-cases",
      description: "One node with no edges or ports.",
      elkGraph: root("edge-single-node", [node("solo", 160, 64)], []),
      tags: ["edge-case", "single"],
    },
    {
      id: "edge-isolated-five",
      title: "Five Disconnected Isolated Nodes",
      category: "edge-cases",
      description: "Five nodes of varied sizes with zero edges.",
      elkGraph: root(
        "edge-isolated-five",
        [
          node("a", 80, 40),
          node("b", 180, 60),
          node("c", 120, 90),
          node("d", 220, 36),
          node("e", 64, 64),
        ],
        [],
      ),
      tags: ["edge-case", "disconnected"],
    },
    {
      id: "edge-disconnected-components",
      title: "Three Disconnected Subgraphs",
      category: "edge-cases",
      description: "Chain + triangle cycle + isolated node in one canvas.",
      elkGraph: root(
        "edge-disconnected-components",
        [
          node("a1"),
          node("a2"),
          node("a3"),
          node("b1"),
          node("b2"),
          node("b3"),
          node("solo", 100, 100),
        ],
        [
          edge("ea1", "a1", "a2"),
          edge("ea2", "a2", "a3"),
          edge("eb1", "b1", "b2"),
          edge("eb2", "b2", "b3"),
          edge("eb3", "b3", "b1"),
        ],
      ),
      tags: ["edge-case", "disconnected", "cyclic"],
    },
    {
      id: "edge-self-loop-single",
      title: "Single Node With Self-Loop",
      category: "edge-cases",
      description: "Node with an edge pointing back to itself.",
      elkGraph: root("edge-self-loop-single", [node("loop", 160, 56)], [edge("e0", "loop", "loop")]),
      tags: ["edge-case", "self-loop"],
    },
    {
      id: "edge-self-loop-in-chain",
      title: "Self-Loops Inside Pipeline",
      category: "edge-cases",
      description: "Retry self-loops attached to intermediate nodes in a 4-stage pipeline.",
      elkGraph: root(
        "edge-self-loop-in-chain",
        [node("start"), node("retry1"), node("retry2"), node("done")],
        [
          edge("e0", "start", "retry1"),
          edge("e1", "retry1", "retry1"),
          edge("e2", "retry1", "retry2"),
          edge("e3", "retry2", "retry2"),
          edge("e4", "retry2", "done"),
        ],
      ),
      tags: ["edge-case", "self-loop"],
    },
    {
      id: "edge-parallel-multiedge",
      title: "Parallel Multi-Edges (5 parallel edges)",
      category: "edge-cases",
      description: "Five distinct parallel edges between the same pair of nodes.",
      elkGraph: root(
        "edge-parallel-multiedge",
        [node("src", 150, 90), node("dst", 150, 90)],
        [
          edge("p0", "src", "dst"),
          edge("p1", "src", "dst"),
          edge("p2", "src", "dst"),
          edge("p3", "src", "dst"),
          edge("p4", "src", "dst"),
        ],
      ),
      tags: ["edge-case", "multi-edge"],
    },
    {
      id: "edge-bidirectional-pair",
      title: "Bidirectional 2-Node Exchange",
      category: "edge-cases",
      description: "Two nodes connected in both directions (2-cycle).",
      elkGraph: root(
        "edge-bidirectional-pair",
        [node("client", 140, 56), node("server", 140, 56)],
        [edge("req", "client", "server"), edge("res", "server", "client")],
      ),
      tags: ["edge-case", "cyclic"],
    },
    {
      id: "edge-extreme-aspect-ratios",
      title: "Extreme Node Aspect Ratios",
      category: "edge-cases",
      description: "Mix of ultra-wide banner nodes (520x24) and ultra-tall pillar nodes (28x320).",
      elkGraph: root(
        "edge-extreme-aspect-ratios",
        [
          node("wide1", 520, 24),
          node("tall1", 28, 320),
          node("tiny", 16, 16),
          node("normal", 140, 52),
          node("wide2", 440, 28),
        ],
        [
          edge("e0", "wide1", "tall1"),
          edge("e1", "wide1", "tiny"),
          edge("e2", "tall1", "normal"),
          edge("e3", "tiny", "normal"),
          edge("e4", "normal", "wide2"),
        ],
      ),
      tags: ["edge-case", "geometry"],
    },
  );

  return cases;
}
