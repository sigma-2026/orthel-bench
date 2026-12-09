import { insertEdgeBridges, pointsToSvgPath } from "orthel";
import type {
  InvariantReport,
  NormalizedLayout,
  QualityMetrics,
} from "../types.js";

function esc(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export interface SvgRenderOptions {
  /**
   * "engine" uses warm and cool ink for the labeled report plates.
   * "blind" uses 100% identical neutral styling for all engines (mandatory for unbiased VLM A/B tests).
   */
  theme?: "engine" | "blind";
  /**
   * Set-of-Mark (SoM) diagnostic overlay: adds subtle background grid and
   * edge ID badges on complex edges so multimodal VLMs can cite exact entity IDs.
   */
  somAnnotations?: boolean;
  /** Optional explicit pixel width/height on root <svg> (useful for rasterization). */
  fixedWidth?: number;
  fixedHeight?: number;
  /** Unique marker prefix to avoid SVG <defs> ID collisions inside composite canvases. */
  markerPrefix?: string;
  /** Include toggleable arc-bridge SVG paths (`data-bridge-d`) on orthogonal edges. */
  includeBridgePaths?: boolean;
}

interface LayoutBounds {
  minX: number;
  minY: number;
  vbW: number;
  vbH: number;
}

function computeBounds(layout: NormalizedLayout, pad = 20): LayoutBounds {
  let minX = 0;
  let minY = 0;
  let maxX = Math.max(layout.width, 160);
  let maxY = Math.max(layout.height, 90);

  for (const g of layout.groups) {
    minX = Math.min(minX, g.x);
    minY = Math.min(minY, g.y);
    maxX = Math.max(maxX, g.x + g.width);
    maxY = Math.max(maxY, g.y + g.height);
  }
  for (const n of layout.nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.width);
    maxY = Math.max(maxY, n.y + n.height);
  }
  for (const e of layout.edges) {
    for (const pt of e.points) {
      minX = Math.min(minX, pt.x);
      minY = Math.min(minY, pt.y);
      maxX = Math.max(maxX, pt.x);
      maxY = Math.max(maxY, pt.y);
    }
  }

  return {
    minX: minX - pad,
    minY: minY - pad,
    vbW: Math.max(80, maxX - minX + pad * 2),
    vbH: Math.max(60, maxY - minY + pad * 2),
  };
}

