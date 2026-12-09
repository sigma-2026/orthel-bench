import type { ElkCompatEdge, ElkCompatNode, ElkCompatPort } from "@orthel/elk-compat";

/** Shared ELK-JSON fixture builders used by every corpus module. */
export function node(
  id: string,
  width = 140,
  height = 48,
  extra?: Partial<ElkCompatNode>,
): ElkCompatNode {
  return { id, width, height, ...extra };
}

export function edge(
  id: string,
  source: string,
  target: string,
  label?: { text: string; width?: number; height?: number },
): ElkCompatEdge {
  return {
    id,
    sources: [source],
    targets: [target],
    ...(label
      ? {
          labels: [
            {
              id: `${id}_lbl`,
              text: label.text,
              width: label.width ?? Math.max(36, label.text.length * 7),
              height: label.height ?? 18,
            },
          ],
        }
      : {}),
  };
}

export function port(
  id: string,
  side: "NORTH" | "EAST" | "SOUTH" | "WEST",
  index: number,
  pos?: { x: number; y: number },
): ElkCompatPort {
  return {
    id,
    ...(pos ? { x: pos.x, y: pos.y } : {}),
    layoutOptions: {
      "elk.port.side": side,
      "elk.port.index": index,
    },
  };
}

function hasCompoundChildren(nodes: ElkCompatNode[]): boolean {
  for (const n of nodes) {
    if (n.children && n.children.length > 0) return true;
  }
  return false;
}

export function root(
  id: string,
  children: ElkCompatNode[],
  edges: ElkCompatEdge[],
  layoutOptions: Record<string, string | number> = {},
): ElkCompatNode {
  const compoundDefaults: Record<string, string | number> = hasCompoundChildren(children)
    ? { "elk.hierarchyHandling": "INCLUDE_CHILDREN" }
    : {};
  return {
    id,
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.spacing.nodeNode": 32,
      "elk.layered.spacing.nodeNodeBetweenLayers": 64,
      "elk.spacing.edgeEdge": 12,
      ...compoundDefaults,
      ...layoutOptions,
    },
    children,
    edges,
  };
}
