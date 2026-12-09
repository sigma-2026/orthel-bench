# orthel-bench

[简体中文](README.zh-CN.md) · [Layout Atlas](https://sigma-2026.github.io/orthel-bench/) · [Drag lab](https://sigma-2026.github.io/orthel-bench/drag/) · [MIT](LICENSE) · [Engine](https://github.com/sigma-2026/orthel)

An independent test and measurement harness for **orthel**. Use it to answer three different questions: Does the drawing obey the geometry contract? Did a change make the same graphs better or worse? Does the editor keep measured handles connected during a drag? It is a development tool, not a service to deploy or a runtime dependency of the engine.

[![Same-scale drawings of the hourglass DAG in orthel and elkjs](docs/gallery.svg)](https://sigma-2026.github.io/orthel-bench/)

## Reproduce a run

Install Node 22, pnpm 8.15.3, rustup and Binaryen 134. Clone both repositories **side by side**; the Rust manifest and TypeScript paths use that layout. Run from an empty parent directory:

```sh
git clone https://github.com/sigma-2026/orthel-bench.git
git clone https://github.com/sigma-2026/orthel.git
git -C orthel checkout --detach "$(cat orthel-bench/ORTHEL_REVISION)"
(cd orthel && pnpm install --frozen-lockfile && pnpm build)
cd orthel-bench
pnpm install --frozen-lockfile
pnpm verify:all
pnpm bench:dag --bends --check --json reports/bends.json --svg reports/bends.svg
```

The [Atlas](https://sigma-2026.github.io/orthel-bench/) opens on the hourglass DAG, with the two engines drawn at the same scale. Under the drawings, scroll the previews with a mouse wheel or swipe them on a phone; select a thumbnail to change the comparison. For a particular graph, open [All 75 cases](https://sigma-2026.github.io/orthel-bench/#catalog) to search or browse 11 collections, such as [ports & handles](https://sigma-2026.github.io/orthel-bench/#family=fixed-ports). Paging follows the current filter, and returning to the index keeps your place.

To review a run offline, open `reports/gallery.html`: it embeds the drawings and needs no server. Case details list individual warnings; Run summary and `reports/summary.md` cover the whole run.

To build the public demo locally, run `pnpm build:site` and serve `dist/site/`. It generates a fresh synthetic gallery and a drag lab; it never copies local replay reports.

`verify:all` runs the native property checks, WASM memory stress, Vitest suites, six sample replays and visual export. It does **not** call a paid model. Generated reports are local; the small frozen baselines and recorded measurements live in [interactive/](interactive/).

| Question | Run from this repository | How to read it |
|---|---|---|
| Did a public contract break? | `pnpm verify:all` | Inspect failing IDs and hard invariant errors first. Byte-level and geometric checks are different tests. |
| Did the new layout improve DAG quality? | `pnpm bench:dag --check`; add `--bends` or `--bends --free` | 94 crossing/width cases; 118 bend cases. Compares routed polylines on identical hashed inputs. Timing is machine-dependent. |
| What happens when I drag a card? | `pnpm bench:react-flow` | Open the printed localhost address; inspect `window.dragStats`. Try `/?size=32` for 1,024 nodes. |
| Does the same drag work across engines? | `pnpm exec playwright install chromium firefox webkit`, then `node interactive/browser-smoke.mjs firefox` (or `chromium`, `webkit`) | Checks a real handle drag, missing paths and retention on a 49-node fixture. No frame-time gate. Linux CI installs OS dependencies too. |
| Replay local inputs | `pnpm shadow -- --input /path/to/deidentified.jsonl --out ./reports/local` | Keep real data and reports private. [Data and methodology](METHODOLOGY.md). |

## What has been measured

| Recorded observation | Conditions |
|---|---|
| 96 of 118 default layouts reduced bends; 22 unchanged | Synthetic DAGs against the preceding engine; all 118 improved with explicitly movable faces. [Per-graph results](interactive/results/bends-default-2026-12-09.json). |
| Drag routing P95 3.4 ms; median 1,980 out of 1,984 edges reused | 38 updates across three local drags in desktop Chromium; no detached endpoint or empty route observed. [Trace settings and results](interactive/results/editing-2026-12-09.json). |

[Cross-browser run](interactive/results/browser-smoke-2026-12-09.json): on the 49-node / 84-edge fixture, Chromium, Firefox and WebKit each kept at least 80 old edges per update, with zero detached endpoints and zero empty routes. This is a correctness check on Linux, not a device performance claim.

A repeatable synthetic result is not evidence of a customer's long-running session. See [methodology, baseline updates and browser limits](METHODOLOGY.md), [contributing](CONTRIBUTING.md), [security](SECURITY.md) and the [changelog](CHANGELOG.md). The [MIT license](LICENSE) applies to this repository's original code and fixtures; externally installed tools retain their own licenses.
