import type { BenchmarkCase } from "../../types.js";
import { node as nd, edge as ed, root as rt } from "../builders.js";

export function buildBlindLabelCases(): BenchmarkCase[] {
  const cases: BenchmarkCase[] = [];

  cases.push(
    {
      id: "labels-dense-long-collision",
      title: "Dense Long-Text Edge Labels (Collision Stress)",
      category: "edge-labels",
      description: "Tightly packed fan-out and fan-in with wide 160px–210px condition labels.",
      elkGraph: rt(
        "labels-dense-long-collision",
        [
          nd("router", 150, 64),
          nd("b0", 140, 44),
          nd("b1", 140, 44),
          nd("b2", 140, 44),
          nd("b3", 140, 44),
          nd("join", 150, 64),
        ],
        [
          ed("e0", "router", "b0", { text: "tier == enterprise && region == us", width: 190, height: 20 }),
          ed("e1", "router", "b1", { text: "tier == pro && trial_active", width: 168, height: 20 }),
          ed("e2", "router", "b2", { text: "tier == starter || quota_low", width: 172, height: 20 }),
          ed("e3", "router", "b3", { text: "fallback_default_handler", width: 156, height: 20 }),
          ed("e4", "b0", "join", { text: "priority_queue_commit", width: 144, height: 18 }),
          ed("e5", "b1", "join", { text: "standard_queue_commit", width: 148, height: 18 }),
          ed("e6", "b2", "join", { text: "throttled_batch_commit", width: 152, height: 18 }),
          ed("e7", "b3", "join", { text: "audit_log_only_commit", width: 146, height: 18 }),
        ],
      ),
      tags: ["labels", "collision"],
    },
    {
      id: "labels-parallel-edges-labeled",
      title: "Parallel Multi-Edges All Carrying Labels",
      category: "edge-labels",
      description: "Four parallel edges between the same two nodes, each with its own label box.",
      elkGraph: rt(
        "labels-parallel-edges-labeled",
        [nd("producer", 160, 88), nd("consumer", 160, 88)],
        [
          ed("p0", "producer", "consumer", { text: "events.created", width: 96, height: 18 }),
          ed("p1", "producer", "consumer", { text: "events.updated", width: 98, height: 18 }),
          ed("p2", "producer", "consumer", { text: "events.deleted", width: 96, height: 18 }),
          ed("p3", "producer", "consumer", { text: "events.replayed", width: 102, height: 18 }),
        ],
      ),
      tags: ["labels", "multi-edge"],
    },
    {
      id: "labels-cyclic-feedback-labeled",
      title: "Labeled Bidirectional Feedback Loop",
      category: "edge-labels",
      description: "Forward and backward cyclic edges carrying distinct labels.",
      elkGraph: rt(
        "labels-cyclic-feedback-labeled",
        [nd("draft", 130, 48), nd("review", 130, 48), nd("publish", 130, 48)],
        [
          ed("f0", "draft", "review", { text: "submit_for_review", width: 112, height: 18 }),
          ed("b0", "review", "draft", { text: "request_changes", width: 108, height: 18 }),
          ed("f1", "review", "publish", { text: "approve_release", width: 106, height: 18 }),
          ed("b1", "publish", "draft", { text: "rollback_hotfix", width: 100, height: 18 }),
        ],
      ),
      tags: ["labels", "cyclic"],
    },
  );

  return cases;
}
