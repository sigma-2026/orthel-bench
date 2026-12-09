import type { ElkCompatNode } from "@orthel/elk-compat";
import type { OrthelGraph, OrthelOptions, PortSide } from "orthel";

export type CorpusCategory =
  | "edge-cases"
  | "linear-trees"
  | "dags-diamonds"
  | "cyclic-feedback"
  | "fixed-ports"
  | "directions-options"
  | "compound-groups"
  | "edge-labels"
  | "real-workflows"
  | "dirty-boundary"
  | "stress-scale";

export interface BenchmarkCase {
  /** Unique stable slug identifier. */
  id: string;
  /** Human-readable case title. */
  title: string;
  /** Category for grouped reporting and filtering. */
  category: CorpusCategory;
  /** Short description of what topological/geometric pattern is tested. */
  description: string;
  /** ELK-shaped root graph JSON (fed identically to black-box elkjs AND @orthel/elk-compat). */
  elkGraph: ElkCompatNode;
  /** Optional direct OrthelGraph + OrthelOptions override for native-only tests (auto-derived via fromElkGraph if omitted). */
  directOrthel?: {
    graph: OrthelGraph;
    options?: OrthelOptions;
  };
  /** Tags for fine-grained filtering (e.g. "cyclic", "ports", "groups", "stress"). */
  tags: string[];
  /** Whether to include in elkjs black-box comparison (default true). */
  compareWithElk?: boolean;
}

export interface NormalizedNode {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  groupId?: string;
}

export interface NormalizedPort {
  id: string;
  nodeId: string;
  side: PortSide;
  order?: number;
  /** Absolute canvas coordinates. */
  x: number;
  y: number;
}

export interface NormalizedPoint {
  x: number;
  y: number;
}

export interface NormalizedEdge {
  id: string;
  sourceNodeId: string;
  sourcePortId?: string;
  targetNodeId: string;
  targetPortId?: string;
  points: NormalizedPoint[];
  labelBox?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

export interface NormalizedGroup {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface NormalizedLayout {
  engine: "orthel-wasm" | "orthel-native" | "elkjs";
  width: number;
  height: number;
  nodes: NormalizedNode[];
  ports: NormalizedPort[];
  edges: NormalizedEdge[];
  groups: NormalizedGroup[];
  elapsedMs: number;
}

export type ViolationSeverity = "error" | "warning";

export interface InvariantViolation {
  code:
    | "NON_FINITE"
    | "NEGATIVE_BOUNDS"
    | "MISSING_NODE"
    | "MISSING_GROUP"
    | "MISSING_PORT"
    | "MISSING_EDGE"
    | "NODE_OVERLAP"
    | "NON_ORTHOGONAL_SEGMENT"
    | "DEGENERATE_SEGMENT"
    | "EDGE_TOO_SHORT"
    | "ENDPOINT_DETACHED"
    | "EDGE_THROUGH_NODE"
    | "LABEL_NODE_OVERLAP"
    | "LABEL_LABEL_OVERLAP"
    | "PORT_ORDER_VIOLATION"
    | "GROUP_CONTAINMENT_VIOLATION";
  severity: ViolationSeverity;
  message: string;
  entityIds?: string[];
}

export interface InvariantReport {
  passed: boolean;
  errorCount: number;
  warningCount: number;
  violations: InvariantViolation[];
}

export interface QualityMetrics {
  nodeCount: number;
  edgeCount: number;
  portCount: number;
  groupCount: number;
  width: number;
  height: number;
  area: number;
  aspectRatio: number;
  nodeAreaUtilization: number;
  edgeCrossings: number;
  totalBends: number;
  maxBendsPerEdge: number;
  totalEdgeLength: number;
  avgEdgeLength: number;
  nodeOverlapCount: number;
  edgeThroughNodeCount: number;
  labelNodeOverlapCount: number;
  labelLabelOverlapCount: number;
  elapsedMs: number;
}

export interface EngineRunResult {
  ok: boolean;
  error?: string;
  layout?: NormalizedLayout;
  invariants?: InvariantReport;
  metrics?: QualityMetrics;
  elapsedMs: number;
}

export interface DifferentialCaseReport {
  caseId: string;
  title: string;
  category: CorpusCategory | "shadow-traffic";
  description: string;
  orthel: EngineRunResult;
  elkjs?: EngineRunResult;
  contractParity: {
    passed: boolean;
    issues: string[];
  };
  deltas?: {
    speedupRatio: number; // elkjsMs / orthelMs (>1 means orthel faster)
    crossingsDelta: number; // orthel - elkjs (<=0 means orthel better or equal)
    bendsDelta: number;
    edgeLengthRatio: number; // orthel / elkjs
    areaRatio: number; // orthel / elkjs
    regressionScore: number; // Higher = needs human attention first in gallery
  };
}

export interface IncrementalStep {
  label: string;
  elkGraph: ElkCompatNode;
}

export interface IncrementalScenario {
  id: string;
  title: string;
  description: string;
  steps: IncrementalStep[];
}

export interface StepChurnMetrics {
  stepIndex: number;
  label: string;
  commonNodeCount: number;
  meanDisplacement: number;
  p95Displacement: number;
  maxDisplacement: number;
  orderInversionRate: number;
  crossings: number;
  bends: number;
  elapsedMs: number;
}
