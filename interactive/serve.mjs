import { createServer } from "node:http";
import { buildCanvas } from "./build-canvas.mjs";
const files = await buildCanvas();
const types = {
  "index.html": "text/html",
  "canvas.js": "text/javascript",
  "canvas.css": "text/css",
  "notices.txt": "text/plain",
};
const server = createServer((req, res) => {
  const key = req.url?.split("?")[0].slice(1) || "index.html";
  const data = files.get(key);
  if (!data) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.setHeader("Content-Type", types[key] + "; charset=utf-8");
  res.end(data);
});
server.listen(Number(process.env.PORT ?? 4187), "127.0.0.1", () =>
  console.log("React Flow benchmark:", server.address()),
);
