import type { BenchmarkCase } from "../../types.js";
import { node, edge, root } from "../builders.js";
import { makeRandomDag, makeLadder, makeBipartite } from "../generators.js";

export function buildDagCases(): BenchmarkCase[] {
  const cases: BenchmarkCase[] = [];

  cases.push(
    {
      id: "dag-simple-diamond",
      title: "Classic Diamond DAG",
      category: "dags-diamonds",
      description: "Split-and-join diamond with asymmetric branch heights.",
      elkGraph: root(
        "dag-simple-diamond",
        [node("in"), node("top", 160, 72), node("bot", 120, 40), node("out")],
        [
          edge("e0", "in", "top"),
          edge("e1", "in", "bot"),
          edge("e2", "top", "out"),
          edge("e3", "bot", "out"),
        ],
      ),
      tags: ["dag", "diamond"],
    },
    {
      id: "dag-long-skip-edges",
      title: "Long Multi-Layer Skip Edges",
      category: "dags-diamonds",
      description: "Edges skipping 2, 4, and 6 intermediate layers to test dummy-node routing and obstacle avoidance.",
      elkGraph: root(
        "dag-long-skip-edges",
        Array.from({ length: 8 }, (_, i) => node(`s${i}`, 130, 48)),
        [
          ...Array.from({ length: 7 }, (_, i) => edge(`seq_${i}`, `s${i}`, `s${i + 1}`)),
          edge("skip_0_3", "s0", "s3"),
          edge("skip_0_5", "s0", "s5"),
          edge("skip_0_7", "s0", "s7"),
          edge("skip_1_6", "s1", "s6"),
          edge("skip_2_7", "s2", "s7"),
        ],
      ),
      tags: ["dag", "skip-edges", "routing"],
    },
    makeLadder("dag-ladder-6", 6),
    makeBipartite("dag-bipartite-k4x4", 4, 4),
    makeBipartite("dag-bipartite-k5x5", 5, 5),
    {
      id: "dag-hourglass-layers",
      title: "Hourglass 5-Layer Bottleneck DAG",
      category: "dags-diamonds",
      description: "5 -> 3 -> 1 -> 3 -> 5 hourglass topology with full inter-layer connections.",
      elkGraph: root(
        "dag-hourglass-layers",
        [
          ...Array.from({ length: 5 }, (_, i) => node(`a${i}`, 110, 40)),
          ...Array.from({ length: 3 }, (_, i) => node(`b${i}`, 110, 40)),
          node("mid", 140, 56),
          ...Array.from({ length: 3 }, (_, i) => node(`c${i}`, 110, 40)),
          ...Array.from({ length: 5 }, (_, i) => node(`d${i}`, 110, 40)),
        ],
        [
          edge("e0", "a0", "b0"),
          edge("e1", "a1", "b0"),
          edge("e2", "a1", "b1"),
          edge("e3", "a2", "b1"),
          edge("e4", "a3", "b1"),
          edge("e5", "a3", "b2"),
          edge("e6", "a4", "b2"),
          edge("e7", "b0", "mid"),
          edge("e8", "b1", "mid"),
          edge("e9", "b2", "mid"),
          edge("e10", "mid", "c0"),
          edge("e11", "mid", "c1"),
          edge("e12", "mid", "c2"),
          edge("e13", "c0", "d0"),
          edge("e14", "c0", "d1"),
          edge("e15", "c1", "d1"),
          edge("e16", "c1", "d2"),
          edge("e17", "c1", "d3"),
          edge("e18", "c2", "d3"),
          edge("e19", "c2", "d4"),
        ],
      ),
      tags: ["dag", "hourglass"],
    },
    makeRandomDag("dag-random-20", "Random Layered DAG (n=20)", "dags-diamonds", 20, 1.8, 1001),
    makeRandomDag("dag-random-40", "Random Layered DAG (n=40)", "dags-diamonds", 40, 1.7, 1002),
  );

  return cases;
}