function renderInnerElements(
  layout: NormalizedLayout,
  bounds: LayoutBounds,
  invariants: InvariantReport | undefined,
  opts: SvgRenderOptions,
): string {
  const theme = opts.theme ?? "engine";
  const som = opts.somAnnotations ?? false;

  const errorEntityIds = new Set<string>();
  const warnEntityIds = new Set<string>();
  if (theme !== "blind") {
    for (const v of invariants?.violations ?? []) {
      for (const id of v.entityIds ?? []) {
        if (v.severity === "error") errorEntityIds.add(id);
        else warnEntityIds.add(id);
      }
    }
  }

  const isNeutral = theme === "blind";
  const isOrthel = layout.engine !== "elkjs";
  const accentStroke = isNeutral ? "#334155" : isOrthel ? "#695445" : "#4d5362";
  const nodeFill = isNeutral ? "#f1f5f9" : isOrthel ? "#eee2c8" : "#e8e8ec";
  const nodeBorder = isNeutral ? "#475569" : isOrthel ? "#8a7560" : "#797e89";

  const markerId = `${opts.markerPrefix ?? "arr"}_${isNeutral ? "neutral" : layout.engine}_${layout.nodes.length}_${layout.edges.length}`;

  const parts: string[] = [];
  parts.push(
    `<defs><marker id="${markerId}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="${accentStroke}" /></marker></defs>`,
  );

  // Opaque paper for exported figures; preserve the neutral blind-review background.
  parts.push(
    `<rect x="${bounds.minX.toFixed(1)}" y="${bounds.minY.toFixed(1)}" width="${bounds.vbW.toFixed(1)}" height="${bounds.vbH.toFixed(1)}" fill="${isNeutral || som ? "#ffffff" : "#f8f4eb"}" />`,
  );

  // Optional SoM subtle alignment grid
  if (som) {
    const step = Math.max(
      40,
      Math.round(Math.max(bounds.vbW, bounds.vbH) / 14 / 10) * 10,
    );
    const gridLines: string[] = [];
    for (
      let x = Math.ceil(bounds.minX / step) * step;
      x < bounds.minX + bounds.vbW;
      x += step
    ) {
      gridLines.push(
        `<line x1="${x}" y1="${bounds.minY.toFixed(1)}" x2="${x}" y2="${(bounds.minY + bounds.vbH).toFixed(1)}" stroke="#f1f5f9" stroke-width="1" />`,
      );
    }
    for (
      let y = Math.ceil(bounds.minY / step) * step;
      y < bounds.minY + bounds.vbH;
      y += step
    ) {
      gridLines.push(
        `<line x1="${bounds.minX.toFixed(1)}" y1="${y}" x2="${(bounds.minX + bounds.vbW).toFixed(1)}" y2="${y}" stroke="#f1f5f9" stroke-width="1" />`,
      );
    }
    parts.push(`<g class="som-grid">${gridLines.join("")}</g>`);
  }

  // 1. Compound Groups
  for (const g of layout.groups) {
    parts.push(
      `<g class="group"><rect x="${g.x.toFixed(1)}" y="${g.y.toFixed(1)}" width="${g.width.toFixed(1)}" height="${g.height.toFixed(1)}" rx="8" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="5 3" /><text x="${(g.x + 8).toFixed(1)}" y="${(g.y + 14).toFixed(1)}" font-family="Helvetica, Arial, sans-serif" font-size="10" fill="#64748b">${esc(g.id)}</text></g>`,
    );
  }

  // 2. Edges
  const useBridges = Boolean(
    opts.includeBridgePaths && layout.edges.length <= 260,
  );
  const bridgePaths = useBridges
    ? insertEdgeBridges(layout.edges, {
        style: "arc",
        radius: 5,
        cornerRadius: 5,
      })
    : null;
  for (let ei = 0; ei < layout.edges.length; ei++) {
    const e = layout.edges[ei]!;
    if (e.points.length < 2) continue;
    const isErr = errorEntityIds.has(e.id);
    const isWarn = warnEntityIds.has(e.id);
    const stroke = isErr ? "#dc2626" : isWarn ? "#d97706" : accentStroke;
    const strokeWidth = isErr || isWarn ? 2.2 : 1.5;
    if (bridgePaths) {
      const plainD = pointsToSvgPath(e.points, 0);
      const bridgeD = bridgePaths[ei] || plainD;
      parts.push(
        `<path class="edge-path" d="${plainD}" data-plain-d="${plainD}" data-bridge-d="${bridgeD}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round" marker-end="url(#${markerId})" opacity="0.9" />`,
      );
    } else {
      const pts = e.points
        .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(" ");
      parts.push(
        `<polyline points="${pts}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round" marker-end="url(#${markerId})" opacity="0.9" />`,
      );
    }

    if (e.labelBox) {
      parts.push(
        `<rect x="${e.labelBox.x.toFixed(1)}" y="${e.labelBox.y.toFixed(1)}" width="${e.labelBox.width.toFixed(1)}" height="${e.labelBox.height.toFixed(1)}" rx="3" fill="#fefce8" stroke="#ca8a04" stroke-width="1" opacity="0.95" />`,
      );
    }

    // SoM edge tag on multi-bend edges so VLM can name specific problematic edges
    if (som && e.points.length >= 4 && layout.edges.length <= 45) {
      const mid = e.points[Math.floor(e.points.length / 2)]!;
      const tag = e.id.length > 10 ? e.id.slice(0, 10) : e.id;
      const tw = tag.length * 5.5 + 8;
      parts.push(
        `<g class="som-edge-tag"><rect x="${(mid.x - tw / 2).toFixed(1)}" y="${(mid.y - 8).toFixed(1)}" width="${tw.toFixed(1)}" height="14" rx="3" fill="#ffffff" stroke="#cbd5e1" stroke-width="0.8" opacity="0.92" /><text x="${mid.x.toFixed(1)}" y="${(mid.y + 2).toFixed(1)}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="8.5" fill="#475569">${esc(tag)}</text></g>`,
      );
    }
  }

  // 3. Nodes
  for (const n of layout.nodes) {
    const isErr = errorEntityIds.has(n.id);
    const fill = isErr ? "#fee2e2" : nodeFill;
    const stroke = isErr ? "#dc2626" : nodeBorder;
    const label = n.id.length > 18 ? `${n.id.slice(0, 16)}...` : n.id;
    const font =
      isNeutral || som
        ? 11
        : Math.max(
            6,
            Math.min(
              18,
              n.height * 0.45,
              (n.width - 7) / (Math.max(1, label.length) * 0.61),
            ),
          );
    parts.push(
      `<g class="node"><rect x="${n.x.toFixed(1)}" y="${n.y.toFixed(1)}" width="${n.width.toFixed(1)}" height="${n.height.toFixed(1)}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="${isErr ? 2.5 : 1.5}" />`,
    );
    if (n.width >= 20 && n.height >= 16) {
      parts.push(
        `<text x="${(n.x + n.width / 2).toFixed(1)}" y="${(n.y + n.height / 2 + font * 0.35).toFixed(1)}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="${font.toFixed(1)}" font-weight="600" fill="#0f172a">${esc(label)}</text>`,
      );
    }
    parts.push("</g>");
  }

  // 4. Ports
  for (const p of layout.ports) {
    const isErr = errorEntityIds.has(p.id);
    parts.push(
      `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2" fill="${isErr ? "#dc2626" : "#0f172a"}" stroke="#ffffff" stroke-width="1" />`,
    );
  }

  return parts.join("");
}

