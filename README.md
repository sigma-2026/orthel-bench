# orthel-bench

Independent **Clean-Room Black-Box Verification, Differential Benchmarking & Visual Regression Harness** for [`orthel`](../orthel).

> **Clean-Room Firewall Notice**
>
> This repository lives **strictly outside** `../orthel` so that `../orthel` remains **100% Clean-Room (MIT OR Apache-2.0)** with zero EPL-2.0 / GPL / LGPL dependencies or source exposure.
>
> - `elkjs` is installed here **exclusively as an opaque black-box npm package** for contract parity, metric Pareto comparison, latency benchmarking, and side-by-side SVG visual review.
> - **Zero source code, option registries, or test fixtures** from Eclipse ELK / `elkjs` / `elk-models` are read, copied, or imported anywhere in this project.
> - Every test graph in `src/corpus/` and `traffic/` is 100% originally authored or deterministically generated from mathematical graph topologies.
> - Never merge dependencies or files from `orthel-bench` into `../orthel`.

---

## Verification Pillars Implemented

| # | Pillar | What It Guarantees | Automated Gate |
|---|---|---|---|
| 1 | **Cross-Boundary Golden Parity** | TS `codec.ts` ↔ Rust `orthel-abi` **byte-for-byte** `OTHL` v1 wire parity + Native Rust `orthel-core` ↔ `orthel-wasm` exact output parity | `tests/01-cross-boundary-golden.test.ts` |
| 2 | **Geometric & Topological Invariant Oracle + Property Fuzzing** | Independent mathematical verifier checking finite coords, ID completeness, zero node-node overlap, strict 90° orthogonality, zero zero-length segments, endpoint attachment, obstacle avoidance, port ordering, group containment across 60+ topologies + 1,000+ randomized graphs | `tests/02-invariants-property.test.ts` + Rust fuzzer |
| 3 | **Metamorphic Testing** | 4-direction rotation symmetry (`RIGHT`/`DOWN`/`LEFT`/`UP`), strict determinism, placement strategy parity (`balanced` vs `compact`), input order permutation resilience | `tests/03-metamorphic.test.ts` |
| 4 | **Shadow / Bypass Differential Testing (vs Black-Box `elkjs`)** | Replays ELK-JSON corpus & JSONL frontend traffic through both `elkjs` and `@orthel/elk-compat`: verifies **Contract Parity** (zero crashes/NaN, 100% ID preservation, valid schema) + **Metric Pareto Comparison** (crossings, bends, edge length, area, latency) | `tests/04-shadow-differential.test.ts` + `pnpm shadow` |
| 5 | **Multi-Step Incremental Mental-Map Churn** | 4 multi-step editing scripts (streaming AI agent nodes, mid-graph insertion/deletion, resize + feedback loop) comparing stateful `orthel` vs stateless `elkjs` on displacement, order inversion rate, and layout drift | `tests/05-mental-map-churn.test.ts` |
| 6 | **WASM Linear Memory Leak & Malformed Binary Fuzzing** | 2,000+ sustained WASM layout iterations asserting zero memory growth + 2,000+ malformed/truncated/corrupted `OTHL` v1 byte buffers sent to Rust `orthel-abi` & `orthel-wasm` asserting graceful error handling (zero panics/OOM) | `tests/06-wasm-memory-fuzz.test.ts` + `pnpm memory` |
| 7 | **High-Risk Blind Spots, 1k–2k Scale, `@orthel/react-flow` & Algorithm Matrix** | Dense long edge labels (with label-node & label-label collision checks), single-port 1:8/8:1 hyper fan-out/fan-in, 20-port short nodes, 3–4 level nested groups, dirty floats/1×1 nodes, conflicting cyclic `layerHint`, 1k–2k scale, `FlowLayoutSession` e2e, and `Layered`/`LongestPath`/`Tree`/`Force` matrix | `tests/07-edge-blindspots-and-reactflow.test.ts` |
| 8 | **Multimodal VLM Visual Judge & Before/After Visual Regression** | `@resvg/resvg-js` high-DPI PNG rasterizer, SoM diagnostic overlays, neutral **Position-Swapped Blind A/B** composites, 6-dimension Aesthetic Rubric VLM auto-judge (Gemini / OpenAI / Anthropic + offline Agent review pack), and baseline Before/After diffing | `tests/08-visual-pipeline.test.ts` + `pnpm visual:*` |
| 9 | **Bench Infrastructure Self-Tests** | Corpus integrity (unique IDs, category coverage, determinism), pluggable engine registry, WASM-handle instance binding, VLM retry/backoff, bounded concurrency, and resumable per-case cache | `tests/09-bench-infrastructure.test.ts` |

---

## Architecture

