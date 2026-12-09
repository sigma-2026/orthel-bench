#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "================================================================"
echo "  orthel-bench — Full Automated Verification & Benchmark Suite  "
echo "================================================================"

echo ""
echo "[1/7] Static checks (tsc strict, isolation guard, rustfmt, clippy -D warnings)..."
pnpm lint

echo ""
echo "[2/7] Building native Rust verification & fuzz CLI..."
pnpm build:rust

echo ""
echo "[3/7] Running all 9 automated Vitest verification gates..."
pnpm test

echo ""
echo "[4/7] Running Rust native 1,000-graph + 2,000-malformed fuzz gate..."
pnpm rust:fuzz

echo ""
echo "[5/7] Running WASM 5,000-iteration linear memory leak stress check..."
pnpm memory

echo ""
echo "[6/7] Running full differential benchmark + shadow replay + HTML visual galleries..."
if [[ "${BUILD_PUBLIC_SITE:-0}" == "1" ]]; then pnpm build:site; else pnpm bench; fi
pnpm shadow -- --input ./traffic/sample-frontend-traffic.jsonl --out ./reports/shadow

echo ""
echo "[7/7] Exporting Multimodal Visual Review Pack (SoM PNGs + Position-Swapped Blind A/B PNGs)..."
pnpm visual:export -- --top 10 --out ./reports/visual

echo ""
echo "================================================================"
echo "  ALL VERIFICATION GATES PASSED!"
echo "  Visual Gallery:    $ROOT_DIR/reports/gallery.html"
echo "  Shadow Gallery:    $ROOT_DIR/reports/shadow/shadow-gallery.html"
echo "  Multimodal Pack:   $ROOT_DIR/reports/visual/AGENT_VISUAL_REVIEW.md"
echo "  (Run 'GEMINI_API_KEY=... pnpm visual:judge' for VLM A/B scoring)"
echo "================================================================"
