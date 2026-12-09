# Reading and reproducing the measurements

```mermaid
flowchart LR
  I["Original graphs / fixed seeds"] --> E["Pinned orthel: native + WASM"]
  I --> R["Reference engines via public APIs"]
  E --> V["Independent geometry + protocol checks"]
  R --> M["Routed geometry and timing comparison"]
  E --> M
  V --> O["JSON, SVG and blind review galleries"]
  M --> O
  C["React Flow canvas"] --> D["Real drag: handles and route reuse"]
```


| Metric | Definition here | A limitation |
|---|---|---|
| Crossings | Strict interior intersections of the routed polylines | Shared endpoints and collinear overlap are not crossings. Geometry has separate obstacle and attachment checks. |
| Width, bends, length | Tight node span, count of direction changes and sum of routed segment lengths per graph | Free endpoint faces and fixed handles are different constraints. Compare like with like. |
| Layout time | Warm SDK call including conversion where specified by the runner | Report hardware, versions, warmup and quantile. It does not include rendering. |
| Interactive latency | Input to React commit / next animation callback, plus route time and retained edge references | The next animation callback is not a presentation timestamp. WebKit automation is not a hardware Safari/iOS certification. |

`interactive/baselines/` contains frozen input hashes and per-graph geometry. `interactive/results/` holds dated measurements; their WASM hashes identify the measured binaries. `ORTHEL_REVISION` pins the engine for this checkout. For release evidence record `git rev-parse HEAD` in each repo and the SHA-256 of the built WASM. Build hosts can produce different binaries: check per-graph geometry separately from byte provenance.

The crossing/width baseline predates the bend baseline. Run both modes before making a quality claim. To compare two actual artifacts on the same host, pass `--previous /path/to/old.wasm` to `pnpm bench:dag`. Use `--save-baseline /path/to/new.json` **with** `--previous` only for an intentional baseline update. Include the reason and before/after per-graph report in review. Do not regenerate a baseline to clear a regression.

The sample JSONL and corpus are authored or generated test inputs. For a pilot, keep a JSONL file in an untracked private directory; one object per line, either the root graph or `{"id":"local-1","graph":{...}}`. Remove user text, internal identifiers, URLs and customer data. Reports can contain the input graph and labels. Visual export runs locally; optional model scoring sends review images to the selected provider and is outside this verification pipeline. Do not use it for private inputs without explicit authorization.

Comparators are installed in the harness only. The existing ELK-family black-box boundary calls its published API; do not inspect or redistribute upstream source, tests or option tables. d3-dag can emit non-orthogonal geometry, and Flatbush tests rectangle queries rather than routing. A score is meaningful only for the constraints of that experiment.
