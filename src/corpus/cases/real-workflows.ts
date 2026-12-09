import type { BenchmarkCase } from "../../types.js";
import { node, edge, port, root } from "../builders.js";

export function buildRealWorkflowCases(): BenchmarkCase[] {
  const cases: BenchmarkCase[] = [];

  cases.push(
    {
      id: "real-ai-rag-pipeline",
      title: "AI Agent RAG + Tool-Use Workflow (React Flow Style)",
      category: "real-workflows",
      description: "Realistic LLM workflow with query rewrite, parallel vector+BM25 retrieval, reranker, tool router, critic loop, and streaming output.",
      elkGraph: root(
        "real-ai-rag-pipeline",
        [
          node("user_input", 170, 56, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [port("ui_out", "EAST", 0)],
          }),
          node("guardrail_in", 170, 56, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [port("gi_in", "WEST", 0), port("gi_pass", "EAST", 0), port("gi_block", "EAST", 1)],
          }),
          node("query_rewrite", 175, 56, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [port("qr_in", "WEST", 0), port("qr_out", "EAST", 0)],
          }),
          node("vector_search", 175, 56, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [port("vs_in", "WEST", 0), port("vs_out", "EAST", 0)],
          }),
          node("bm25_search", 175, 56, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [port("bs_in", "WEST", 0), port("bs_out", "EAST", 0)],
          }),
          node("reranker", 170, 64, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [port("rr_in0", "WEST", 0), port("rr_in1", "WEST", 1), port("rr_out", "EAST", 0)],
          }),
          node("llm_planner", 190, 72, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [
              port("lp_in", "WEST", 0),
              port("lp_fb", "WEST", 1),
              port("lp_tool", "EAST", 0),
              port("lp_ans", "EAST", 1),
            ],
          }),
          node("tool_executor", 175, 56, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [port("te_in", "WEST", 0), port("te_out", "EAST", 0)],
          }),
          node("critic_eval", 170, 64, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [port("ce_in", "WEST", 0), port("ce_ok", "EAST", 0), port("ce_retry", "EAST", 1)],
          }),
          node("fallback_refusal", 175, 52, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [port("fr_in", "WEST", 0)],
          }),
          node("stream_response", 180, 56, {
            layoutOptions: { "elk.portConstraints": "FIXED_ORDER" },
            ports: [port("sr_in", "WEST", 0)],
          }),
        ],
        [
          edge("r0", "ui_out", "gi_in"),
          edge("r1", "gi_pass", "qr_in", { text: "safe", width: 38, height: 16 }),
          edge("r2", "gi_block", "fr_in", { text: "blocked", width: 56, height: 16 }),
          edge("r3", "qr_out", "vs_in"),
          edge("r4", "qr_out", "bs_in"),
          edge("r5", "vs_out", "rr_in0"),
          edge("r6", "bs_out", "rr_in1"),
          edge("r7", "rr_out", "lp_in"),
          edge("r8", "lp_tool", "te_in", { text: "tool_call", width: 62, height: 16 }),
          edge("r9", "te_out", "lp_fb"),
          edge("r10", "lp_ans", "ce_in"),
          edge("r11", "ce_retry", "lp_fb", { text: "revise", width: 48, height: 16 }),
          edge("r12", "ce_ok", "sr_in", { text: "pass", width: 38, height: 16 }),
        ],
      ),
      tags: ["real-workflow", "ai-workflow", "ports", "cyclic", "labels"],
    },
    {
      id: "real-cicd-release-dag",
      title: "CI/CD Multi-Stage Release Pipeline",
      category: "real-workflows",
      description: "Git push -> lint/typecheck/unit/wasm-build -> integration/security -> staging -> canary -> prod.",
      elkGraph: root(
        "real-cicd-release-dag",
        [
          node("git_push", 140, 44),
          node("lint", 130, 40),
          node("typecheck", 130, 40),
          node("rust_test", 140, 40),
          node("wasm_build", 140, 40),
          node("size_gate", 140, 40),
          node("e2e_suite", 150, 44),
          node("sec_scan", 140, 44),
          node("staging", 150, 48),
          node("canary", 150, 48),
          node("prod", 150, 48),
          node("notify", 130, 44),
        ],
        [
          edge("c0", "git_push", "lint"),
          edge("c1", "git_push", "typecheck"),
          edge("c2", "git_push", "rust_test"),
          edge("c3", "git_push", "wasm_build"),
          edge("c4", "wasm_build", "size_gate"),
          edge("c5", "lint", "e2e_suite"),
          edge("c6", "typecheck", "e2e_suite"),
          edge("c7", "rust_test", "e2e_suite"),
          edge("c8", "size_gate", "e2e_suite"),
          edge("c9", "rust_test", "sec_scan"),
          edge("c10", "e2e_suite", "staging"),
          edge("c11", "sec_scan", "staging"),
          edge("c12", "staging", "canary"),
          edge("c13", "canary", "prod"),
          edge("c14", "prod", "notify"),
          edge("c15", "canary", "notify"),
        ],
      ),
      tags: ["real-workflow", "ci-cd", "dag"],
    },
    {
      id: "real-etl-data-lineage",
      title: "Data Warehouse ETL Lineage Graph",
      category: "real-workflows",
      description: "Multi-source ingestion -> bronze -> silver joins -> gold marts -> BI/ML consumers.",
      elkGraph: root(
        "real-etl-data-lineage",
        [
          node("pg_cdc", 140, 42),
          node("kafka_events", 150, 42),
          node("stripe_api", 140, 42),
          node("s3_logs", 140, 42),
          node("brz_orders", 150, 44),
          node("brz_clicks", 150, 44),
          node("brz_payments", 150, 44),
          node("slv_sessions", 160, 48),
          node("slv_ledger", 160, 48),
          node("gld_revenue", 160, 48),
          node("gld_funnel", 160, 48),
          node("gld_features", 160, 48),
          node("bi_dash", 150, 44),
          node("ml_train", 150, 44),
          node("alerts", 140, 44),
        ],
        [
          edge("d0", "pg_cdc", "brz_orders"),
          edge("d1", "kafka_events", "brz_clicks"),
          edge("d2", "s3_logs", "brz_clicks"),
          edge("d3", "stripe_api", "brz_payments"),
          edge("d4", "brz_clicks", "slv_sessions"),
          edge("d5", "brz_orders", "slv_sessions"),
          edge("d6", "brz_orders", "slv_ledger"),
          edge("d7", "brz_payments", "slv_ledger"),
          edge("d8", "slv_ledger", "gld_revenue"),
          edge("d9", "slv_sessions", "gld_funnel"),
          edge("d10", "slv_sessions", "gld_features"),
          edge("d11", "slv_ledger", "gld_features"),
          edge("d12", "gld_revenue", "bi_dash"),
          edge("d13", "gld_funnel", "bi_dash"),
          edge("d14", "gld_features", "ml_train"),
          edge("d15", "gld_revenue", "alerts"),
        ],
      ),
      tags: ["real-workflow", "etl", "dag"],
    },
    {
      id: "real-microservices-grouped",
      title: "Grouped Cloud Microservices Architecture",
      category: "real-workflows",
      description: "Edge, Core Services, and Data Tier compound groups with cross-tier RPCs.",
      elkGraph: root(
        "real-microservices-grouped",
        [
          {
            id: "tier_edge",
            layoutOptions: { "elk.padding": "[top=24,left=24,bottom=24,right=24]" },
            children: [node("cdn", 120, 44), node("gateway", 140, 48), node("auth_svc", 140, 48)],
            edges: [edge("me0", "cdn", "gateway"), edge("me1", "gateway", "auth_svc")],
          },
          {
            id: "tier_core",
            layoutOptions: { "elk.padding": "[top=24,left=24,bottom=24,right=24]" },
            children: [
              node("catalog", 140, 48),
              node("cart", 140, 48),
              node("checkout", 140, 48),
              node("search", 140, 48),
            ],
            edges: [edge("mc0", "cart", "checkout"), edge("mc1", "catalog", "search")],
          },
          {
            id: "tier_data",
            layoutOptions: { "elk.padding": "[top=24,left=24,bottom=24,right=24]" },
            children: [node("postgres", 140, 48), node("redis", 140, 48), node("opensearch", 150, 48)],
          },
        ],
        [
          edge("mx0", "gateway", "catalog"),
          edge("mx1", "gateway", "cart"),
          edge("mx2", "gateway", "search"),
          edge("mx3", "catalog", "postgres"),
          edge("mx4", "checkout", "postgres"),
          edge("mx5", "cart", "redis"),
          edge("mx6", "auth_svc", "redis"),
          edge("mx7", "search", "opensearch"),
        ],
      ),
      tags: ["real-workflow", "groups", "microservices"],
    },
  );

  return cases;
}
