import type { ElkCompatNode } from "@orthel/elk-compat";
import type { BenchmarkCase } from "../../types.js";
import { node, edge, root } from "../builders.js";

export function buildDirectionCases(): BenchmarkCase[] {
  const cases: BenchmarkCase[] = [];

  const dirGraph = (dir: "RIGHT" | "DOWN" | "LEFT" | "UP", extraOpts: Record<string, string | number> = {}): ElkCompatNode =>
    root(
      `dir-${dir.toLowerCase()}`,
      [
        node("n0", 140, 48),
        node("n1", 150, 56),
        node("n2", 130, 44),
        node("n3", 160, 60),
        node("n4", 140, 48),
        node("n5", 140, 48),
      ],
      [
        edge("e0", "n0", "n1"),
        edge("e1", "n0", "n2"),
        edge("e2", "n1", "n3"),
        edge("e3", "n2", "n3"),
        edge("e4", "n2", "n4"),
        edge("e5", "n3", "n5"),
        edge("e6", "n4", "n5"),
      ],
      { "elk.direction": dir, ...extraOpts },
    );

  cases.push(
    {
      id: "dir-right",
      title: "Direction RIGHT (Standard)",
      category: "directions-options",
      description: "6-node DAG laid out left-to-right.",
      elkGraph: dirGraph("RIGHT"),
      tags: ["direction", "right"],
    },
    {
      id: "dir-down",
      title: "Direction DOWN (Top-to-Bottom)",
      category: "directions-options",
      description: "6-node DAG laid out top-to-bottom.",
      elkGraph: dirGraph("DOWN"),
      tags: ["direction", "down"],
    },
    {
      id: "dir-left",
      title: "Direction LEFT (Right-to-Left)",
      category: "directions-options",
      description: "6-node DAG laid out right-to-left.",
      elkGraph: dirGraph("LEFT"),
      tags: ["direction", "left"],
    },
    {
      id: "dir-up",
      title: "Direction UP (Bottom-to-Top)",
      category: "directions-options",
      description: "6-node DAG laid out bottom-to-top.",
      elkGraph: dirGraph("UP"),
      tags: ["direction", "up"],
    },
    {
      id: "opt-tight-spacing-compact",
      title: "Tight Spacing + Compact Placement",
      category: "directions-options",
      description: "nodeSpacing=12, layerSpacing=28, edgeSpacing=6, SIMPLE/compact strategy.",
      elkGraph: dirGraph("RIGHT", {
        "elk.spacing.nodeNode": 12,
        "elk.layered.spacing.nodeNodeBetweenLayers": 28,
        "elk.spacing.edgeEdge": 6,
        "elk.layered.nodePlacement.strategy": "SIMPLE",
      }),
      tags: ["options", "compact"],
    },
    {
      id: "opt-wide-spacing-balanced",
      title: "Wide Spacing + High Padding + Brandes-Kopf",
      category: "directions-options",
      description: "nodeSpacing=64, layerSpacing=120, padding=48, BRANDES_KOEPF.",
      elkGraph: dirGraph("DOWN", {
        "elk.spacing.nodeNode": 64,
        "elk.layered.spacing.nodeNodeBetweenLayers": 120,
        "elk.padding": "[top=48,left=48,bottom=48,right=48]",
        "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
        "elk.layered.thoroughness": 12,
      }),
      tags: ["options", "balanced"],
    },
  );

  return cases;
}
