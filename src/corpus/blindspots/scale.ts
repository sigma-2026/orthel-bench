import type { BenchmarkCase } from "../../types.js";
import { makeLargeScaleDag } from "../generators.js";

export function buildLargeScaleCases(): BenchmarkCase[] {
  const cases: BenchmarkCase[] = [];

  cases.push(
    makeLargeScaleDag("stress-scale-600", 600, 9600, true),
    makeLargeScaleDag("stress-scale-1000", 1000, 91000, false),
    makeLargeScaleDag("stress-scale-2000", 2000, 92000, false),
  );

  return cases;
}
