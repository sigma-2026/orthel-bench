# Contributing

Follow the [sibling-checkout setup](README.md#reproduce-a-run). Add a minimal original fixture or deterministic seed and document its expected invariant. Keep third-party engines behind their public black-box interfaces. Never copy upstream fixtures or implementation; do not introduce a runtime dependency into orthel.

Run `pnpm verify:all` and the applicable DAG/browser checks before submitting. For a changed baseline, include both source commits, the WASM hash, the before/after per-graph data and an explanation of exceptions. Costs and browser timings vary by host. Submit only material you can distribute under the [MIT License](LICENSE); separate any third-party notices. Do not attach private traffic.
