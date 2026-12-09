import type {
  InvariantReport,
  NormalizedLayout,
  NormalizedPoint,
  QualityMetrics,
  StepChurnMetrics,
} from "../types.js";

const EPS = 0.25;

interface Segment {
  edgeIdx: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function orientation(a: NormalizedPoint, b: NormalizedPoint, c: NormalizedPoint): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

/**
 * Check if two segments from DIFFERENT edges properly cross in their interiors
 * (shared endpoints at the same node/port do not count as a crossing).
 */
function segmentsCross(a: Segment, b: Segment): boolean {
  const aMinX = Math.min(a.x1, a.x2);
  const aMaxX = Math.max(a.x1, a.x2);
  const bMinX = Math.min(b.x1, b.x2);
  const bMaxX = Math.max(b.x1, b.x2);
  if (aMaxX < bMinX - EPS || bMaxX < aMinX - EPS) return false;

  const aMinY = Math.min(a.y1, a.y2);
  const aMaxY = Math.max(a.y1, a.y2);
  const bMinY = Math.min(b.y1, b.y2);
  const bMaxY = Math.max(b.y1, b.y2);
  if (aMaxY < bMinY - EPS || bMaxY < aMinY - EPS) return false;

  // Fast path for perpendicular orthogonal segments
  const aHoriz = Math.abs(a.y1 - a.y2) <= EPS;
  const aVert = Math.abs(a.x1 - a.x2) <= EPS;
  const bHoriz = Math.abs(b.y1 - b.y2) <= EPS;
  const bVert = Math.abs(b.x1 - b.x2) <= EPS;

  if (aHoriz && bVert) {
    const x = (b.x1 + b.x2) * 0.5;
    const y = (a.y1 + a.y2) * 0.5;
    return x > aMinX + EPS && x < aMaxX - EPS && y > bMinY + EPS && y < bMaxY - EPS;
  }
  if (aVert && bHoriz) {
    const x = (a.x1 + a.x2) * 0.5;
    const y = (b.y1 + b.y2) * 0.5;
    return x > bMinX + EPS && x < bMaxX - EPS && y > aMinY + EPS && y < aMaxY - EPS;
  }
  if ((aHoriz && bHoriz) || (aVert && bVert)) {
    return false;
  }

  // General strict intersection
  const p1 = { x: a.x1, y: a.y1 };
  const p2 = { x: a.x2, y: a.y2 };
  const p3 = { x: b.x1, y: b.y1 };
  const p4 = { x: b.x2, y: b.y2 };
  const o1 = orientation(p1, p2, p3);
  const o2 = orientation(p1, p2, p4);
  const o3 = orientation(p3, p4, p1);
  const o4 = orientation(p3, p4, p2);
  return o1 * o2 < -1e-6 && o3 * o4 < -1e-6;
}

/**
 * Count actual 90-degree (or directional) bends along a polyline, ignoring collinear points.
 */
function countBends(points: NormalizedPoint[]): number {
  if (points.length < 3) return 0;
  let bends = 0;
  let prevDir: "E" | "W" | "N" | "S" | "D" | null = null;
  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const rx = p2.x - p1.x;
    const ry = p2.y - p1.y;
    const dx = Math.abs(rx);
    const dy = Math.abs(ry);
    if (dx <= 1e-4 && dy <= 1e-4) continue;
    const dir: "E" | "W" | "N" | "S" | "D" =
      dy <= EPS ? (rx >= 0 ? "E" : "W") : dx <= EPS ? (ry >= 0 ? "S" : "N") : "D";
    if (prevDir !== null && (dir !== prevDir || dir === "D")) {
      const isUTurn =
        (prevDir === "E" && dir === "W") ||
        (prevDir === "W" && dir === "E") ||
        (prevDir === "N" && dir === "S") ||
        (prevDir === "S" && dir === "N");
      bends += isUTurn ? 2 : 1;
    }
    prevDir = dir;
  }
  return bends;
}