```text
src/
├── config/gates.config.ts     # SINGLE source of truth for every quality-gate threshold
├── types.ts                   # Shared domain types (NormalizedLayout, reports, metrics)
├── corpus/                    # 100% original fixtures (no upstream data)
│   ├── builders.ts            #   shared ELK-JSON builders (node/edge/port/root)
│   ├── generators.ts          #   seeded parametric generators (DAG/tree/chain/ladder/bipartite/large-scale)
│   ├── cases/*.ts             #   one file per category (edge-cases, trees, dags, cyclic, ports, ...)
│   ├── blindspots/*.ts        #   high-risk blind spots (labels, ports, deep groups, dirty data, scale)
│   ├── incremental.ts         #   multi-step Mental-Map scenarios (incl. 50-step long horizon)
│   └── topologies.ts          #   buildFullCorpus() aggregator
├── engines/                   # Everything that *runs* a layout engine
│   ├── registry.ts            #   LayoutEngineAdapter contract + registry (pluggable subject/reference)
│   ├── orthel-{loader,wasm,native}.ts
│   └── elkjs-blackbox.ts      #   the ONLY file allowed to import elkjs (enforced by `pnpm isolation`)
├── oracle/                    # Pure functions: normalize -> invariants -> metrics
├── shadow/                    # Differential replay (contract parity + Pareto metrics)
├── reports/                   # SVG renderer + HTML/Markdown galleries
├── visual/                    # PNG export, blind A/B, VLM judge/runner, before/after baseline diff
└── cli/                       # Thin entrypoints (no business logic)
rust/src/                      # Native companion: batch.rs, fuzz.rs, generator.rs, invariants.rs, malformed.rs, rng.rs
tests/01..09                   # One orthogonal verification dimension per suite
scripts/                       # verify-all.sh, check-isolation.mjs
.github/workflows/verify.yml   # CI: build orthel -> pnpm lint -> verify:all -> upload reports
```

**Adding a competitor/baseline engine:** implement `LayoutEngineAdapter` (`src/engines/registry.ts`),
call `registerEngine(...)`, and pass it as `runDifferentialCase(case, { reference })`.

**Tightening quality:** edit `src/config/gates.config.ts` only.

**Static gate:** `pnpm lint` = `tsc` (strict + unused checks) + clean-room isolation guard + `rustfmt --check` + `clippy -D warnings`.

---

## Quick Start

```bash
cd /Users/sigmaliu/github/orthel-bench
pnpm install

# Run EVERYTHING (build Rust CLI + all 9 test suites + Rust 1000-graph fuzzer + shadow replay + HTML visual gallery)
pnpm verify:all
```

## Individual Commands

| Command | Description |
|---|---|
| `pnpm build:rust` | Build native Rust verification & fuzz CLI (`target/release/orthel-bench-rs`) |
| `pnpm test` | Run all 9 automated Vitest verification suites |
| `pnpm test:golden` | Run Cross-Boundary TS ↔ Rust ↔ WASM parity suite |
| `pnpm test:invariants` | Run Geometric Invariant Oracle & Property-Based suite |
| `pnpm test:metamorphic` | Run Metamorphic symmetry & determinism suite |
| `pnpm test:shadow` | Run Black-Box `elkjs` vs `@orthel/elk-compat` contract & Pareto differential suite |
| `pnpm test:churn` | Run Multi-Step Mental-Map Churn suite |
| `pnpm test:memory` | Run WASM memory leak & malformed binary fuzz suite |
| `pnpm test:blindspots` | Run 7 blind-spot categories, 1k–2k scale, `@orthel/react-flow`, & full algorithm matrix |
| `pnpm test:infra` | Run bench self-tests (corpus integrity, engine registry, VLM retry/concurrency/cache) |
| `pnpm lint` | `tsc` strict + clean-room isolation guard + `rustfmt --check` + `clippy -D warnings` |
| `pnpm test:visual` | Run `@resvg/resvg-js` PNG export, Blind A/B debiasing, Rubric parser, & Before/After diff tests |
| `pnpm bench` | Run full benchmark suite & generate `reports/gallery.html`, `reports/report.json`, `reports/summary.md` |
| `pnpm shadow -- --input ./traffic/sample-frontend-traffic.jsonl` | Replay any recorded frontend ELK-JSON JSONL traffic through both engines |
| `pnpm memory` | Run standalone 5,000-iteration WASM linear memory leak & throughput stress check |
| `pnpm visual:export` | Rasterize Top-K SoM diagnostic PNGs + Position-Swapped Blind A/B PNG pairs + `AGENT_VISUAL_REVIEW.md` |
| `pnpm visual:judge` | Run 6-dim Aesthetic Rubric + Position-Swapped Blind A/B VLM Judge (`GEMINI_API_KEY` / `OPENAI_API_KEY` / `ANTHROPIC_API_KEY`) |
| `pnpm visual:baseline` | Save current `orthel` layout snapshot to `reports/baselines/latest.json` |
| `pnpm visual:diff` | Compare current `orthel` layouts vs saved baseline & render Before/After composite PNGs |
| `pnpm rust:fuzz` | Run standalone Rust native 1,000-graph property fuzzer + 2,000 malformed binary fuzz cases |
| `pnpm verify:all` | Full 7-stage end-to-end automated verification & multimodal export pipeline |

---

## Replaying Your Own Production Frontend Traffic (Shadow Bypass)

Dump your frontend's ELK JSON inputs to a `.jsonl` file (one JSON object per line, optionally `{ "id": "flow-123", "graph": { ... } }` or raw ELK root graph `{ "id": "root", "children": [...], "edges": [...] }`):

```bash
pnpm shadow -- --input /path/to/your-desensitized-traffic.jsonl --out ./reports/shadow-prod
```

This generates:
- `reports/shadow-prod/shadow-report.json` (machine-readable metrics & contract diffs)
- `reports/shadow-prod/shadow-summary.md` (PR-ready Markdown summary)
- `reports/shadow-prod/shadow-gallery.html` (side-by-side visual comparison sorted by largest metric delta)

---

## Environment Variables

- `ORTHEL_ROOT`: Path to the sibling `orthel` repository (default: `../orthel`).
