import type { ElkCompatEdge, ElkCompatNode } from "@orthel/elk-compat";
import type { PortSide } from "orthel";
import type {
  NormalizedEdge,
  NormalizedGroup,
  NormalizedLayout,
  NormalizedNode,
  NormalizedPoint,
  NormalizedPort,
} from "../types.js";

function mapSide(raw: string | number | undefined): PortSide {
  const s = String(raw ?? "").toUpperCase();
  if (s === "NORTH") return "north";
  if (s === "EAST") return "east";
  if (s === "SOUTH") return "south";
  if (s === "WEST") return "west";
  return "auto";
}

function parseOrder(raw: string | number | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const n = typeof raw === "number" ? raw : Number.parseFloat(raw);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Flatten an ELK-shaped layout result (from either black-box `elkjs` or `@orthel/elk-compat`)
 * into a unified absolute-coordinate `NormalizedLayout` for fair geometric oracle & metric evaluation.
 */
export function normalizeElkLayout(
  root: ElkCompatNode,
  engine: "orthel-wasm" | "orthel-native" | "elkjs",
  elapsedMs: number,
): NormalizedLayout {
  const nodes: NormalizedNode[] = [];
  const ports: NormalizedPort[] = [];
  const groups: NormalizedGroup[] = [];
  const rawEdges: Array<{ edge: ElkCompatEdge; offsetX: number; offsetY: number }> = [];

  const portToNode = new Map<string, string>();
  const leafNodeIds = new Set<string>();
  const containerOffsets = new Map<string, { x: number; y: number }>();
  containerOffsets.set(root.id, { x: 0, y: 0 });

  const visit = (
    container: ElkCompatNode,
    offsetX: number,
    offsetY: number,
    parentGroupId?: string,
  ): void => {
    const children = container.children ?? [];
    for (const child of children) {
      const absX = offsetX + (child.x ?? 0);
      const absY = offsetY + (child.y ?? 0);
      const isGroup = Boolean(child.children && child.children.length > 0);

      if (isGroup) {
        containerOffsets.set(child.id, { x: absX, y: absY });
        groups.push({
          id: child.id,
          x: absX,
          y: absY,
          width: child.width ?? 0,
          height: child.height ?? 0,
        });
        visit(child, absX, absY, child.id);
      } else {
        leafNodeIds.add(child.id);
        nodes.push({
          id: child.id,
          x: absX,
          y: absY,
          width: child.width ?? 0,
          height: child.height ?? 0,
          ...(parentGroupId ? { groupId: parentGroupId } : {}),
        });
        if (child.ports) {
          for (const p of child.ports) {
            portToNode.set(p.id, child.id);
            ports.push({
              id: p.id,
              nodeId: child.id,
              side: mapSide(p.layoutOptions?.["elk.port.side"]),
              order: parseOrder(p.layoutOptions?.["elk.port.index"]),
              x: absX + (p.x ?? 0),
              y: absY + (p.y ?? 0),
            });
          }
        }
      }
    }

    if (container.edges) {
      for (const e of container.edges) {
        rawEdges.push({ edge: e, offsetX, offsetY });
      }
    }
  };

  visit(root, 0, 0, undefined);

  const edges: NormalizedEdge[] = [];
  for (const { edge, offsetX, offsetY } of rawEdges) {
    // ELK JSON spec: an edge's sections/labels are relative to `edge.container` when present.
    const edgeContainer = (edge as ElkCompatEdge & { container?: string }).container;
    const resolvedOffset = edgeContainer ? containerOffsets.get(edgeContainer) : undefined;
    const ox = resolvedOffset ? resolvedOffset.x : offsetX;
    const oy = resolvedOffset ? resolvedOffset.y : offsetY;

    const srcRaw = edge.sources[0] ?? "";
    const tgtRaw = edge.targets[0] ?? "";
    const sourcePortId = portToNode.has(srcRaw) ? srcRaw : undefined;
    const targetPortId = portToNode.has(tgtRaw) ? tgtRaw : undefined;
    const sourceNodeId = sourcePortId ? portToNode.get(sourcePortId)! : srcRaw;
    const targetNodeId = targetPortId ? portToNode.get(targetPortId)! : tgtRaw;

    const points: NormalizedPoint[] = [];
    const section = edge.sections?.[0];
    if (section) {
      points.push({
        x: section.startPoint.x + ox,
        y: section.startPoint.y + oy,
      });
      if (section.bendPoints) {
        for (const bp of section.bendPoints) {
          points.push({ x: bp.x + ox, y: bp.y + oy });
        }
      }
      points.push({
        x: section.endPoint.x + ox,
        y: section.endPoint.y + oy,
      });
    }

    const lbl = edge.labels?.[0];
    const labelBox =
      lbl &&
      lbl.x !== undefined &&
      lbl.y !== undefined &&
      lbl.width !== undefined &&
      lbl.height !== undefined
        ? {
            x: lbl.x + ox,
            y: lbl.y + oy,
            width: lbl.width,
            height: lbl.height,
          }
        : undefined;

    edges.push({
      id: edge.id,
      sourceNodeId,
      ...(sourcePortId ? { sourcePortId } : {}),
      targetNodeId,
      ...(targetPortId ? { targetPortId } : {}),
      points,
      ...(labelBox ? { labelBox } : {}),
    });
  }

  return {
    engine,
    width: root.width ?? 0,
    height: root.height ?? 0,
    nodes,
    ports,
    edges,
    groups,
    elapsedMs,
  };
}

/**
 * Extract expected ID sets from an input ELK graph before layout for contract completeness checks.
 */
export function extractExpectedIds(root: ElkCompatNode): {
  leafNodeIds: Set<string>;
  portIds: Set<string>;
  edgeIds: Set<string>;
  groupIds: Set<string>;
} {
  const leafNodeIds = new Set<string>();
  const portIds = new Set<string>();
  const edgeIds = new Set<string>();
  const groupIds = new Set<string>();

  const walk = (container: ElkCompatNode): void => {
    for (const child of container.children ?? []) {
      if (child.children && child.children.length > 0) {
        groupIds.add(child.id);
        walk(child);
      } else {
        leafNodeIds.add(child.id);
        for (const p of child.ports ?? []) {
          portIds.add(p.id);
        }
      }
    }
    for (const e of container.edges ?? []) {
      edgeIds.add(e.id);
    }
  };

  walk(root);
  return { leafNodeIds, portIds, edgeIds, groupIds };
}