export function computeQualityMetrics(
  layout: NormalizedLayout,
  invariants?: InvariantReport,
): QualityMetrics {
  const segments: Segment[] = [];
  let totalEdgeLength = 0;
  let totalBends = 0;
  let maxBendsPerEdge = 0;

  for (let ei = 0; ei < layout.edges.length; ei++) {
    const e = layout.edges[ei]!;
    const bends = countBends(e.points);
    totalBends += bends;
    if (bends > maxBendsPerEdge) maxBendsPerEdge = bends;

    for (let s = 0; s < e.points.length - 1; s++) {
      const p1 = e.points[s]!;
      const p2 = e.points[s + 1]!;
      const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      totalEdgeLength += len;
      if (len > EPS) {
        segments.push({ edgeIdx: ei, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
      }
    }
  }

  // Sweep-sorted exact segment crossing count across distinct edges (avoids O(S^2) on large graphs)
  const sortedSegs = segments
    .map((s) => ({ seg: s, minX: Math.min(s.x1, s.x2), maxX: Math.max(s.x1, s.x2) }))
    .sort((a, b) => a.minX - b.minX);
  let edgeCrossings = 0;
  for (let i = 0; i < sortedSegs.length; i++) {
    const a = sortedSegs[i]!;
    const limitX = a.maxX + EPS;
    for (let j = i + 1; j < sortedSegs.length; j++) {
      const b = sortedSegs[j]!;
      if (b.minX > limitX) break;
      if (a.seg.edgeIdx === b.seg.edgeIdx) continue;
      if (segmentsCross(a.seg, b.seg)) edgeCrossings++;
    }
  }

  // Compute tight bounding box if root width/height is missing or 0
  let width = layout.width;
  let height = layout.height;
  if ((width <= 0 || height <= 0) && layout.nodes.length > 0) {
    let maxX = 0;
    let maxY = 0;
    for (const n of layout.nodes) {
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    }
    width = Math.max(width, maxX);
    height = Math.max(height, maxY);
  }

  const area = Math.max(0, width * height);
  const aspectRatio =
    width > 0 && height > 0 ? Math.max(width / height, height / width) : 1;

  let totalNodeArea = 0;
  for (const n of layout.nodes) {
    totalNodeArea += Math.max(0, n.width * n.height);
  }
  const nodeAreaUtilization = area > 0 ? totalNodeArea / area : 0;

  const nodeOverlapCount =
    invariants?.violations.filter((v) => v.code === "NODE_OVERLAP").length ?? 0;
  const edgeThroughNodeCount =
    invariants?.violations.filter((v) => v.code === "EDGE_THROUGH_NODE").length ?? 0;
  const labelNodeOverlapCount =
    invariants?.violations.filter((v) => v.code === "LABEL_NODE_OVERLAP").length ?? 0;
  const labelLabelOverlapCount =
    invariants?.violations.filter((v) => v.code === "LABEL_LABEL_OVERLAP").length ?? 0;

  return {
    nodeCount: layout.nodes.length,
    edgeCount: layout.edges.length,
    portCount: layout.ports.length,
    groupCount: layout.groups.length,
    width,
    height,
    area,
    aspectRatio,
    nodeAreaUtilization,
    edgeCrossings,
    totalBends,
    maxBendsPerEdge,
    totalEdgeLength,
    avgEdgeLength: layout.edges.length > 0 ? totalEdgeLength / layout.edges.length : 0,
    nodeOverlapCount,
    edgeThroughNodeCount,
    labelNodeOverlapCount,
    labelLabelOverlapCount,
    elapsedMs: layout.elapsedMs,
  };
}

/**
 * Compute Mental-Map churn metrics between two consecutive incremental layout frames
 * (`prev` -> `curr`), measuring displacement and pairwise relative ordering inversions
 * on all shared nodes.
 */
export function computeStepChurn(
  stepIndex: number,
  label: string,
  prev: NormalizedLayout | null,
  curr: NormalizedLayout,
  currMetrics: QualityMetrics,
): StepChurnMetrics {
  if (!prev) {
    return {
      stepIndex,
      label,
      commonNodeCount: curr.nodes.length,
      meanDisplacement: 0,
      p95Displacement: 0,
      maxDisplacement: 0,
      orderInversionRate: 0,
      crossings: currMetrics.edgeCrossings,
      bends: currMetrics.totalBends,
      elapsedMs: curr.elapsedMs,
    };
  }

  const prevMap = new Map(prev.nodes.map((n) => [n.id, n]));
  const shared: Array<{ id: string; px: number; py: number; cx: number; cy: number }> = [];
  const displacements: number[] = [];

  for (const n of curr.nodes) {
    const p = prevMap.get(n.id);
    if (!p) continue;
    const px = p.x + p.width * 0.5;
    const py = p.y + p.height * 0.5;
    const cx = n.x + n.width * 0.5;
    const cy = n.y + n.height * 0.5;
    shared.push({ id: n.id, px, py, cx, cy });
    displacements.push(Math.hypot(cx - px, cy - py));
  }

  displacements.sort((a, b) => a - b);
  const meanDisplacement =
    displacements.length > 0
      ? displacements.reduce((s, v) => s + v, 0) / displacements.length
      : 0;
  const p95Displacement =
    displacements.length > 0
      ? displacements[Math.min(displacements.length - 1, Math.floor(displacements.length * 0.95))]!
      : 0;
  const maxDisplacement = displacements.length > 0 ? displacements[displacements.length - 1]! : 0;

  // Pairwise relative ordering inversions (X and Y axis flips beyond 8px hysteresis)
  let totalOrderedPairs = 0;
  let inversions = 0;
  const HYST = 8.0;
  for (let i = 0; i < shared.length; i++) {
    const a = shared[i]!;
    for (let j = i + 1; j < shared.length; j++) {
      const b = shared[j]!;
      const prevDx = a.px - b.px;
      const currDx = a.cx - b.cx;
      if (Math.abs(prevDx) > HYST) {
        totalOrderedPairs++;
        if (prevDx * currDx < 0 && Math.abs(currDx) > HYST) inversions++;
      }
      const prevDy = a.py - b.py;
      const currDy = a.cy - b.cy;
      if (Math.abs(prevDy) > HYST) {
        totalOrderedPairs++;
        if (prevDy * currDy < 0 && Math.abs(currDy) > HYST) inversions++;
      }
    }
  }

  return {
    stepIndex,
    label,
    commonNodeCount: shared.length,
    meanDisplacement,
    p95Displacement,
    maxDisplacement,
    orderInversionRate: totalOrderedPairs > 0 ? inversions / totalOrderedPairs : 0,
    crossings: currMetrics.edgeCrossings,
    bends: currMetrics.totalBends,
    elapsedMs: curr.elapsedMs,
  };
}
