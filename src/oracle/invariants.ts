import type { ElkCompatNode } from "@orthel/elk-compat";
import type {
  InvariantReport,
  InvariantViolation,
  NormalizedLayout,
  NormalizedNode,
  NormalizedPoint,
} from "../types.js";
import { extractExpectedIds } from "./normalize.js";

const EPS = 0.25; // Sub-pixel tolerance (px) for f32 <-> f64 rounding

function isFiniteNum(v: number): boolean {
  return typeof v === "number" && Number.isFinite(v);
}

/**
 * Check whether an axis-aligned segment (p1 -> p2) passes strictly through
 * the interior of rectangle `box` (shrunk by `margin` so touching the boundary
 * does not trigger false positives).
 */
export function segmentIntersectsRectInterior(
  p1: NormalizedPoint,
  p2: NormalizedPoint,
  box: { x: number; y: number; width: number; height: number },
  margin = 1.0,
): boolean {
  const minX = box.x + margin;
  const maxX = box.x + box.width - margin;
  const minY = box.y + margin;
  const maxY = box.y + box.height - margin;
  if (minX >= maxX || minY >= maxY) return false;

  const isHorizontal = Math.abs(p1.y - p2.y) <= EPS;
  const isVertical = Math.abs(p1.x - p2.x) <= EPS;

  if (isHorizontal) {
    const y = (p1.y + p2.y) * 0.5;
    if (y <= minY || y >= maxY) return false;
    const segMinX = Math.min(p1.x, p2.x);
    const segMaxX = Math.max(p1.x, p2.x);
    return segMaxX > minX && segMinX < maxX;
  }

  if (isVertical) {
    const x = (p1.x + p2.x) * 0.5;
    if (x <= minX || x >= maxX) return false;
    const segMinY = Math.min(p1.y, p2.y);
    const segMaxY = Math.max(p1.y, p2.y);
    return segMaxY > minY && segMinY < maxY;
  }

  // Fallback Liang-Barsky for any diagonal segment
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  let t0 = 0;
  let t1 = 1;
  const checks: Array<[number, number]> = [
    [-dx, p1.x - minX],
    [dx, maxX - p1.x],
    [-dy, p1.y - minY],
    [dy, maxY - p1.y],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 < t1;
}

function pointNearRectBoundary(
  pt: NormalizedPoint,
  node: NormalizedNode,
  tol = 2.0,
): boolean {
  const inX = pt.x >= node.x - tol && pt.x <= node.x + node.width + tol;
  const inY = pt.y >= node.y - tol && pt.y <= node.y + node.height + tol;
  if (!inX || !inY) return false;
  const nearLeft = Math.abs(pt.x - node.x) <= tol;
  const nearRight = Math.abs(pt.x - (node.x + node.width)) <= tol;
  const nearTop = Math.abs(pt.y - node.y) <= tol;
  const nearBottom = Math.abs(pt.y - (node.y + node.height)) <= tol;
  return nearLeft || nearRight || nearTop || nearBottom;
}

/**
 * Independent Geometric & Topological Invariant Oracle.
 *
 * Verifies hard mathematical properties without consulting any external engine:
 * 1. Finite coordinates and non-negative canvas bounds
 * 2. Complete ID preservation (nodes, ports, edges)
 * 3. Zero node-node AABB overlap
 * 4. Strict 90-degree orthogonality of every edge segment
 * 5. Edge endpoint attachment to source/target node or port
 * 6. Obstacle avoidance (edge segments not crossing non-endpoint node interiors)
 * 7. Fixed-order port monotonicity along node sides
 * 8. Compound group containment of member nodes
 */
export function verifyLayoutInvariants(
  layout: NormalizedLayout,
  inputElkGraph?: ElkCompatNode,
): InvariantReport {
  const violations: InvariantViolation[] = [];

  // 1. Canvas bounds
  if (!isFiniteNum(layout.width) || !isFiniteNum(layout.height)) {
    violations.push({
      code: "NON_FINITE",
      severity: "error",
      message: `Canvas dimensions non-finite: ${layout.width}x${layout.height}`,
    });
  } else if (layout.width < -EPS || layout.height < -EPS) {
    violations.push({
      code: "NEGATIVE_BOUNDS",
      severity: "error",
      message: `Negative canvas bounds: ${layout.width}x${layout.height}`,
    });
  }

  // 2. Contract ID completeness
  if (inputElkGraph) {
    const expected = extractExpectedIds(inputElkGraph);
    const actualNodes = new Set(layout.nodes.map((n) => n.id));
    const actualPorts = new Set(layout.ports.map((p) => p.id));
    const actualEdges = new Set(layout.edges.map((e) => e.id));

    for (const nid of expected.leafNodeIds) {
      if (!actualNodes.has(nid)) {
        violations.push({
          code: "MISSING_NODE",
          severity: "error",
          message: `Missing leaf node '${nid}' in layout output`,
          entityIds: [nid],
        });
      }
    }
    for (const pid of expected.portIds) {
      if (!actualPorts.has(pid)) {
        violations.push({
          code: "MISSING_PORT",
          severity: "error",
          message: `Missing port '${pid}' in layout output`,
          entityIds: [pid],
        });
      }
    }
    for (const eid of expected.edgeIds) {
      if (!actualEdges.has(eid)) {
        violations.push({
          code: "MISSING_EDGE",
          severity: "error",
          message: `Missing edge '${eid}' in layout output`,
          entityIds: [eid],
        });
      }
    }
    const actualGroups = new Set(layout.groups.map((g) => g.id));
    for (const gid of expected.groupIds) {
      if (!actualGroups.has(gid)) {
        violations.push({
          code: "MISSING_GROUP",
          severity: "error",
          message: `Missing compound group '${gid}' in layout output`,
          entityIds: [gid],
        });
      }
    }
  }

  const nodeMap = new Map<string, NormalizedNode>();
  for (const n of layout.nodes) {
    nodeMap.set(n.id, n);
    if (!isFiniteNum(n.x) || !isFiniteNum(n.y) || !isFiniteNum(n.width) || !isFiniteNum(n.height)) {
      violations.push({
        code: "NON_FINITE",
        severity: "error",
        message: `Node '${n.id}' has non-finite geometry`,
        entityIds: [n.id],
      });
    }
  }

  const portMap = new Map(layout.ports.map((p) => [p.id, p]));
  for (const p of layout.ports) {
    if (!isFiniteNum(p.x) || !isFiniteNum(p.y)) {
      violations.push({
        code: "NON_FINITE",
        severity: "error",
        message: `Port '${p.id}' has non-finite coordinates`,
        entityIds: [p.id],
      });
    }
  }

  // 3. Pairwise zero node-node overlap
  for (let i = 0; i < layout.nodes.length; i++) {
    const a = layout.nodes[i]!;
    for (let j = i + 1; j < layout.nodes.length; j++) {
      const b = layout.nodes[j]!;
      const ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      if (ox > EPS && oy > EPS) {
        violations.push({
          code: "NODE_OVERLAP",
          severity: "error",
          message: `Nodes '${a.id}' and '${b.id}' overlap by ${ox.toFixed(1)}x${oy.toFixed(1)}px`,
          entityIds: [a.id, b.id],
        });
      }
    }
  }

  // 4, 5, 6. Edge checks: finiteness, >= 2 points, strict 90° orthogonality, endpoint attachment, obstacle avoidance
  for (const e of layout.edges) {
    if (e.points.length < 2) {
      violations.push({
        code: "EDGE_TOO_SHORT",
        severity: "error",
        message: `Edge '${e.id}' has fewer than 2 points (${e.points.length})`,
        entityIds: [e.id],
      });
      continue;
    }

    let finiteOk = true;
    for (const pt of e.points) {
      if (!isFiniteNum(pt.x) || !isFiniteNum(pt.y)) {
        finiteOk = false;
        violations.push({
          code: "NON_FINITE",
          severity: "error",
          message: `Edge '${e.id}' contains non-finite point (${pt.x}, ${pt.y})`,
          entityIds: [e.id],
        });
        break;
      }
    }
    if (!finiteOk) continue;

    // Endpoint attachment
    const startPt = e.points[0]!;
    const endPt = e.points[e.points.length - 1]!;
    const srcNode = nodeMap.get(e.sourceNodeId);
    const tgtNode = nodeMap.get(e.targetNodeId);
    const srcPort = e.sourcePortId ? portMap.get(e.sourcePortId) : undefined;
    const tgtPort = e.targetPortId ? portMap.get(e.targetPortId) : undefined;

    if (srcPort) {
      const d = Math.hypot(startPt.x - srcPort.x, startPt.y - srcPort.y);
      if (d > 4.0) {
        violations.push({
          code: "ENDPOINT_DETACHED",
          severity: "error",
          message: `Edge '${e.id}' start (${startPt.x.toFixed(1)},${startPt.y.toFixed(1)}) is ${d.toFixed(1)}px from port '${srcPort.id}'`,
          entityIds: [e.id, srcPort.id],
        });
      }
    } else if (srcNode && !pointNearRectBoundary(startPt, srcNode, 4.0)) {
      violations.push({
        code: "ENDPOINT_DETACHED",
        severity: "error",
        message: `Edge '${e.id}' start point is detached from source node '${srcNode.id}'`,
        entityIds: [e.id, srcNode.id],
      });
    }

    if (tgtPort) {
      const d = Math.hypot(endPt.x - tgtPort.x, endPt.y - tgtPort.y);
      if (d > 4.0) {
        violations.push({
          code: "ENDPOINT_DETACHED",
          severity: "error",
          message: `Edge '${e.id}' end (${endPt.x.toFixed(1)},${endPt.y.toFixed(1)}) is ${d.toFixed(1)}px from port '${tgtPort.id}'`,
          entityIds: [e.id, tgtPort.id],
        });
      }
    } else if (tgtNode && !pointNearRectBoundary(endPt, tgtNode, 4.0)) {
      violations.push({
        code: "ENDPOINT_DETACHED",
        severity: "error",
        message: `Edge '${e.id}' end point is detached from target node '${tgtNode.id}'`,
        entityIds: [e.id, tgtNode.id],
      });
    }

    // Segments: orthogonality + obstacle avoidance
    for (let s = 0; s < e.points.length - 1; s++) {
      const p1 = e.points[s]!;
      const p2 = e.points[s + 1]!;
      const dx = Math.abs(p1.x - p2.x);
      const dy = Math.abs(p1.y - p2.y);

      if (dx > EPS && dy > EPS) {
        violations.push({
          code: "NON_ORTHOGONAL_SEGMENT",
          severity: "error",
          message: `Edge '${e.id}' segment ${s} is diagonal: (${p1.x.toFixed(1)},${p1.y.toFixed(1)}) -> (${p2.x.toFixed(1)},${p2.y.toFixed(1)})`,
          entityIds: [e.id],
        });
      } else if (dx <= 1e-4 && dy <= 1e-4) {
        violations.push({
          code: "DEGENERATE_SEGMENT",
          severity: "warning",
          message: `Edge '${e.id}' segment ${s} has zero length`,
          entityIds: [e.id],
        });
      }

      // Check obstacle crossings against ALL nodes (including source/target unless
      // the endpoint itself is an interior FixedPosition anchor).
      for (const n of layout.nodes) {
        const srcInside =
          n.id === e.sourceNodeId &&
          startPt.x > n.x + 1.5 &&
          startPt.x < n.x + n.width - 1.5 &&
          startPt.y > n.y + 1.5 &&
          startPt.y < n.y + n.height - 1.5;
        const tgtInside =
          n.id === e.targetNodeId &&
          endPt.x > n.x + 1.5 &&
          endPt.x < n.x + n.width - 1.5 &&
          endPt.y > n.y + 1.5 &&
          endPt.y < n.y + n.height - 1.5;
        if (srcInside || tgtInside) continue;
        if (segmentIntersectsRectInterior(p1, p2, n, 1.5)) {
          violations.push({
            code: "EDGE_THROUGH_NODE",
            severity: "error",
            message: `Edge '${e.id}' segment ${s} crosses through interior of node '${n.id}'`,
            entityIds: [e.id, n.id],
          });
          break;
        }
      }
    }
  }

  // 7. Edge label collision checks (label vs node, label vs label)
  const labelBoxes: Array<{
    edgeId: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }> = [];
  for (const e of layout.edges) {
    if (!e.labelBox) continue;
    const lb = e.labelBox;
    if (!isFiniteNum(lb.x) || !isFiniteNum(lb.y) || !isFiniteNum(lb.width) || !isFiniteNum(lb.height)) {
      violations.push({
        code: "NON_FINITE",
        severity: "error",
        message: `Edge '${e.id}' label box has non-finite geometry`,
        entityIds: [e.id],
      });
      continue;
    }
    labelBoxes.push({ edgeId: e.id, ...lb });

    // Label vs Node AABB collision
    for (const n of layout.nodes) {
      const ox = Math.min(lb.x + lb.width, n.x + n.width) - Math.max(lb.x, n.x);
      const oy = Math.min(lb.y + lb.height, n.y + n.height) - Math.max(lb.y, n.y);
      if (ox > 1.0 && oy > 1.0) {
        violations.push({
          code: "LABEL_NODE_OVERLAP",
          severity: "warning",
          message: `Label on edge '${e.id}' overlaps node '${n.id}' by ${ox.toFixed(1)}x${oy.toFixed(1)}px`,
          entityIds: [e.id, n.id],
        });
      }
    }
  }

  // Pairwise Label vs Label collision
  for (let i = 0; i < labelBoxes.length; i++) {
    const a = labelBoxes[i]!;
    for (let j = i + 1; j < labelBoxes.length; j++) {
      const b = labelBoxes[j]!;
      const ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      if (ox > 1.0 && oy > 1.0) {
        violations.push({
          code: "LABEL_LABEL_OVERLAP",
          severity: "warning",
          message: `Labels on edges '${a.edgeId}' and '${b.edgeId}' overlap by ${ox.toFixed(1)}x${oy.toFixed(1)}px`,
          entityIds: [a.edgeId, b.edgeId],
        });
      }
    }
  }

  // 8. Port fixed-order monotonicity check along each (nodeId, side)
  if (inputElkGraph) {
    const fixedOrderNodes = new Set<string>();
    const collectConstraints = (c: ElkCompatNode): void => {
      for (const ch of c.children ?? []) {
        if (ch.children && ch.children.length > 0) {
          collectConstraints(ch);
        } else {
          const pc = String(ch.layoutOptions?.["elk.portConstraints"] ?? "").toUpperCase();
          if (pc === "FIXED_ORDER") fixedOrderNodes.add(ch.id);
        }
      }
    };
    collectConstraints(inputElkGraph);

    const byNodeSide = new Map<string, typeof layout.ports>();
    for (const p of layout.ports) {
      if (!fixedOrderNodes.has(p.nodeId) || p.order === undefined || p.side === "auto") continue;
      const key = `${p.nodeId}::${p.side}`;
      const list = byNodeSide.get(key) ?? [];
      list.push(p);
      byNodeSide.set(key, list);
    }
    for (const [key, list] of byNodeSide.entries()) {
      if (list.length < 2) continue;
      const sorted = [...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const side = sorted[0]!.side;
      // ELK clockwise perimeter spec: NORTH (x asc), EAST (y asc), SOUTH (x desc), WEST (y desc).
      const coords = sorted.map((p) => (side === "north" || side === "south" ? p.x : p.y));
      const expectDescending = side === "south" || side === "west";
      let monotonic = true;
      for (let k = 1; k < coords.length; k++) {
        if (expectDescending) {
          if (coords[k]! > coords[k - 1]! + 1.0) monotonic = false;
        } else if (coords[k]! < coords[k - 1]! - 1.0) {
          monotonic = false;
        }
      }
      if (!monotonic) {
        violations.push({
          code: "PORT_ORDER_VIOLATION",
          severity: "error",
          message: `Fixed-order ports on ${key} are out of ELK clockwise (${expectDescending ? "descending" : "ascending"}) order: [${coords.map((c) => c.toFixed(1)).join(", ")}]`,
          entityIds: sorted.map((p) => p.id),
        });
      }
    }
  }

  // 9. Compound group containment check
  const groupMap = new Map(layout.groups.map((g) => [g.id, g]));
  for (const n of layout.nodes) {
    if (!n.groupId) continue;
    const g = groupMap.get(n.groupId);
    if (!g) continue;
    if (
      n.x < g.x - 1.0 ||
      n.y < g.y - 1.0 ||
      n.x + n.width > g.x + g.width + 1.0 ||
      n.y + n.height > g.y + g.height + 1.0
    ) {
      violations.push({
        code: "GROUP_CONTAINMENT_VIOLATION",
        severity: "error",
        message: `Node '${n.id}' extends outside its parent group '${g.id}'`,
        entityIds: [n.id, g.id],
      });
    }
  }

  const errorCount = violations.filter((v) => v.severity === "error").length;
  const warningCount = violations.filter((v) => v.severity === "warning").length;

  return {
    passed: errorCount === 0,
    errorCount,
    warningCount,
    violations,
  };
}
