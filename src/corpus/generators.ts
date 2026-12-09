import type { ElkCompatEdge, ElkCompatNode, ElkCompatPort } from "@orthel/elk-compat";
import type { BenchmarkCase, CorpusCategory } from "../types.js";
import { edge, node, port, root } from "./builders.js";
import { SeededRng } from "./prng.js";

/** Parametric deterministic topology generators (seeded; fully reproducible). */
export function makeRandomDag(
  id: string,
  title: string,
  category: CorpusCategory,
  nodeCount: number,
  edgeDensity: number,
  seed: number,
  opts: {
    direction?: "RIGHT" | "DOWN" | "LEFT" | "UP";
    cycles?: number;
    withPorts?: boolean;
    withLabels?: boolean;
    withGroups?: number;
    compareWithElk?: boolean;
  } = {},
): BenchmarkCase {
  const rng = new SeededRng(seed);
  const layers = Math.max(2, Math.round(Math.sqrt(nodeCount)));
  const nodesPerLayer: number[][] = Array.from({ length: layers }, () => []);
  const rawNodes: ElkCompatNode[] = [];

  for (let i = 0; i < nodeCount; i++) {
    const layer = Math.min(layers - 1, Math.floor((i * layers) / nodeCount));
    nodesPerLayer[layer]!.push(i);
    const w = rng.int(100, 200);
    const h = rng.int(40, 84);
    const ports: ElkCompatPort[] | undefined = opts.withPorts
      ? [
          port(`n${i}_in0`, "WEST", 0),
          port(`n${i}_in1`, "WEST", 1),
          port(`n${i}_out0`, "EAST", 0),
          port(`n${i}_out1`, "EAST", 1),
        ]
      : undefined;
    rawNodes.push(
      node(`n${i}`, w, h, {
        ...(ports
          ? { ports, layoutOptions: { "elk.portConstraints": "FIXED_ORDER" } }
          : {}),
      }),
    );
  }

  const edges: ElkCompatEdge[] = [];
  let eid = 0;
  const seen = new Set<string>();

  // Ensure connectivity across consecutive layers
  for (let l = 0; l < layers - 1; l++) {
    const cur = nodesPerLayer[l]!;
    const next = nodesPerLayer[l + 1]!;
    for (const u of cur) {
      const target = rng.pick(next);
      const key = `${u}->${target}`;
      if (!seen.has(key)) {
        seen.add(key);
        const src = opts.withPorts ? `n${u}_out${eid % 2}` : `n${u}`;
        const tgt = opts.withPorts ? `n${target}_in${eid % 2}` : `n${target}`;
        edges.push(
          edge(
            `e${eid++}`,
            src,
            tgt,
            opts.withLabels && rng.chance(0.3) ? { text: `edge_${eid}` } : undefined,
          ),
        );
      }
    }
  }

  // Additional forward + skip-layer edges
  const targetEdgeCount = Math.round(nodeCount * edgeDensity);
  let attempts = 0;
  while (edges.length < targetEdgeCount && attempts < targetEdgeCount * 5) {
    attempts++;
    const l1 = rng.int(0, layers - 2);
    const l2 = rng.int(l1 + 1, Math.min(layers - 1, l1 + 3));
    const u = rng.pick(nodesPerLayer[l1]!);
    const v = rng.pick(nodesPerLayer[l2]!);
    const key = `${u}->${v}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const src = opts.withPorts ? `n${u}_out${eid % 2}` : `n${u}`;
    const tgt = opts.withPorts ? `n${v}_in${eid % 2}` : `n${v}`;
    edges.push(
      edge(
        `e${eid++}`,
        src,
        tgt,
        opts.withLabels && rng.chance(0.25) ? { text: `flow_${eid}` } : undefined,
      ),
    );
  }

  // Optional feedback cycles
  for (let c = 0; c < (opts.cycles ?? 0); c++) {
    const l1 = rng.int(1, layers - 1);
    const l2 = rng.int(0, l1 - 1);
    const u = rng.pick(nodesPerLayer[l1]!);
    const v = rng.pick(nodesPerLayer[l2]!);
    const src = opts.withPorts ? `n${u}_out0` : `n${u}`;
    const tgt = opts.withPorts ? `n${v}_in0` : `n${v}`;
    edges.push(edge(`eb_${eid++}`, src, tgt));
  }

  let children: ElkCompatNode[] = rawNodes;
  if (opts.withGroups && opts.withGroups > 0) {
    const gCount = opts.withGroups;
    const buckets: ElkCompatNode[][] = Array.from({ length: gCount }, () => []);
    for (let i = 0; i < rawNodes.length; i++) {
      buckets[Math.floor((i * gCount) / rawNodes.length)]!.push(rawNodes[i]!);
    }
    children = buckets.map((bucket, idx) => ({
      id: `grp_${idx}`,
      layoutOptions: { "elk.padding": "[top=24,left=24,bottom=24,right=24]" },
      children: bucket,
    }));
  }

  return {
    id,
    title,
    category,
    description: `Seeded ${nodeCount}-node, ${edges.length}-edge graph (seed=${seed})`,
    elkGraph: root(id, children, edges, {
      "elk.direction": opts.direction ?? "RIGHT",
    }),
    tags: [
      category,
      opts.cycles ? "cyclic" : "dag",
      ...(opts.withPorts ? ["ports"] : []),
      ...(opts.withGroups ? ["groups"] : []),
      ...(opts.withLabels ? ["labels"] : []),
    ],
    compareWithElk: opts.compareWithElk ?? true,
  };
}

export function makeBinaryTree(id: string, depth: number, direction: "RIGHT" | "DOWN" = "DOWN"): BenchmarkCase {
  const children: ElkCompatNode[] = [];
  const edges: ElkCompatEdge[] = [];
  const total = (1 << depth) - 1;
  for (let i = 0; i < total; i++) {
    children.push(node(`t${i}`, 110, 44));
    const left = 2 * i + 1;
    const right = 2 * i + 2;
    if (left < total) edges.push(edge(`e_${i}_l`, `t${i}`, `t${left}`));
    if (right < total) edges.push(edge(`e_${i}_r`, `t${i}`, `t${right}`));
  }
  return {
    id,
    title: `Complete Binary Tree (depth=${depth}, n=${total})`,
    category: "linear-trees",
    description: `Balanced binary tree with ${total} nodes flowing ${direction}.`,
    elkGraph: root(id, children, edges, { "elk.direction": direction }),
    tags: ["tree", direction.toLowerCase()],
  };
}

export function makeChain(id: string, len: number, direction: "RIGHT" | "DOWN" | "LEFT" | "UP" = "RIGHT"): BenchmarkCase {
  const children = Array.from({ length: len }, (_, i) => node(`c${i}`, 120 + (i % 3) * 24, 48));
  const edges = Array.from({ length: Math.max(0, len - 1) }, (_, i) =>
    edge(`e${i}`, `c${i}`, `c${i + 1}`),
  );
  return {
    id,
    title: `Linear Chain (n=${len}, ${direction})`,
    category: "linear-trees",
    description: `Sequential ${len}-step linear pipeline flowing ${direction}.`,
    elkGraph: root(id, children, edges, { "elk.direction": direction }),
    tags: ["chain", direction.toLowerCase()],
  };
}

export function makeLadder(id: string, rungs: number): BenchmarkCase {
  const children: ElkCompatNode[] = [];
  const edges: ElkCompatEdge[] = [];
  let eid = 0;
  for (let i = 0; i < rungs; i++) {
    children.push(node(`top_${i}`, 120, 44), node(`bot_${i}`, 120, 44));
    edges.push(edge(`rung_${eid++}`, `top_${i}`, `bot_${i}`));
    if (i > 0) {
      edges.push(edge(`t_${eid++}`, `top_${i - 1}`, `top_${i}`));
      edges.push(edge(`b_${eid++}`, `bot_${i - 1}`, `bot_${i}`));
      if (i % 2 === 0) {
        edges.push(edge(`x_${eid++}`, `top_${i - 1}`, `bot_${i}`));
      }
    }
  }
  return {
    id,
    title: `Crossed Ladder Graph (${rungs} rungs)`,
    category: "dags-diamonds",
    description: `Two parallel rails with vertical rungs and alternating cross-braces.`,
    elkGraph: root(id, children, edges),
    tags: ["dag", "ladder", "crossings"],
  };
}

export function makeBipartite(id: string, leftCount: number, rightCount: number): BenchmarkCase {
  const children: ElkCompatNode[] = [];
  const edges: ElkCompatEdge[] = [];
  for (let i = 0; i < leftCount; i++) children.push(node(`L${i}`, 120, 42));
  for (let j = 0; j < rightCount; j++) children.push(node(`R${j}`, 120, 42));
  let eid = 0;
  for (let i = 0; i < leftCount; i++) {
    for (let j = 0; j < rightCount; j++) {
      edges.push(edge(`e${eid++}`, `L${i}`, `R${j}`));
    }
  }
  return {
    id,
    title: `Complete Bipartite K_${leftCount},${rightCount}`,
    category: "dags-diamonds",
    description: `Dense crossing-minimization stress graph (${leftCount * rightCount} edges).`,
    elkGraph: root(id, children, edges),
    tags: ["bipartite", "dense", "crossings"],
  };
}

export function makeLargeScaleDag(
  id: string,
  nodeCount: number,
  seed: number,
  compareWithElk: boolean,
): BenchmarkCase {
  const rng = new SeededRng(seed);
  const layers = Math.max(8, Math.round(Math.sqrt(nodeCount) * 1.4));
  const buckets: number[][] = Array.from({ length: layers }, () => []);
  const children: ElkCompatNode[] = [];

  for (let i = 0; i < nodeCount; i++) {
    const l = Math.min(layers - 1, Math.floor((i * layers) / nodeCount));
    buckets[l]!.push(i);
    children.push(node(`n${i}`, rng.int(90, 170), rng.int(34, 62)));
  }

  const edges: ElkCompatEdge[] = [];
  const seen = new Set<string>();
  let eid = 0;

  for (let l = 0; l < layers - 1; l++) {
    const cur = buckets[l]!;
    const next = buckets[l + 1]!;
    const next2 = buckets[Math.min(layers - 1, l + 2)]!;
    for (const u of cur) {
      const v1 = rng.pick(next);
      const k1 = `${u}->${v1}`;
      if (!seen.has(k1)) {
        seen.add(k1);
        edges.push(edge(`e${eid++}`, `n${u}`, `n${v1}`));
      }
      if (rng.chance(0.35)) {
        const v2 = rng.pick(next2);
        const k2 = `${u}->${v2}`;
        if (u !== v2 && !seen.has(k2)) {
          seen.add(k2);
          edges.push(edge(`e${eid++}`, `n${u}`, `n${v2}`));
        }
      }
    }
  }

  return {
    id,
    title: `Large-Scale Layered DAG (n=${nodeCount}, e=${edges.length})`,
    category: "stress-scale",
    description: `High-scale ${nodeCount}-node, ${edges.length}-edge graph stressing O(V+E) throughput, memory ceiling, and invariant stability.`,
    elkGraph: root(id, children, edges),
    tags: ["stress", "large-scale"],
    compareWithElk,
  };
}
