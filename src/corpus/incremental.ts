import type { ElkCompatEdge, ElkCompatNode } from "@orthel/elk-compat";
import type { IncrementalScenario, IncrementalStep } from "../types.js";

function baseRoot(
  id: string,
  children: ElkCompatNode[],
  edges: ElkCompatEdge[],
  direction: "RIGHT" | "DOWN" = "RIGHT",
): ElkCompatNode {
  return {
    id,
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": direction,
      "elk.spacing.nodeNode": 32,
      "elk.layered.spacing.nodeNodeBetweenLayers": 64,
      "elk.spacing.edgeEdge": 12,
    },
    children,
    edges,
  };
}

function mkNode(id: string, width = 150, height = 52): ElkCompatNode {
  return { id, width, height };
}

function mkEdge(id: string, src: string, tgt: string): ElkCompatEdge {
  return { id, sources: [src], targets: [tgt] };
}

/**
 * Scenario 1: Streaming AI Agent Workflow Construction (15 incremental steps).
 * Simulates an LLM agent dynamically emitting tool calls, branches, and joins live on canvas.
 */
function streamingAiAgentScenario(): IncrementalScenario {
  const nodes: ElkCompatNode[] = [mkNode("start", 140, 48), mkNode("planner", 160, 56)];
  const edges: ElkCompatEdge[] = [mkEdge("e0", "start", "planner")];
  const steps: IncrementalStep[] = [];

  const snap = (label: string) => {
    steps.push({
      label,
      elkGraph: baseRoot(
        `stream_step_${steps.length}`,
        nodes.map((n) => ({ ...n })),
        edges.map((e) => ({ ...e, sources: [...e.sources], targets: [...e.targets] })),
      ),
    });
  };

  snap("Init: start -> planner");

  const ops: Array<{ label: string; addNodes?: ElkCompatNode[]; addEdges?: ElkCompatEdge[] }> = [
    { label: "Add search_web", addNodes: [mkNode("search_web")], addEdges: [mkEdge("e1", "planner", "search_web")] },
    { label: "Add query_db", addNodes: [mkNode("query_db")], addEdges: [mkEdge("e2", "planner", "query_db")] },
    { label: "Add read_docs", addNodes: [mkNode("read_docs")], addEdges: [mkEdge("e3", "planner", "read_docs")] },
    {
      label: "Add synthesizer joining 3 tools",
      addNodes: [mkNode("synth", 170, 60)],
      addEdges: [
        mkEdge("e4", "search_web", "synth"),
        mkEdge("e5", "query_db", "synth"),
        mkEdge("e6", "read_docs", "synth"),
      ],
    },
    { label: "Add code_gen branch", addNodes: [mkNode("code_gen")], addEdges: [mkEdge("e7", "synth", "code_gen")] },
    { label: "Add test_runner", addNodes: [mkNode("test_runner")], addEdges: [mkEdge("e8", "code_gen", "test_runner")] },
    { label: "Add doc_writer branch", addNodes: [mkNode("doc_writer")], addEdges: [mkEdge("e9", "synth", "doc_writer")] },
    {
      label: "Add critic feedback edge",
      addNodes: [mkNode("critic", 160, 56)],
      addEdges: [
        mkEdge("e10", "test_runner", "critic"),
        mkEdge("e11", "doc_writer", "critic"),
        mkEdge("e12", "critic", "code_gen"),
      ],
    },
    { label: "Add sidecar cache_lookup", addNodes: [mkNode("cache_lookup", 140, 44)], addEdges: [mkEdge("e13", "start", "cache_lookup"), mkEdge("e14", "cache_lookup", "synth")] },
    { label: "Add security_audit", addNodes: [mkNode("sec_audit")], addEdges: [mkEdge("e15", "critic", "sec_audit")] },
    { label: "Add approval_gate", addNodes: [mkNode("approval")], addEdges: [mkEdge("e16", "sec_audit", "approval")] },
    { label: "Add deploy_preview", addNodes: [mkNode("deploy_prev")], addEdges: [mkEdge("e17", "approval", "deploy_prev")] },
    { label: "Add final_summary", addNodes: [mkNode("summary", 180, 56)], addEdges: [mkEdge("e18", "deploy_prev", "summary"), mkEdge("e19", "critic", "summary")] },
  ];

  for (const op of ops) {
    if (op.addNodes) nodes.push(...op.addNodes);
    if (op.addEdges) edges.push(...op.addEdges);
    snap(op.label);
  }

  return {
    id: "inc-streaming-ai-agent",
    title: "Streaming AI Agent Construction (14 steps)",
    description: "Incremental streaming additions of parallel tool branches, joins, and critic feedback loop.",
    steps,
  };
}

