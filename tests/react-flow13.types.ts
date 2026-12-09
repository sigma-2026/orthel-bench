// Compile against the consumer's actual public types, including CSSProperties and nullable handles.
import type {
  Edge,
  Node,
  ReactFlowInstance,
  OnNodesChange,
} from "@xyflow/react";
import { FlowRoutingSession, type FlowLayoutSession } from "@orthel/react-flow";
export function controlledDrag(
  instance: ReactFlowInstance,
  nodes: Node[],
  edges: Edge[],
  layout: FlowLayoutSession,
): OnNodesChange {
  const session = new FlowRoutingSession();
  const first = layout.layout(nodes, edges);
  session.seed(first.nodes, first.edges);
  return (changes) => {
    nodes = changes.applyTo(nodes);
    edges = session.route(nodes, edges, {
      getHandleBounds: (node, role, id) =>
        instance
          .getInternalNode(node)
          ?.internals.handleBounds?.[role]?.find((h) => (h.id ?? null) === id),
    });
  };
}
