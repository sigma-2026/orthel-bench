import type { BenchmarkCase } from "../../types.js";
import { node, edge, root } from "../builders.js";
import { makeRandomDag } from "../generators.js";

export function buildStressCases(): BenchmarkCase[] {
  const cases: BenchmarkCase[] = [];

  cases.push(
    {
      id: "stress-hub-1to25",
      title: "High-Degree Hub (1 -> 25 Star)",
      category: "stress-scale",
      description: "Single hub node connected to 25 leaves to stress fan-out spacing and routing.",
      elkGraph: root(
        "stress-hub-1to25",
        [node("hub", 180, 64), ...Array.from({ length: 25 }, (_, i) => node(`leaf_${i}`, 110, 32))],
        Array.from({ length: 25 }, (_, i) => edge(`he_${i}`, "hub", `leaf_${i}`)),
      ),
      tags: ["stress", "fan-out"],
    },
    makeRandomDag("stress-dag-60", "Medium Stress DAG (n=60)", "stress-scale", 60, 1.6, 9001),
    makeRandomDag("stress-dag-100", "Large Stress DAG (n=100)", "stress-scale", 100, 1.5, 9002),
    makeRandomDag("stress-dag-100-ports", "Large Port-Constrained DAG (n=100)", "stress-scale", 100, 1.4, 9003, {
      withPorts: true,
    }),
    makeRandomDag("stress-dag-200", "XL Stress DAG (n=200)", "stress-scale", 200, 1.4, 9004),
    makeRandomDag("stress-cyclic-80", "Large Cyclic Graph (n=80, 12 cycles)", "stress-scale", 80, 1.6, 9005, {
      cycles: 12,
    }),
    makeRandomDag("stress-dag-350", "XXL Throughput DAG (n=350)", "stress-scale", 350, 1.3, 9006),
  );

  return cases;
}