/**
 * Scenario 2: Mid-Graph Editing (Insert, Delete, Rewire, Resize) on a 10-node DAG.
 */
function midGraphEditingScenario(): IncrementalScenario {
  const steps: IncrementalStep[] = [];
  let nodes: ElkCompatNode[] = [
    mkNode("n0"),
    mkNode("n1"),
    mkNode("n2"),
    mkNode("n3"),
    mkNode("n4"),
    mkNode("n5"),
    mkNode("n6"),
    mkNode("n7"),
    mkNode("n8"),
    mkNode("n9"),
  ];
  let edges: ElkCompatEdge[] = [
    mkEdge("e0", "n0", "n1"),
    mkEdge("e1", "n0", "n2"),
    mkEdge("e2", "n0", "n3"),
    mkEdge("e3", "n1", "n4"),
    mkEdge("e4", "n2", "n4"),
    mkEdge("e5", "n2", "n5"),
    mkEdge("e6", "n3", "n5"),
    mkEdge("e7", "n3", "n6"),
    mkEdge("e8", "n4", "n7"),
    mkEdge("e9", "n5", "n7"),
    mkEdge("e10", "n5", "n8"),
    mkEdge("e11", "n6", "n8"),
    mkEdge("e12", "n7", "n9"),
    mkEdge("e13", "n8", "n9"),
  ];

  const snap = (label: string) => {
    steps.push({
      label,
      elkGraph: baseRoot(
        `edit_step_${steps.length}`,
        nodes.map((n) => ({ ...n })),
        edges.map((e) => ({ ...e, sources: [...e.sources], targets: [...e.targets] })),
      ),
    });
  };

  snap("Baseline 10-node DAG");

  // Step 1: Resize n5 taller (simulating user expanding a node inspector)
  nodes = nodes.map((n) => (n.id === "n5" ? { ...n, width: 220, height: 110 } : n));
  snap("Expand n5 (220x110)");

  // Step 2: Insert middleware node n_mid between n2 and n5
  nodes = [...nodes, mkNode("n_mid", 140, 48)];
  edges = edges.filter((e) => e.id !== "e5");
  edges.push(mkEdge("e5a", "n2", "n_mid"), mkEdge("e5b", "n_mid", "n5"));
  snap("Insert n_mid between n2 -> n5");

  // Step 3: Add skip edge n1 -> n8
  edges.push(mkEdge("e_skip", "n1", "n8"));
  snap("Add cross-layer edge n1 -> n8");

  // Step 4: Delete n6 and its edges
  nodes = nodes.filter((n) => n.id !== "n6");
  edges = edges.filter((e) => e.sources[0] !== "n6" && e.targets[0] !== "n6");
  snap("Delete n6");

  // Step 5: Re-add n6_v2 attached to n3 -> n8
  nodes = [...nodes, mkNode("n6_v2", 160, 56)];
  edges.push(mkEdge("e7_v2", "n3", "n6_v2"), mkEdge("e11_v2", "n6_v2", "n8"));
  snap("Add replacement n6_v2");

  // Step 6: Add feedback edge n8 -> n2
  edges.push(mkEdge("e_fb", "n8", "n2"));
  snap("Add feedback edge n8 -> n2");

  // Step 7: Collapse n5 back to normal size
  nodes = nodes.map((n) => (n.id === "n5" ? { ...n, width: 150, height: 52 } : n));
  snap("Collapse n5 back to 150x52");

  return {
    id: "inc-mid-graph-editing",
    title: "Mid-Graph Interactive Canvas Edits (8 steps)",
    description: "Expand node, split edge with middleware, add cross edge, delete node, replace, add cycle, collapse.",
    steps,
  };
}

