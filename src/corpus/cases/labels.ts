import type { BenchmarkCase } from "../../types.js";
import { node, edge, root } from "../builders.js";
import { makeRandomDag } from "../generators.js";

export function buildLabelCases(): BenchmarkCase[] {
  const cases: BenchmarkCase[] = [];

  cases.push(
    {
      id: "labels-branching-conditions",
      title: "Conditional Decision Graph With Edge Labels",
      category: "edge-labels",
      description: "Decision diamond with short and verbose branch labels.",
      elkGraph: root(
        "labels-branching-conditions",
        [
          node("classify", 160, 52),
          node("fast_path", 150, 48),
          node("human_review", 170, 48),
          node("reject", 140, 48),
          node("archive", 140, 48),
        ],
        [
          edge("e0", "classify", "fast_path", { text: "score >= 0.9", width: 88, height: 18 }),
          edge("e1", "classify", "human_review", { text: "0.5 <= score < 0.9", width: 124, height: 18 }),
          edge("e2", "classify", "reject", { text: "score < 0.5", width: 78, height: 18 }),
          edge("e3", "fast_path", "archive", { text: "approved", width: 64, height: 18 }),
          edge("e4", "human_review", "archive", { text: "reviewed_ok", width: 84, height: 18 }),
        ],
      ),
      tags: ["labels", "dag"],
    },
    makeRandomDag("labels-random-16", "Random Labeled DAG (n=16)", "edge-labels", 16, 1.7, 5001, {
      withLabels: true,
    }),
  );

  return cases;
}