/**
 * Render a single `NormalizedLayout` to standalone SVG string.
 */
export function renderLayoutToSvg(
  layout: NormalizedLayout,
  invariants?: InvariantReport,
  options: SvgRenderOptions = {},
): string {
  const bounds = computeBounds(layout, 20);
  const wAttr = options.fixedWidth ? `${options.fixedWidth}` : "100%";
  const hAttr = options.fixedHeight ? `${options.fixedHeight}` : "100%";
  const inner = renderInnerElements(layout, bounds, invariants, options);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bounds.minX.toFixed(1)} ${bounds.minY.toFixed(1)} ${bounds.vbW.toFixed(1)} ${bounds.vbH.toFixed(1)}" width="${wAttr}" height="${hAttr}" preserveAspectRatio="xMidYMid meet">${inner}</svg>`;
}

/**
 * Render two layouts side-by-side in a 100% blind, neutral-styled composite SVG
 * (`Layout A` on left, `Layout B` on right) for position-swap debiased VLM A/B judging.
 */
export function renderBlindAbCompositeSvg(
  caseTitle: string,
  leftLayout: NormalizedLayout,
  rightLayout: NormalizedLayout,
  leftLabel = "Layout A",
  rightLabel = "Layout B",
  width = 1600,
  height = 860,
): string {
  const headerH = 56;
  const subH = 34;
  const pad = 18;
  const leftBounds = computeBounds(leftLayout, 20);
  const rightBounds = computeBounds(rightLayout, 20);
  const avgAspect =
    (leftBounds.vbW / Math.max(1, leftBounds.vbH) +
      rightBounds.vbW / Math.max(1, rightBounds.vbH)) *
    0.5;
  // Auto-stack top/bottom for wide horizontal workflows so diagrams get 2x larger pixels for VLM inspection!
  const stacked = avgAspect > 2.2;
  const finalHeight = stacked ? Math.max(height, 1040) : height;

  const leftInner = renderInnerElements(leftLayout, leftBounds, undefined, {
    theme: "blind",
    somAnnotations: false,
    markerPrefix: "blind_left",
  });
  const rightInner = renderInnerElements(rightLayout, rightBounds, undefined, {
    theme: "blind",
    somAnnotations: false,
    markerPrefix: "blind_right",
  });

  if (stacked) {
    const paneW = width - pad * 2;
    const paneH = Math.floor((finalHeight - headerH - subH * 2 - pad * 4) / 2);
    const topHdrY = headerH + pad;
    const topPaneY = topHdrY + subH;
    const botHdrY = topPaneY + paneH + pad;
    const botPaneY = botHdrY + subH;

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${finalHeight}" viewBox="0 0 ${width} ${finalHeight}">
  <rect x="0" y="0" width="${width}" height="${finalHeight}" fill="#f8fafc" />
  <rect x="0" y="0" width="${width}" height="${headerH}" fill="#0f172a" />
  <text x="${pad}" y="35" font-family="Helvetica, Arial, sans-serif" font-size="20" font-weight="700" fill="#f8fafc">Blind Layout Comparison: ${esc(caseTitle)}</text>

  <!-- Top Pane (A) -->
  <rect x="${pad}" y="${topHdrY}" width="${paneW}" height="${subH}" rx="6" fill="#e2e8f0" />
  <text x="${pad + 14}" y="${topHdrY + 22}" font-family="Helvetica, Arial, sans-serif" font-size="15" font-weight="700" fill="#0f172a">${esc(leftLabel)}</text>
  <rect x="${pad}" y="${topPaneY}" width="${paneW}" height="${paneH}" rx="6" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5" />
  <svg x="${pad + 8}" y="${topPaneY + 8}" width="${paneW - 16}" height="${paneH - 16}" viewBox="${leftBounds.minX.toFixed(1)} ${leftBounds.minY.toFixed(1)} ${leftBounds.vbW.toFixed(1)} ${leftBounds.vbH.toFixed(1)}" preserveAspectRatio="xMidYMid meet">
    ${leftInner}
  </svg>

  <!-- Bottom Pane (B) -->
  <rect x="${pad}" y="${botHdrY}" width="${paneW}" height="${subH}" rx="6" fill="#e2e8f0" />
  <text x="${pad + 14}" y="${botHdrY + 22}" font-family="Helvetica, Arial, sans-serif" font-size="15" font-weight="700" fill="#0f172a">${esc(rightLabel)}</text>
  <rect x="${pad}" y="${botPaneY}" width="${paneW}" height="${paneH}" rx="6" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5" />
  <svg x="${pad + 8}" y="${botPaneY + 8}" width="${paneW - 16}" height="${paneH - 16}" viewBox="${rightBounds.minX.toFixed(1)} ${rightBounds.minY.toFixed(1)} ${rightBounds.vbW.toFixed(1)} ${rightBounds.vbH.toFixed(1)}" preserveAspectRatio="xMidYMid meet">
    ${rightInner}
  </svg>
</svg>`;
  }

  const paneW = Math.floor((width - pad * 3) / 2);
  const paneH = finalHeight - headerH - subH - pad * 2;
  const leftX = pad;
  const rightX = pad * 2 + paneW;
  const paneY = headerH + subH + pad;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${finalHeight}" viewBox="0 0 ${width} ${finalHeight}">
  <rect x="0" y="0" width="${width}" height="${finalHeight}" fill="#f8fafc" />
  <rect x="0" y="0" width="${width}" height="${headerH}" fill="#0f172a" />
  <text x="${pad}" y="35" font-family="Helvetica, Arial, sans-serif" font-size="20" font-weight="700" fill="#f8fafc">Blind Layout Comparison: ${esc(caseTitle)}</text>

  <!-- Left Pane Header -->
  <rect x="${leftX}" y="${headerH + pad}" width="${paneW}" height="${subH}" rx="6" fill="#e2e8f0" />
  <text x="${leftX + 14}" y="${headerH + pad + 22}" font-family="Helvetica, Arial, sans-serif" font-size="15" font-weight="700" fill="#0f172a">${esc(leftLabel)}</text>
  <rect x="${leftX}" y="${paneY}" width="${paneW}" height="${paneH}" rx="6" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5" />
  <svg x="${leftX + 6}" y="${paneY + 6}" width="${paneW - 12}" height="${paneH - 12}" viewBox="${leftBounds.minX.toFixed(1)} ${leftBounds.minY.toFixed(1)} ${leftBounds.vbW.toFixed(1)} ${leftBounds.vbH.toFixed(1)}" preserveAspectRatio="xMidYMid meet">
    ${leftInner}
  </svg>

  <!-- Right Pane Header -->
  <rect x="${rightX}" y="${headerH + pad}" width="${paneW}" height="${subH}" rx="6" fill="#e2e8f0" />
  <text x="${rightX + 14}" y="${headerH + pad + 22}" font-family="Helvetica, Arial, sans-serif" font-size="15" font-weight="700" fill="#0f172a">${esc(rightLabel)}</text>
  <rect x="${rightX}" y="${paneY}" width="${paneW}" height="${paneH}" rx="6" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5" />
  <svg x="${rightX + 6}" y="${paneY + 6}" width="${paneW - 12}" height="${paneH - 12}" viewBox="${rightBounds.minX.toFixed(1)} ${rightBounds.minY.toFixed(1)} ${rightBounds.vbW.toFixed(1)} ${rightBounds.vbH.toFixed(1)}" preserveAspectRatio="xMidYMid meet">
    ${rightInner}
  </svg>
</svg>`;
}

/**
 * Render a Before/After visual regression composite SVG with metric delta footer
 * for evaluating algorithm changes between a saved baseline and current HEAD.
 */
export function renderBeforeAfterSvg(
  caseTitle: string,
  beforeLayout: NormalizedLayout,
  afterLayout: NormalizedLayout,
  beforeMetrics: QualityMetrics,
  afterMetrics: QualityMetrics,
  beforeLabel = "BEFORE (Baseline)",
  afterLabel = "AFTER (Current)",
): string {
  const crossDelta = afterMetrics.edgeCrossings - beforeMetrics.edgeCrossings;
  const bendDelta = afterMetrics.totalBends - beforeMetrics.totalBends;
  const areaPct =
    beforeMetrics.area > 0
      ? (
          ((afterMetrics.area - beforeMetrics.area) / beforeMetrics.area) *
          100
        ).toFixed(1)
      : "0.0";

  const leftSubtitle = `${beforeLabel} — Crossings: ${beforeMetrics.edgeCrossings} | Bends: ${beforeMetrics.totalBends} | Area: ${Math.round(beforeMetrics.area / 1000)}k`;
  const rightSubtitle = `${afterLabel} — Crossings: ${afterMetrics.edgeCrossings} (${crossDelta >= 0 ? "+" : ""}${crossDelta}) | Bends: ${afterMetrics.totalBends} (${bendDelta >= 0 ? "+" : ""}${bendDelta}) | Area: ${areaPct}%`;

  return renderBlindAbCompositeSvg(
    `${caseTitle} [Before vs After]`,
    beforeLayout,
    afterLayout,
    leftSubtitle,
    rightSubtitle,
    1600,
    880,
  );
}
