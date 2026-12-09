import type { BenchmarkCase } from "../../types.js";
import { node, edge, root } from "../builders.js";
import { makeBinaryTree, makeChain } from "../generators.js";

export function buildTreeCases(): BenchmarkCase[] {
  const cases: BenchmarkCase[] = [];

  cases.push(
    makeChain("tree-chain-5", 5, "RIGHT"),
    makeChain("tree-chain-12-down", 12, "DOWN"),
    makeBinaryTree("tree-binary-depth3", 3, "DOWN"),
    makeBinaryTree("tree-binary-depth4-right", 4, "RIGHT"),
    makeBinaryTree("tree-binary-depth5", 5, "DOWN"),
    {
      id: "tree-wide-fanout-fanin",
      title: "Wide Fan-Out (1 -> 12 -> 1)",
      category: "linear-trees",
      description: "Dispatcher fanning out to 12 workers then reducing to 1 aggregator.",
      elkGraph: root(
        "tree-wide-fanout-fanin",
        [
          node("dispatch", 160, 56),
          ...Array.from({ length: 12 }, (_, i) => node(`w${i}`, 120, 36)),
          node("reduce", 160, 56),
        ],
        [
          ...Array.from({ length: 12 }, (_, i) => edge(`fo_${i}`, "dispatch", `w${i}`)),
          ...Array.from({ length: 12 }, (_, i) => edge(`fi_${i}`, `w${i}`, "reduce")),
        ],
      ),
      tags: ["tree", "fan-out", "fan-in"],
    },
    {
      id: "tree-unbalanced-org",
      title: "Unbalanced Deep Hierarchy Tree",
      category: "linear-trees",
      description: "Asymmetric tree with one shallow branch and one 7-level deep chain.",
      elkGraph: root(
        "tree-unbalanced-org",
        [
          node("root", 150, 48),
          node("shallow_a"),
          node("shallow_b"),
          ...Array.from({ length: 7 }, (_, i) => node(`deep_${i}`, 130, 42)),
          node("leaf_l"),
          node("leaf_r"),
        ],
        [
          edge("e0", "root", "shallow_a"),
          edge("e1", "root", "shallow_b"),
          edge("e2", "root", "deep_0"),
          ...Array.from({ length: 6 }, (_, i) => edge(`ed_${i}`, `deep_${i}`, `deep_${i + 1}`)),
          edge("el", "deep_6", "leaf_l"),
          edge("er", "deep_6", "leaf_r"),
        ],
        { "elk.direction": "DOWN" },
      ),
      tags: ["tree", "unbalanced"],
    },
  );

  return cases;
}
