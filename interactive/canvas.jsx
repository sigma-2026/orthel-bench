import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import {
  ReactFlow,
  ReactFlowProvider,
  BaseEdge,
  Handle,
  Position,
  useReactFlow,
  useNodesInitialized,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "./canvas.css";
import { FlowRoutingSession } from "@orthel/react-flow";

const size = Math.min(
  32,
  Math.max(
    2,
    Number.parseInt(
      new URLSearchParams(location.search).get("size") ?? "",
      10,
    ) || 7,
  ),
);
const initial = Array.from({ length: size * size }, (_, i) => ({
  id: String(i),
  type: "card",
  position: {
    x: (i % size) * 170 + ((i * 17) % 37),
    y: Math.floor(i / size) * 100 + ((i * 29) % 33),
  },
  data: { label: "Step " + i },
}));
const links = initial.flatMap((n, i) =>
  [i % size !== size - 1 ? i + 1 : -1, i + size]
    .filter((j) => j >= 0 && j < initial.length)
    .map((j, k) => ({
      id: i + "-" + j,
      type: "wire",
      source: n.id,
      target: String(j),
      sourceHandle: k ? "no" : "yes",
      targetHandle: "in",
    })),
);
function Card({ data }) {
  return (
    <div className="step-card">
      <Handle type="target" id="in" position={Position.Left} />
      {data.label}
      <Handle
        type="source"
        id="yes"
        position={Position.Right}
        style={{ top: "25%" }}
      />
      <Handle
        type="source"
        id="no"
        position={Position.Right}
        style={{ top: "75%" }}
      />
    </div>
  );
}
function Wire({ id, data }) {
  return data?.orthelPath ? <BaseEdge id={id} path={data.orthelPath} /> : null;
}
const nodeTypes = { card: Card },
  edgeTypes = { wire: Wire };
const stats = {
  routeMs: [],
  commitMs: [],
  nextFrameMs: [],
  reuse: [],
  empty: 0,
  anchorErrors: 0,
};
window.dragStats = stats;
function App() {
  const [nodes, setNodes] = useState(initial),
    [edges, setEdges] = useState(links),
    [ready, setReady] = useState(false);
  const scene = useRef({ nodes: initial, edges: links }),
    session = useRef(new FlowRoutingSession()),
    sample = useRef(null),
    input = useRef(null);
  const { getInternalNode, fitView, zoomIn, zoomOut } = useReactFlow(),
    measured = useNodesInitialized();
  useEffect(() => {
    const mark = (e) => {
      input.current = e.timeStamp;
    };
    for (const k of ["mousemove", "pointermove"])
      window.addEventListener(k, mark, true);
    return () => {
      for (const k of ["mousemove", "pointermove"])
        window.removeEventListener(k, mark, true);
    };
  }, []);
  const route = useCallback(
    (ns, record) => {
      const before = scene.current.edges,
        t = performance.now();
      const bounds = (id, role, handle) =>
        getInternalNode(id)?.internals.handleBounds?.[role]?.find(
          (h) => h.id === handle,
        );
      const out = session.current.route(ns, before, {
        defaultNodeWidth: 110,
        defaultNodeHeight: 50,
        getHandleBounds: bounds,
      });
      const end = performance.now();
      if (!record) stats.initialRouteMs = end - t;
      if (record) {
        stats.routeMs.push(end - t);
        stats.reuse.push(out.filter((e, i) => e === before[i]).length);
        sample.current = input.current;
      }
      stats.empty += out.filter((e) => !e.data?.orthelPoints?.length).length;
      const byId = new Map(ns.map((n) => [n.id, n]));
      for (const e of out) {
        for (const role of ["source", "target"]) {
          const id = e[role],
            h = bounds(id, role, e[role + "Handle"]);
          const p = e.data?.orthelPoints?.at(role === "source" ? 0 : -1);
          const origin = byId.get(id).position;
          if (
            !p ||
            !h ||
            Math.abs(p.x - origin.x - h.x - (role === "source" ? h.width : 0)) >
              0.01 ||
            Math.abs(p.y - origin.y - h.y - h.height / 2) > 0.01
          )
            stats.anchorErrors++;
        }
      }
      scene.current = { nodes: ns, edges: out };
      setNodes(ns);
      setEdges(out);
    },
    [getInternalNode],
  );
  useEffect(() => {
    if (measured) {
      route(scene.current.nodes, false);
      setReady(true);
    }
  }, [measured, route]);
  const changed = useCallback(
    (changes) => {
      const ns = changes.applyTo(scene.current.nodes);
      if (
        ns.some((n, i) => n.position !== scene.current.nodes[i]?.position) &&
        ready
      ) {
        route(ns, true);
      } else {
        scene.current.nodes = ns;
        setNodes(ns);
      }
    },
    [ready, route],
  );
  useLayoutEffect(() => {
    const since = sample.current;
    sample.current = null;
    if (since !== null) {
      stats.commitMs.push(performance.now() - since);
      requestAnimationFrame(() =>
        stats.nextFrameMs.push(performance.now() - since),
      );
    }
  }, [edges]);
  return (
    <main className="lab">
      <header className="mast">
        <div className="identity">
          <svg width="24" height="24" viewBox="0 0 48 48" aria-hidden="true">
            <path
              d="M6 40V16h21V6M13 41V23h21V6M20 42V30h21V6"
              fill="none"
              stroke="currentColor"
              strokeWidth="3.6"
            />
          </svg>
          <b>orthel</b>
          <span>/</span> Bench
        </div>
        <a
          href={
            location.pathname.includes("/drag/")
              ? "../"
              : "https://sigma-2026.github.io/orthel-bench/"
          }
        >
          Layout Atlas ↗
        </a>
      </header>
      <div className="lab-title">
        <div>
          <p>Movement study · React Flow 13</p>
          <h1>
            Drag <em>Lab</em>
          </h1>
        </div>
        <div className="meter">
          <span>Routes reused</span>
          <output>
            {stats.reuse.at(-1) ?? "—"} <small>/ {links.length}</small>
          </output>
          <div className="meter-track" aria-hidden="true">
            <i
              style={{
                width: (100 * (stats.reuse.at(-1) ?? 0)) / links.length + "%",
              }}
            />
          </div>
        </div>
      </div>
      <section className="frame" aria-label="Drag a workflow step">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={changed}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          fitView
          fitViewOptions={{ padding: 0.08, maxZoom: 1 }}
          panOnDrag={true}
          nodesConnectable={false}
        />
        <footer>
          <span>
            {!ready
              ? "Measuring handles…"
              : stats.reuse.length
                ? initial.length + " nodes · " + links.length + " edges"
                : "Drag a step to measure route reuse."}
          </span>
          <div className="zoom">
            <button onClick={() => zoomOut()} aria-label="Zoom out">
              −
            </button>
            <button onClick={() => zoomIn()} aria-label="Zoom in">
              +
            </button>
            <button onClick={() => fitView({ padding: 0.08, maxZoom: 1 })}>
              Fit
            </button>
          </div>
        </footer>
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")).render(
  <ReactFlowProvider>
    <App />
  </ReactFlowProvider>,
);
