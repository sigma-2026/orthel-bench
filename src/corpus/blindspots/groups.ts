import type { BenchmarkCase } from "../../types.js";
import { node as nd, edge as ed, root as rt } from "../builders.js";

export function buildBlindGroupCases(): BenchmarkCase[] {
  const cases: BenchmarkCase[] = [];

  cases.push(
    {
      id: "group-nested-3level-cloud",
      title: "3-Level Nested Cloud Hierarchy (Region -> VPC -> Subnet -> Pods)",
      category: "compound-groups",
      description: "Three levels of nested compound groups with cross-subnet and external ingress/egress edges.",
      elkGraph: rt(
        "group-nested-3level-cloud",
        [
          nd("internet", 120, 44),
          {
            id: "region_us",
            layoutOptions: { "elk.padding": "[top=24,left=24,bottom=24,right=24]" },
            children: [
              {
                id: "vpc_prod",
                layoutOptions: { "elk.padding": "[top=20,left=20,bottom=20,right=20]" },
                children: [
                  {
                    id: "subnet_dmz",
                    layoutOptions: { "elk.padding": "[top=16,left=16,bottom=16,right=16]" },
                    children: [nd("waf", 110, 40), nd("lb", 110, 40)],
                    edges: [ed("dmz0", "waf", "lb")],
                  },
                  {
                    id: "subnet_app",
                    layoutOptions: { "elk.padding": "[top=16,left=16,bottom=16,right=16]" },
                    children: [nd("pod_a", 110, 40), nd("pod_b", 110, 40)],
                  },
                  {
                    id: "subnet_db",
                    layoutOptions: { "elk.padding": "[top=16,left=16,bottom=16,right=16]" },
                    children: [nd("primary_db", 120, 40), nd("replica_db", 120, 40)],
                    edges: [ed("rep0", "primary_db", "replica_db")],
                  },
                ],
                edges: [
                  ed("v0", "lb", "pod_a"),
                  ed("v1", "lb", "pod_b"),
                  ed("v2", "pod_a", "primary_db"),
                  ed("v3", "pod_b", "replica_db"),
                ],
              },
            ],
          },
          nd("observability", 140, 44),
        ],
        [
          ed("ext0", "internet", "waf"),
          ed("ext1", "pod_a", "observability"),
          ed("ext2", "primary_db", "observability"),
        ],
      ),
      tags: ["groups", "nested-3level"],
    },
    {
      id: "group-nested-4level-deep",
      title: "4-Level Deep Nested Container Hierarchy",
      category: "compound-groups",
      description: "Four nested container levels (L1 -> L2 -> L3 -> L4) connected to root entry and exit nodes.",
      elkGraph: rt(
        "group-nested-4level-deep",
        [
          nd("entry", 110, 40),
          {
            id: "lvl1",
            layoutOptions: { "elk.padding": "[top=20,left=20,bottom=20,right=20]" },
            children: [
              nd("l1_side", 110, 40),
              {
                id: "lvl2",
                layoutOptions: { "elk.padding": "[top=18,left=18,bottom=18,right=18]" },
                children: [
                  {
                    id: "lvl3",
                    layoutOptions: { "elk.padding": "[top=16,left=16,bottom=16,right=16]" },
                    children: [
                      {
                        id: "lvl4",
                        layoutOptions: { "elk.padding": "[top=14,left=14,bottom=14,right=14]" },
                        children: [nd("core_a", 110, 40), nd("core_b", 110, 40)],
                        edges: [ed("c0", "core_a", "core_b")],
                      },
                    ],
                  },
                ],
              },
            ],
            edges: [ed("l1e", "l1_side", "core_a")],
          },
          nd("exit", 110, 40),
        ],
        [ed("e_in", "entry", "l1_side"), ed("e_in2", "entry", "core_a"), ed("e_out", "core_b", "exit")],
      ),
      tags: ["groups", "nested-4level"],
    },
    {
      id: "group-mixed-grouped-ungrouped",
      title: "Interleaved Grouped & Ungrouped Nodes In Shared Layers",
      category: "compound-groups",
      description: "Free ungrouped nodes interleaved across the same layers as two compound groups with cross-edges.",
      elkGraph: rt(
        "group-mixed-grouped-ungrouped",
        [
          nd("free_0", 120, 44),
          nd("free_mid", 120, 44),
          nd("free_end", 120, 44),
          {
            id: "grp_alpha",
            layoutOptions: { "elk.padding": "[top=20,left=20,bottom=20,right=20]" },
            children: [nd("a1", 120, 44), nd("a2", 120, 44)],
            edges: [ed("ga", "a1", "a2")],
          },
          {
            id: "grp_beta",
            layoutOptions: { "elk.padding": "[top=20,left=20,bottom=20,right=20]" },
            children: [nd("b1", 120, 44), nd("b2", 120, 44)],
            edges: [ed("gb", "b1", "b2")],
          },
          // Empty placeholder group node (0 children, explicit box size)
          nd("empty_group_placeholder", 140, 72, { children: [] }),
        ],
        [
          ed("x0", "free_0", "a1"),
          ed("x1", "free_0", "free_mid"),
          ed("x2", "free_0", "b1"),
          ed("x3", "free_mid", "a2"),
          ed("x4", "free_mid", "b2"),
          ed("x5", "a2", "free_end"),
          ed("x6", "b2", "free_end"),
          ed("x7", "free_mid", "empty_group_placeholder"),
        ],
      ),
      tags: ["groups", "empty-group", "mixed"],
    },
  );

  return cases;
}
