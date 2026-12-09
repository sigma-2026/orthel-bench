#!/usr/bin/env node
// Clean-room isolation guard for orthel-bench.
// 1. `elkjs` may only be imported from src/engines/elkjs-blackbox.ts (opaque black-box boundary).
// 2. No bench source may read inside node_modules/elkjs (no peeking at upstream sources/fixtures).
// 3. The sibling orthel repo must not depend on / reference orthel-bench or elkjs.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const orthelRoot = process.env.ORTHEL_ROOT ? resolve(process.env.ORTHEL_ROOT) : resolve(root, "../orthel");
const ALLOWED = new Set(["src/engines/elkjs-blackbox.ts"]);
const problems = [];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (["node_modules", "target", ".git", "dist"].includes(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|mjs|js)$/.test(name)) out.push(p);
  }
  return out;
}

for (const dir of ["src", "tests", "scripts", "interactive"]) {
  for (const file of walk(join(root, dir))) {
    const rel = relative(root, file);
    if (rel === "scripts/check-isolation.mjs") continue;
    const text = readFileSync(file, "utf8");
    const importsElk = /from\s+["']elkjs(\/[^"']*)?["']|import\(\s*["']elkjs|require\(\s*["']elkjs/.test(text);
    if (importsElk && !ALLOWED.has(rel)) problems.push(`${rel}: imports elkjs outside the black-box boundary`);
    if (/node_modules\/elkjs/.test(text)) {
      problems.push(`${rel}: references node_modules/elkjs internals`);
    }
  }
}

if (existsSync(orthelRoot)) {
  for (const f of [
    "package.json",
    "Cargo.toml",
    "packages/orthel/package.json",
    "packages/elk-compat/package.json",
    "packages/react-flow/package.json",
  ]) {
    const p = join(orthelRoot, f);
    if (!existsSync(p)) continue;
    const t = readFileSync(p, "utf8");
    if (/orthel-bench|"elkjs"|\belkjs\s*=/.test(t)) problems.push(`orthel/${f}: references orthel-bench or elkjs`);
  }
  try {
    const status = execFileSync("git", ["-C", orthelRoot, "status", "--porcelain"], { encoding: "utf8" }).trim();
    if (status) {
      // Local edits to orthel are normal during development (bench itself never writes there),
      // so this is only a hard failure when explicitly requested (e.g. CI on a pristine checkout).
      const msg = `orthel working tree has uncommitted changes (${status.split("\n").length} files)`;
      if (process.env.REQUIRE_CLEAN_ORTHEL === "1") problems.push(msg);
      else console.warn(`[isolation] note: ${msg}`);
    }
  } catch {
    /* not a git checkout; ignore */
  }
}

if (problems.length) {
  console.error("[isolation] FAILED:\n - " + problems.join("\n - "));
  process.exit(1);
}
console.log("[isolation] OK: elkjs confined to black-box adapter; orthel repo has no bench/elkjs coupling.");
