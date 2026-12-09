import type { BenchmarkCase } from "../../types.js";
import { node, edge, root } from "../builders.js";
import { makeRandomDag } from "../generators.js";

export function buildGroupCases(): BenchmarkCase[] {
  const cases: BenchmarkCase[] = [];

  cases.push(
    {
      id: "group-single-cluster",
      title: "Single Compound Group With External I/O",
      category: "compound-groups",
      description: "External ingress -> 3-node grouped service cluster -> external egress.",
      elkGraph: root(
        "group-single-cluster",
        [
          node("ingress", 130, 48),
          {
            id: "cluster_a",
            layoutOptions: { "elk.padding": "[top=24,left=24,bottom=24,right=24]" },
            children: [node("auth"), node("api"), node("cache")],
            edges: [edge("g_e0", "auth", "api"), edge("g_e1", "api", "cache")],
          },
          node("egress", 130, 48),
        ],
        [edge("ext_in", "ingress", "auth"), edge("ext_out", "cache", "egress")],
      ),
      tags: ["groups", "compound"],
    },
    {
      id: "group-two-sibling-groups",
      title: "Two Communicating Sibling Groups",
      category: "compound-groups",
      description: "Frontend group communicating across boundaries with Backend group.",
      elkGraph: root(
        "group-two-sibling-groups",
        [
          {
            id: "grp_frontend",
            layoutOptions: { "elk.padding": "[top=24,left=24,bottom=24,right=24]" },
            children: [node("web", 130, 44), node("mobile", 130, 44), node("bff", 130, 44)],
            edges: [edge("fe0", "web", "bff"), edge("fe1", "mobile", "bff")],
          },
          {
            id: "grp_backend",
            layoutOptions: { "elk.padding": "[top=24,left=24,bottom=24,right=24]" },
            children: [node("orders", 130, 44), node("billing", 130, 44), node("db", 130, 44)],
            edges: [edge("be0", "orders", "db"), edge("be1", "billing", "db")],
          },
        ],
        [edge("x0", "bff", "orders"), edge("x1", "bff", "billing")],
      ),
      tags: ["groups", "compound", "cross-group"],
    },
    {
      id: "group-nested-2level",
      title: "Two-Level Nested Compound Hierarchy",
      category: "compound-groups",
      description: "Outer VPC container enclosing inner Subnet containers with cross-subnet traffic.",
      elkGraph: root(
        "group-nested-2level",
        [
          node("user", 120, 44),
          {
            id: "vpc",
            layoutOptions: { "elk.padding": "[top=24,left=24,bottom=24,right=24]" },
            children: [
              {
                id: "subnet_pub",
                layoutOptions: { "elk.padding": "[top=20,left=20,bottom=20,right=20]" },
                children: [node("alb", 120, 44), node("nat", 120, 44)],
              },
              {
                id: "subnet_priv",
                layoutOptions: { "elk.padding": "[top=20,left=20,bottom=20,right=20]" },
                children: [node("app1", 120, 44), node("app2", 120, 44), node("rds", 120, 44)],
                edges: [edge("p0", "app1", "rds"), edge("p1", "app2", "rds")],
              },
            ],
            edges: [edge("v0", "alb", "app1"), edge("v1", "alb", "app2"), edge("v2", "nat", "app2")],
          },
        ],
        [edge("u0", "user", "alb")],
      ),
      tags: ["groups", "nested"],
    },
    makeRandomDag("group-random-3clusters", "Random 3-Cluster Grouped DAG (n=21)", "compound-groups", 21, 1.6, 4001, {
      withGroups: 3,
    }),
  );

  return cases;
}
