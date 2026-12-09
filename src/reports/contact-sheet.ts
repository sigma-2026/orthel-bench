import { Resvg } from "@resvg/resvg-js";
import type { NormalizedLayout } from "../types.js";

// A contact print needs real geometry, not thousands of labels or live SVG elements.
export function contactPrint(
  layout: NormalizedLayout | undefined,
): string | null {
  if (!layout?.nodes.length) return null;
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  function include(x: number, y: number) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    left = Math.min(x, left);
    right = Math.max(x, right);
    top = Math.min(y, top);
    bottom = Math.max(y, bottom);
  }
  for (const n of [...layout.nodes, ...layout.groups]) {
    include(n.x, n.y);
    include(n.x + n.width, n.y + n.height);
  }
  for (const e of layout.edges) for (const p of e.points) include(p.x, p.y);
  if (!Number.isFinite(left)) return null;
  const w = 328,
    h = 148,
    k = Math.min(
      (w - 18) / Math.max(1, right - left),
      (h - 14) / Math.max(1, bottom - top),
    );
  const px = (x: number) =>
    ((x - left) * k + (w - (right - left) * k) / 2).toFixed(2);
  const py = (y: number) =>
    ((y - top) * k + (h - (bottom - top) * k) / 2).toFixed(2);
  const rectangles = (boxes: NormalizedLayout["groups"]) =>
    boxes
      .map(
        (n) =>
          '<rect x="' +
          px(n.x) +
          '" y="' +
          py(n.y) +
          '" width="' +
          Math.max(0.5, n.width * k).toFixed(2) +
          '" height="' +
          Math.max(0.5, n.height * k).toFixed(2) +
          '"/>',
      )
      .join("");
  const wires = layout.edges
    .map((e) =>
      e.points
        .map((p, i) => (i ? "L" : "M") + px(p.x) + " " + py(p.y))
        .join(""),
    )
    .join("");
  const dense = layout.nodes.length > 150;
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="328" height="148"><g fill="#e8e0d2" stroke="#9d8c74" stroke-dasharray="3 2">' +
    rectangles(layout.groups) +
    '</g><path fill="none" stroke="#795f53" stroke-width="' +
    (dense ? 0.47 : 1.45) +
    '" d="' +
    wires +
    '"/><g fill="' +
    (dense ? "#a46b51" : "#ebd3ad") +
    '" stroke="#67513e" stroke-width="' +
    (dense ? 0.35 : 1.15) +
    '">' +
    rectangles(layout.nodes) +
    "</g></svg>";
  return (
    "data:image/png;base64," +
    new Resvg(svg).render().asPng().toString("base64")
  );
}
