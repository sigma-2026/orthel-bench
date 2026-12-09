// One esbuild entry for the isolated local drag fixture and its static Pages demo.
import { build } from "esbuild";
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";

export async function buildCanvas() {
  const root = resolve(process.env.ORTHEL_ROOT ?? "../orthel");
  const { outputFiles, metafile } = await build({
    entryPoints: ["interactive/canvas.jsx"],
    outdir: "dist",
    bundle: true,
    write: false,
    format: "esm",
    minify: true,
    metafile: true,
    legalComments: "eof",
    define: { "process.env.NODE_ENV": '"production"' },
    alias: {
      "@orthel/react-flow": resolve(root, "packages/react-flow/dist/index.js"),
      orthel: resolve(root, "packages/orthel/dist/index.js"),
    },
    external: ["node:*"],
  });
  const licenses = new Set([resolve("LICENSE"), resolve(root, "LICENSE")]);
  for (const input of Object.keys(metafile.inputs)) {
    if (!input.includes("node_modules/")) continue;
    let dir = dirname(resolve(input));
    while (!existsSync(resolve(dir, "package.json")) && dir !== dirname(dir))
      dir = dirname(dir);
    const path = [
      "LICENSE",
      "LICENSE.md",
      "LICENSE.txt",
      "LICENSE-MIT",
      "LICENSE-MIT.txt",
      "LICENSE-MIT.md",
      "LICENSE.md.txt",
    ]
      .map((f) => resolve(dir, f))
      .find(existsSync);
    // The compiler runtime omits its monorepo's MIT file from its npm tarball.
    if (!path && basename(dir) === "react-compiler-runtime")
      licenses.add(resolve("node_modules/react/LICENSE"));
    else if (path) licenses.add(path);
    else throw new Error("No license file for bundled package: " + dir);
  }
  const notices = [...licenses]
    .map((p) => basename(dirname(p)) + "\n\n" + readFileSync(p, "utf8"))
    .join("\n\n");
  const html =
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Drag lab · orthel Bench</title><link rel="license" href="./notices.txt"><link rel="stylesheet" href="./canvas.css"></head><body><div id="root"></div><script type="module" src="./canvas.js"></script></body></html>';
  return new Map([
    ["index.html", html],
    ["notices.txt", notices],
    ...outputFiles.map((f) => [basename(f.path), f.contents]),
  ]);
}
