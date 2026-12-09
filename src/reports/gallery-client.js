// Inlined in the generated HTML; local reports open without a server.
(() => {
  const $ = (id) => document.getElementById(id);
  const cases = [...document.querySelectorAll("template[data-id]")];
  const cards = new Map(
    [...document.querySelectorAll("[data-card]")].map((a) => [
      a.dataset.card,
      a,
    ]),
  );
  const families = new Map(
    [...document.querySelectorAll("[data-family]")].map((a) => [
      a.dataset.family,
      a,
    ]),
  );
  let family = "all",
    catalogY = 0,
    lastCard = null;
  const homeHash = () =>
    family === "all" ? "#catalog" : "#family=" + encodeURIComponent(family);
  const caseHash = (t) => "#case=" + encodeURIComponent(t.dataset.id);
  let visible = [],
    current = null,
    bridges = false;
  function applyBridges() {
    for (const p of $("case").querySelectorAll("path[data-bridge-d]"))
      p.setAttribute("d", bridges ? p.dataset.bridgeD : p.dataset.plainD);
    $("bridges-toggle").setAttribute("aria-pressed", String(bridges));
  }
  // The strip reuses the index prints. Scrolling it never requests a drawing.
  const track = $("strip-track");
  const previews = new Map(
    cases.map((t, i) => {
      const link = document.createElement("a");
      link.href = caseHash(t);
      link.title = t.dataset.title;
      link.tabIndex = -1;
      const thumb = document.createElement("span");
      thumb.className = "strip-print";
      const img = cards.get(t.dataset.id).querySelector("img");
      if (img) thumb.append(img.cloneNode(false));
      else thumb.textContent = "∅";
      const number = document.createElement("small");
      number.textContent = String(i + 1).padStart(2, "0");
      const title = document.createElement("span");
      title.className = "strip-title";
      title.textContent = t.dataset.title;
      link.append(thumb, number, title);
      return [t, link];
    }),
  );
  function stripEdges() {
    $("strip-prev").disabled = track.scrollLeft <= 1;
    $("strip-next").disabled =
      track.scrollLeft + track.clientWidth >= track.scrollWidth - 1;
  }
  track.addEventListener("scroll", stripEdges, { passive: true });
  new ResizeObserver(stripEdges).observe(track);
  for (const [button, direction] of [
    ["strip-prev", -1],
    ["strip-next", 1],
  ]) {
    $(button).onclick = () =>
      track.scrollBy({
        left: direction * Math.max(120, track.clientWidth * 0.86),
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
  }
  track.addEventListener(
    "wheel",
    (e) => {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        Math.abs(e.deltaX) >= Math.abs(e.deltaY)
      )
        return;
      const atEnd =
        e.deltaY > 0 ? $("strip-next").disabled : $("strip-prev").disabled;
      if (atEnd) return; // At either end, let the page scroll normally.
      const unit =
        e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? track.clientWidth : 1;
      track.scrollLeft += e.deltaY * unit;
      e.preventDefault();
    },
    { passive: false },
  );
  let marked;
  function markPreview(t) {
    const old = marked;
    if (old) {
      old.removeAttribute("aria-current");
      old.tabIndex = -1;
    }
    const active = previews.get(t);
    marked = active;
    active.setAttribute("aria-current", "page");
    active.tabIndex = 0;
    // Keep the selected preview in view without moving the page vertically.
    const box = active.getBoundingClientRect(),
      rail = track.getBoundingClientRect();
    if (box.right > rail.right) track.scrollLeft += box.right - rail.right;
    else if (box.left < rail.left) track.scrollLeft += box.left - rail.left;
    stripEdges();
  }
  let renderTicket = 0;
  async function show(t) {
    const ticket = ++renderTicket;
    current = t;
    $("case").setAttribute("aria-busy", "true");
    $("case").replaceChildren();
    $("case-details").replaceChildren();

    const i = visible.indexOf(t);
    $("index").textContent = i + 1 + " / " + visible.length;
    $("prev").disabled = i < 1;
    $("next").disabled = i < 0 || i + 1 >= visible.length;
    $("plate-number").textContent = t
      ? String(cases.indexOf(t) + 1).padStart(2, "0")
      : "—";
    $("plate-category").textContent = t
      ? families.get(t.dataset.category).querySelector("span").textContent
      : "Collection";
    $("plate-title").textContent = t?.dataset.title ?? "No matching cases";
    if (!t) return;
    $("case-link").textContent = "Copy case link";
    $("back-to-cases").href = homeHash();
    $("back-to-cases").textContent =
      visible.length < cases.length
        ? "Filtered index · " + visible.length + " ↗"
        : "Full index ↗";
    markPreview(t);
    if (t.dataset.src && !t.content.firstElementChild) {
      $("case").textContent = "Loading drawing…";
      try {
        const response = await fetch(t.dataset.src);
        if (!response.ok) throw new Error("Drawing unavailable");
        const html = await response.text();
        if (ticket !== renderTicket || current !== t) return;
        t.innerHTML = html;
        if (!t.content.querySelector(".compare")) {
          t.innerHTML = "";
          throw new Error("Invalid drawing");
        }
      } catch {
        if (ticket !== renderTicket || current !== t) return;
        $("case").removeAttribute("aria-busy");
        const retry = document.createElement("button");
        retry.className = "btn";
        retry.textContent = "Retry";
        retry.onclick = () => show(t);
        $("case").replaceChildren("Could not load this drawing. ", retry);
        return;
      }
    }
    $("case").removeAttribute("aria-busy");
    const drawing = t.content.cloneNode(true);
    const details = drawing.querySelector(".details");
    if (details) $("case-details").append(details);
    $("case").replaceChildren(drawing);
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
        (family === "all" || d.category === family) &&
        (
          d.title +
          " " +
          d.id +
          " " +
          families.get(d.category).querySelector("span").textContent +
          " " +
          d.category
        )
          .toLowerCase()
          .includes(q) &&
        (f === "all" || d[f] === "1")
      );
    });
    if (sort === "score" || sort === "speedup")
      visible.sort((a, b) => Number(b.dataset[sort]) - Number(a.dataset[sort]));
    else if (sort === "id")
      visible.sort((a, b) => a.dataset.id.localeCompare(b.dataset.id));
    $("contact-sheet").replaceChildren(
      ...visible.map((t) => cards.get(t.dataset.id)),
    );
    track.replaceChildren(...visible.map((t) => previews.get(t)));
    $("matches").textContent =
      visible.length + " of " + cases.length + " cases";
    $("empty").hidden = !!visible.length;
    $("family-title").textContent = families
      .get(family)
      .querySelector("span").textContent;
    for (const [key, link] of families) {
      if (key === family) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }
    $("filter-toggle").textContent =
      f === "all" && sort === "collection" ? "Filter" : "Filter •";
  }
  function route(initial = false) {
    const params = new URLSearchParams(location.hash.slice(1));
    const t = location.hash
      ? cases.find((t) => t.dataset.id === params.get("case"))
      : cases[0];
    const wasReading = !$("reader").hidden;
    if (t) {
      const fromStrip = track.contains(document.activeElement);
      if (!initial && !wasReading) catalogY = window.scrollY;
      // A direct link or browser history can point outside the current filters.
      if (!visible.includes(t)) {
        family = "all";
        $("search").value = "";
        $("filter").value = "all";
        filter();
      }
      $("case-catalog").hidden = true;
      $("reader").hidden = false;
      show(t);
      if (!initial) {
        if (!wasReading) {
          window.scrollTo(0, 0);
          $("plate-title").focus({ preventScroll: true });
        } else {
          if (fromStrip) previews.get(t).focus({ preventScroll: true });
          if ($("plate-title").getBoundingClientRect().bottom < 0)
            $("reader").scrollIntoView({ block: "start" });
        }
      }
    } else {
      const requested = params.get("family");
      const previousFamily = family;
      family = families.has(requested) ? requested : "all";
      $("reader").hidden = true;
      $("case-catalog").hidden = false;
      $("case").replaceChildren();
      $("case-details").replaceChildren();
      current = null;
      filter();
      if (wasReading) {
        window.scrollTo(0, catalogY);
        if (lastCard?.isConnected) lastCard.focus({ preventScroll: true });
        else $("family-title").focus({ preventScroll: true });
      } else if (
        previousFamily !== family &&
        $("case-catalog").getBoundingClientRect().top < 0
      ) {
        $("case-catalog").scrollIntoView({ block: "start" });
      }
    }
  }
  $("search").oninput = filter;
  $("sort").onchange = filter;
  $("filter").onchange = filter;
  $("all-cases").addEventListener("click", (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0)
      return;
    family = "all";
    $("search").value = "";
    $("filter").value = "all";
    $("sort").value = "collection";
    catalogY = 0;
    lastCard = null;
    filter();
    if (location.hash === "#catalog") window.scrollTo(0, 0);
  });
  $("contact-sheet").addEventListener("click", (e) => {
    const link = e.target.closest("[data-card]");
    if (link) lastCard = link;
  });
  function turn(offset) {
    const t = visible[visible.indexOf(current) + offset];
    if (t) location.hash = caseHash(t);
  }
  $("prev").onclick = () => turn(-1);
  $("next").onclick = () => turn(1);
  document.addEventListener("keydown", (e) => {
    if (
      !current ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey ||
      document.querySelector("dialog[open]") ||
      e.target.closest("input,select,textarea,summary")
    )
      return;
    if (track.contains(e.target) && (e.key === "Home" || e.key === "End")) {
      e.preventDefault();
      location.hash = caseHash(e.key === "Home" ? visible[0] : visible.at(-1));
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      turn(e.key === "ArrowLeft" ? -1 : 1);
    }
  });
  window.addEventListener("hashchange", () => route());
  $("filter-toggle").onclick = (e) => {
    $("filters").hidden = !$("filters").hidden;
    e.currentTarget.setAttribute("aria-expanded", String(!$("filters").hidden));
    if (!$("filters").hidden) $("filter").focus();
  };
  $("clear").onclick = () => {
    $("search").value = "";
    $("filter").value = "all";
    if (family !== "all") location.hash = "catalog";
    else filter();
  };
  $("case-link").onclick = async () => {
    const url = new URL(location.href);
    url.hash = caseHash(current);
    try {
      await navigator.clipboard.writeText(url.href);
      $("case-link").textContent = "Copied ✓";
    } catch {
      // Local files and some browser settings can disable clipboard access.
      window.prompt("Copy this case URL", url.href);
    }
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
  route(true);
})();
