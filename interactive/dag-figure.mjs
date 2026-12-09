// Fixed first reference fixture, same pixels-per-layout-unit in both panels.
export function comparisonSvg(before, after, row, highlight = false) {
  const w = 1280,
    panel = 600,
    margin = 30,
    top = 125,
    scale = Math.min(1, (panel - 24) / Math.max(before.width, after.width));
  const h = Math.ceil(top + scale * Math.max(before.height, after.height) + 55);
  const improved = new Set(
    after.edges
      .filter((e, i) => e.points.length < before.edges[i].points.length)
      .map((e) => e.id),
  );
  const panelSvg = (r, m, x, label, color) => {
    const graph =
      '<g transform="translate(' +
      (x + 12) +
      " " +
      top +
      ") scale(" +
      scale +
      ')">' +
      r.edges
        .map(
          (e) =>
            '<polyline points="' +
            e.points.map((p) => p.x + "," + p.y).join(" ") +
            '" fill="none" stroke="' +
            (highlight && improved.has(e.id)
              ? '#af442f" stroke-width="5'
              : '#718576" stroke-width="2.1') +
            '" />',
        )
        .join("") +
      r.nodes
        .map(
          (n) =>
            '<rect x="' +
            n.x +
            '" y="' +
            n.y +
            '" width="' +
            n.width +
            '" height="' +
            n.height +
            '" rx="5" fill="' +
            color +
            '" stroke="#718472" stroke-width="2"/><text x="' +
            (n.x + n.width / 2) +
            '" y="' +
            (n.y + n.height / 2) +
            '" text-anchor="middle" dominant-baseline="central" font-size="22">' +
            n.id +
            "</text>",
        )
        .join("") +
      "</g>";
    return (
      '<text x="' +
      x +
      '" y="77" font-size="20" font-weight="650">' +
      label +
      '</text><text x="' +
      x +
      '" y="103" font-size="15">' +
      m.crossings +
      " crossings · " +
      Math.round(m.width) +
      " px node span · " +
      m.bends +
      " bends</text>" +
      graph
    );
  };
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    w +
    " " +
    h +
    '" width="' +
    w +
    '" height="' +
    h +
    '"><title>Ordinary DAG at identical scale: previous and current orthel</title><rect width="100%" height="100%" fill="#fff"/><g font-family="system-ui,sans-serif" fill="#20382e"><text x="' +
    margin +
    '" y="35" font-size="25" font-weight="700">Ordinary DAG · same scale</text><path d="M640 60 V' +
    (h - 35) +
    '" stroke="#cbd5ca"/>' +
    panelSvg(before, row.before, margin, "Previous", "#eff1ee") +
    panelSvg(after, row.after, 660, "Current", "#dfeebf") +
    '<text x="' +
    margin +
    '" y="' +
    (h - 13) +
    '" font-size="14">Reference fixture 1 · ' +
    row.nodes +
    " nodes / " +
    row.edges +
    (highlight
      ? " edges · red: same edges with fewer turns"
      : " edges · top to bottom · counts use routed segments") +
    "</text></g></svg>\n"
  );
}
