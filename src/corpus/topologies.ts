import type { BenchmarkCase } from "../types.js";
import { buildEdgeCases } from "./cases/edge-cases.js";
import { buildTreeCases } from "./cases/trees.js";
import { buildDagCases } from "./cases/dags.js";
import { buildCyclicCases } from "./cases/cyclic.js";
import { buildPortCases } from "./cases/ports.js";
import { buildDirectionCases } from "./cases/directions.js";
import { buildGroupCases } from "./cases/groups.js";
import { buildLabelCases } from "./cases/labels.js";
import { buildRealWorkflowCases } from "./cases/real-workflows.js";
import { buildStressCases } from "./cases/stress.js";
import { buildBlindSpotCases } from "./blindspots/index.js";

/**
 * Full original verification corpus: curated topologies spanning edge cases, trees, DAGs,
 * cycles, fixed ports, all 4 directions, compound groups, edge labels, realistic workflows,
 * high-risk blind spots, and large stress graphs.
 */
export function buildFullCorpus(): BenchmarkCase[] {
  return [
    ...buildEdgeCases(),
    ...buildTreeCases(),
    ...buildDagCases(),
    ...buildCyclicCases(),
    ...buildPortCases(),
    ...buildDirectionCases(),
    ...buildGroupCases(),
    ...buildLabelCases(),
    ...buildRealWorkflowCases(),
    ...buildStressCases(),
    ...buildBlindSpotCases(),
  ];
}