/**
 * Scenario 3: Vertical (DOWN) Org-Chart / Decision-Tree Growth (8 steps).
 */
function verticalTreeGrowthScenario(): IncrementalScenario {
  const nodes: ElkCompatNode[] = [mkNode("root", 160, 48), mkNode("a"), mkNode("b")];
  const edges: ElkCompatEdge[] = [mkEdge("e0", "root", "a"), mkEdge("e1", "root", "b")];
  const steps: IncrementalStep[] = [];
  const snap = (label: string) =>
    steps.push({
      label,
      elkGraph: baseRoot(
        `vtree_${steps.length}`,
        nodes.map((n) => ({ ...n })),
        edges.map((e) => ({ ...e, sources: [...e.sources], targets: [...e.targets] })),
        "DOWN",
      ),
    });

  snap("Root + 2 children");
  const additions: Array<[string, string]> = [
    ["a", "a1"],
    ["a", "a2"],
    ["b", "b1"],
    ["b", "b2"],
    ["a1", "a1_x"],
    ["b2", "b2_x"],
    ["root", "c"],
  ];
  additions.forEach(([parent, child], idx) => {
    nodes.push(mkNode(child, 140, 44));
    edges.push(mkEdge(`et_${idx}`, parent, child));
    snap(`Attach ${child} under ${parent}`);
  });

  return {
    id: "inc-vertical-tree-growth",
    title: "Vertical Tree Incremental Growth (8 steps)",
    description: "Top-to-bottom decision tree progressively growing leaves and a new top-level sibling.",
    steps,
  };
}

/**
 * Scenario 4: Long-Horizon 50-Step Continuous Canvas Session.
 * Alternates streaming node additions, branch joins, occasional deletions, resizes,
 * and feedback-edge toggles over 50 consecutive frames to verify Mental-Map
 * stability does not degrade or drift wildly over long editing sessions.
 */
function longHorizon50StepScenario(): IncrementalScenario {
  const nodes: ElkCompatNode[] = [
    mkNode("root_in", 150, 48),
    mkNode("stage_0", 150, 48),
    mkNode("stage_1", 150, 48),
  ];
  const edges: ElkCompatEdge[] = [
    mkEdge("e_init_0", "root_in", "stage_0"),
    mkEdge("e_init_1", "root_in", "stage_1"),
  ];
  const steps: IncrementalStep[] = [];
  let eid = 10;

  const snap = (label: string) =>
    steps.push({
      label,
      elkGraph: baseRoot(
        `lh50_step_${steps.length}`,
        nodes.map((n) => ({ ...n })),
        edges.map((e) => ({ ...e, sources: [...e.sources], targets: [...e.targets] })),
      ),
    });

  snap("Step 0: Initial 3-node workflow");

  for (let s = 1; s <= 50; s++) {
    const mode = s % 5;
    if (mode === 1 || mode === 2 || mode === 3) {
      // Stream a new step attached to 1 or 2 recent nodes
      const id = `step_${s}`;
      const w = 130 + (s % 4) * 20;
      const h = 44 + (s % 3) * 10;
      const parentA = nodes[Math.max(0, nodes.length - 1 - (s % 3))]!.id;
      nodes.push(mkNode(id, w, h));
      edges.push(mkEdge(`e_${eid++}`, parentA, id));
      if (nodes.length > 5 && s % 3 === 0) {
        const parentB = nodes[Math.max(0, nodes.length - 4)]!.id;
        if (parentB !== parentA) {
          edges.push(mkEdge(`e_${eid++}`, parentB, id));
        }
      }
      snap(`Step ${s}: Stream add ${id}`);
    } else if (mode === 4) {
      // Resize an existing mid-graph node (simulating live inspector / streaming content growth)
      const targetIdx = Math.min(nodes.length - 1, Math.floor(nodes.length / 2));
      const target = nodes[targetIdx]!;
      target.height = (target.height ?? 48) === 48 ? 92 : 48;
      snap(`Step ${s}: Resize ${target.id} -> h=${target.height}`);
    } else {
      // Every 5th step: either prune an old leaf or add a feedback loop
      if (s % 10 === 0 && nodes.length > 8) {
        const victim = nodes[Math.floor(nodes.length / 3)]!.id;
        const idx = nodes.findIndex((n) => n.id === victim);
        if (idx >= 0) nodes.splice(idx, 1);
        for (let i = edges.length - 1; i >= 0; i--) {
          if (edges[i]!.sources[0] === victim || edges[i]!.targets[0] === victim) {
            edges.splice(i, 1);
          }
        }
        snap(`Step ${s}: Delete ${victim}`);
      } else {
        const src = nodes[nodes.length - 1]!.id;
        const tgt = nodes[Math.max(1, nodes.length - 4)]!.id;
        edges.push(mkEdge(`e_fb_${eid++}`, src, tgt));
        snap(`Step ${s}: Add feedback ${src} -> ${tgt}`);
      }
    }
  }

  return {
    id: "inc-long-horizon-50steps",
    title: "Long-Horizon 50-Step Interactive Session",
    description: "50 consecutive streaming additions, joins, resizes, deletions, and feedback loops testing long-term drift.",
    steps,
  };
}

