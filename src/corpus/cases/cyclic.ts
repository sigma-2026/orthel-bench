import type { BenchmarkCase } from "../../types.js";
import { node, edge, root } from "../builders.js";
import { makeRandomDag } from "../generators.js";

export function buildCyclicCases(): BenchmarkCase[] {
  const cases: BenchmarkCase[] = [];

  cases.push(
    {
      id: "cyclic-ring-5",
      title: "Pure 5-Node Directed Ring",
      category: "cyclic-feedback",
      description: "Pure cycle with zero sources and zero sinks.",
      elkGraph: root(
        "cyclic-ring-5",
        Array.from({ length: 5 }, (_, i) => node(`r${i}`, 120, 48)),
        Array.from({ length: 5 }, (_, i) => edge(`e${i}`, `r${i}`, `r${(i + 1) % 5}`)),
      ),
      tags: ["cyclic", "ring"],
    },
    {
      id: "cyclic-nested-feedback-loops",
      title: "Nested Feedback Loops (Agent Critic Loop)",
      category: "cyclic-feedback",
      description: "Inner tool-retry loop nested inside an outer planner-evaluator feedback cycle.",
      elkGraph: root(
        "cyclic-nested-feedback-loops",
        [
          node("prompt", 140, 48),
          node("plan", 150, 52),
          node("tool_call", 150, 52),
          node("validate", 150, 52),
          node("evaluate", 150, 52),
          node("respond", 140, 48),
        ],
        [
          edge("e0", "prompt", "plan"),
          edge("e1", "plan", "tool_call"),
          edge("e2", "tool_call", "validate"),
          edge("e3", "validate", "tool_call"), // inner back-edge
          edge("e4", "validate", "evaluate"),
          edge("e5", "evaluate", "plan"), // outer back-edge
          edge("e6", "evaluate", "respond"),
        ],
      ),
      tags: ["cyclic", "feedback", "ai-workflow"],
    },
    {
      id: "cyclic-scc-cluster",
      title: "Strongly Connected Clique K4 + Entry/Exit",
      category: "cyclic-feedback",
      description: "All-to-all bidirectional 4-node strongly connected component.",
      elkGraph: root(
        "cyclic-scc-cluster",
        [node("entry"), node("k0"), node("k1"), node("k2"), node("k3"), node("exit")],
        [
          edge("in0", "entry", "k0"),
          edge("out0", "k3", "exit"),
          ...[0, 1, 2, 3].flatMap((u) =>
            [0, 1, 2, 3]
              .filter((v) => u !== v)
              .map((v) => edge(`k_${u}_${v}`, `k${u}`, `k${v}`)),
          ),
        ],
      ),
      tags: ["cyclic", "scc", "dense"],
    },
    {
      id: "cyclic-state-machine",
      title: "Order Lifecycle Finite State Machine",
      category: "cyclic-feedback",
      description: "8-state FSM with cancellation, refund, retry, and dispute transitions.",
      elkGraph: root(
        "cyclic-state-machine",
        [
          node("draft", 130, 44),
          node("pending", 130, 44),
          node("paid", 130, 44),
          node("packed", 130, 44),
          node("shipped", 130, 44),
          node("delivered", 130, 44),
          node("disputed", 130, 44),
          node("refunded", 130, 44),
        ],
        [
          edge("s0", "draft", "pending"),
          edge("s1", "pending", "draft"),
          edge("s2", "pending", "paid"),
          edge("s3", "paid", "packed"),
          edge("s4", "paid", "refunded"),
          edge("s5", "packed", "shipped"),
          edge("s6", "shipped", "delivered"),
          edge("s7", "delivered", "disputed"),
          edge("s8", "disputed", "refunded"),
          edge("s9", "disputed", "delivered"),
          edge("s10", "refunded", "draft"),
        ],
      ),
      tags: ["cyclic", "fsm"],
    },
    makeRandomDag("cyclic-random-24", "Random Cyclic Graph (n=24, 6 back-edges)", "cyclic-feedback", 24, 1.8, 2001, {
      cycles: 6,
    }),
  );

  return cases;
}
