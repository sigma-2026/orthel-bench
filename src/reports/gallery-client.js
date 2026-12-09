// Inlined in the generated HTML; local reports open without a server.
(() => {
  const $ = (id) => document.getElementById(id);
  const cases = [...document.querySelectorAll("template[data-id]")];
  let visible = [],
    current = null,
    bridges = false;
  function applyBridges() {
    for (const p of $("case").querySelectorAll("path[data-bridge-d]"))
      p.setAttribute("d", bridges ? p.dataset.bridgeD : p.dataset.plainD);
    $("bridges-toggle").setAttribute("aria-pressed", String(bridges));
  }
  function show(t) {
    current = t;
    $("case").replaceChildren(...(t ? [t.content.cloneNode(true)] : []));
    $("empty").hidden = !!t;
    $("case-select").value = t?.dataset.id ?? "";
    const i = visible.indexOf(t);
    $("index").textContent = i + 1 + " / " + visible.length;
    $("prev").disabled = i < 1;
    $("next").disabled = i < 0 || i + 1 >= visible.length;
    $("plate-number").textContent = t
      ? String(cases.indexOf(t) + 1).padStart(2, "0")
      : "—";
    $("plate-category").textContent = (
      t?.dataset.category ?? "Collection"
    ).replaceAll("-", " / ");
    $("plate-title").textContent = t?.dataset.title ?? "No matching cases";
    if (!t) return;
    const svg = [...$("case").querySelectorAll(".drawing svg")];
    if (svg.length === 2) {
      const boxes = svg.map((s) => s.viewBox.baseVal);
      const w = Math.max(...boxes.map((b) => b.width)),
        h = Math.max(...boxes.map((b) => b.height));
      svg.forEach((s, i) => {
        const b = boxes[i];
        s.setAttribute(
          "viewBox",
          [b.x - (w - b.width) / 2, b.y - (h - b.height) / 2, w, h].join(" "),
        );
      });
    }
    applyBridges();
  }
  function filter() {
    const q = $("search").value.trim().toLowerCase(),
      f = $("filter").value,
      sort = $("sort").value;
    visible = cases.filter((t) => {
      const d = t.dataset;
      return (
        (d.title + " " + d.id).toLowerCase().includes(q) &&
        (f === "all" ||
          (f.startsWith("cat:") ? d.category === f.slice(4) : d[f] === "1"))
      );
    });
    if (sort === "score" || sort === "speedup")
      visible.sort((a, b) => Number(b.dataset[sort]) - Number(a.dataset[sort]));
    else if (sort === "id")
      visible.sort((a, b) => a.dataset.id.localeCompare(b.dataset.id));
    $("case-select").replaceChildren(
      ...visible.map((t) => new Option(t.dataset.title, t.dataset.id)),
    );
    show(visible[0]);
  }
  $("search").oninput = filter;
  $("sort").onchange = filter;
  $("filter").onchange = filter;
  $("case-select").onchange = (e) =>
    show(visible.find((t) => t.dataset.id === e.target.value));
  $("prev").onclick = () => show(visible[visible.indexOf(current) - 1]);
  $("next").onclick = () => show(visible[visible.indexOf(current) + 1]);
  $("filter-toggle").onclick = (e) => {
    $("filters").hidden = !$("filters").hidden;
    e.currentTarget.setAttribute("aria-expanded", String(!$("filters").hidden));
    if (!$("filters").hidden) $("search").focus();
  };
  $("clear").onclick = () => {
    $("search").value = "";
    $("filter").value = "all";
    filter();
  };
  $("run").onclick = () => $("run-dialog").showModal();
  for (const d of document.querySelectorAll("dialog"))
    d.querySelector(".close").onclick = () => d.close();
  let magnification = 1;
  function magnify(value) {
    const panel = $("large-graph"),
      graph = panel.querySelector("svg"),
      box = graph.viewBox.baseVal;
    magnification = Math.min(32, Math.max(1, value));
    const fit = Math.min(
      panel.clientWidth / box.width,
      panel.clientHeight / box.height,
    );
    graph.style.width = box.width * fit * magnification + "px";
    graph.style.height = box.height * fit * magnification + "px";
    $("drawing-out").disabled = magnification === 1;
    $("drawing-in").disabled = magnification === 32;
  }
  $("drawing-out").onclick = () => magnify(magnification / 1.6);
  $("drawing-in").onclick = () => magnify(magnification * 1.6);
  $("drawing-fit").onclick = () => magnify(1);
  $("case").onclick = (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    if (btn.id === "bridges-toggle") {
      bridges = !bridges;
      applyBridges();
      return;
    }
    if (btn.matches(".expand")) {
      const pane = btn.closest(".pane");
      $("drawing-title").textContent =
        pane.querySelector("strong").textContent +
        " · " +
        current.dataset.title;
      const graph = pane.querySelector("svg").cloneNode(true);
      // Independent IDs while the expanded drawing and its source share a document.
      for (const m of graph.querySelectorAll("marker[id]")) {
        const old = m.id;
        m.id = "zoom-" + old;
        for (const edge of graph.querySelectorAll(
          '[marker-end="url(#' + old + ')"]',
        ))
          edge.setAttribute("marker-end", "url(#" + m.id + ")");
      }
      $("large-graph").replaceChildren(graph);
      $("drawing-dialog").showModal();
      magnify(matchMedia("(max-width:660px)").matches ? 2.5 : 1);
      $("large-graph").scrollTo(0, 0);
    }
  };
  filter();
})();
