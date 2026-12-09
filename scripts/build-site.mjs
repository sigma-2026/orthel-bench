// Publish only a freshly generated synthetic comparison and the drag fixture.
// Local traffic, reports/ and shadow galleries never enter this directory.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildCanvas } from "../interactive/build-canvas.mjs";
const site = resolve("dist/site");
rmSync(site, { recursive: true, force: true });
mkdirSync(resolve(site, "drag"), { recursive: true });
execFileSync("pnpm", ["exec", "tsx", "src/cli/run-bench.ts", "--public-site"], {
  stdio: "inherit",
});
for (const [name, data] of await buildCanvas())
  writeFileSync(resolve(site, "drag", name), data);
writeFileSync(resolve(site, ".nojekyll"), "");
