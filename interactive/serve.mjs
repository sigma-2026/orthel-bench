import { build } from "esbuild";
import { createServer } from "node:http";
import { resolve } from "node:path";
const root = resolve(process.env.ORTHEL_ROOT ?? "../orthel");
const { outputFiles } = await build({
  entryPoints: ["interactive/canvas.jsx"],
  outdir: "dist",
  bundle: true,
  write: false,
  format: "esm",
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
  alias: {
    "@orthel/react-flow": resolve(root, "packages/react-flow/dist/index.js"),
    orthel: resolve(root, "packages/orthel/dist/index.js"),
  },
  external: ["node:*"],
});
const html =
  '<!doctype html><html><head><meta charset="utf-8"><title>React Flow 13 · orthel drag lab</title><link rel="stylesheet" href="/canvas.css"></head><body style="margin:0;font:14px system-ui"><div id="root"></div><script type="module" src="/canvas.js"></script></body></html>';
const server = createServer((req, res) => {
  if (req.url?.split("?")[0] === "/") {
    res.setHeader("Content-Type", "text/html");
    res.end(html);
    return;
  }
  const file = outputFiles.find(
    (f) => req.url === "/" + f.path.split("/").at(-1),
  );
  if (!file) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.setHeader(
    "Content-Type",
    req.url.endsWith(".js") ? "text/javascript" : "text/css",
  );
  res.end(file.contents);
});
server.listen(Number(process.env.PORT ?? 4187), "127.0.0.1", () =>
  console.log("React Flow benchmark:", server.address()),
);
