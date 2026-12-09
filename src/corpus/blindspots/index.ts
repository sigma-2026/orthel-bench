import type { BenchmarkCase } from "../../types.js";
import { buildBlindLabelCases } from "./labels.js";
import { buildBlindPortCases } from "./ports.js";
import { buildBlindGroupCases } from "./groups.js";
import { buildDirtyBoundaryCases } from "./dirty.js";
import { buildLargeScaleCases } from "./scale.js";

/**
 * Targeted high-risk blind spots: dense edge labels, extreme port combinations,
 * deep nested groups, dirty/boundary values, and 600–2,000 node scale graphs.
 */
export function buildBlindSpotCases(): BenchmarkCase[] {
  return [
    ...buildBlindLabelCases(),
    ...buildBlindPortCases(),
    ...buildBlindGroupCases(),
    ...buildDirtyBoundaryCases(),
    ...buildLargeScaleCases(),
  ];
}