/**
 * Scenario 5: Compound Group Collapse & Expand Lifecycle (6 steps).
 * Simulates collapsing a 4-node service group into a single summary box and expanding it back.
 */
function groupCollapseExpandScenario(): IncrementalScenario {
  const expanded = (): ElkCompatNode =>
    baseRoot(
      "grp_expanded",
      [
        mkNode("ingress", 130, 46),
        {
          id: "svc_group",
          layoutOptions: { "elk.padding": "[top=20,left=20,bottom=20,right=20]" },
          children: [
            mkNode("auth", 130, 44),
            mkNode("orders", 130, 44),
            mkNode("billing", 130, 44),
            mkNode("ledger", 130, 44),
          ],
          edges: [
            mkEdge("ge0", "auth", "orders"),
            mkEdge("ge1", "auth", "billing"),
            mkEdge("ge2", "orders", "ledger"),
            mkEdge("ge3", "billing", "ledger"),
          ],
        },
        mkNode("egress", 130, 46),
        mkNode("audit", 130, 46),
      ],
      [
        mkEdge("e_in", "ingress", "auth"),
        mkEdge("e_out", "ledger", "egress"),
        mkEdge("e_aud", "ingress", "audit"),
        mkEdge("e_aud2", "audit", "egress"),
      ],
    );

  const collapsed = (): ElkCompatNode =>
    baseRoot(
      "grp_collapsed",
      [
        mkNode("ingress", 130, 46),
        mkNode("svc_group", 180, 72),
        mkNode("egress", 130, 46),
        mkNode("audit", 130, 46),
      ],
      [
        mkEdge("e_in", "ingress", "svc_group"),
        mkEdge("e_out", "svc_group", "egress"),
        mkEdge("e_aud", "ingress", "audit"),
        mkEdge("e_aud2", "audit", "egress"),
      ],
    );

  const expandedWithExtra = (): ElkCompatNode => {
    const g = expanded();
    g.children!.push(mkNode("metrics", 130, 46));
    g.edges!.push(mkEdge("e_met", "egress", "metrics"));
    return g;
  };

  return {
    id: "inc-group-collapse-expand",
    title: "Compound Group Collapse / Expand Lifecycle (5 steps)",
    description: "Expand -> Collapse -> Re-expand -> Add downstream node -> Collapse again.",
    steps: [
      { label: "Initial expanded group", elkGraph: expanded() },
      { label: "Collapse svc_group to summary node", elkGraph: collapsed() },
      { label: "Re-expand svc_group", elkGraph: expanded() },
      { label: "Add downstream metrics node", elkGraph: expandedWithExtra() },
      { label: "Collapse svc_group again", elkGraph: collapsed() },
    ],
  };
}

export function buildIncrementalScenarios(): IncrementalScenario[] {
  return [
    streamingAiAgentScenario(),
    midGraphEditingScenario(),
    verticalTreeGrowthScenario(),
    longHorizon50StepScenario(),
    groupCollapseExpandScenario(),
  ];
}
