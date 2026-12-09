// Run after pnpm build:site. Use the same /orthel-bench/ URL prefix as Pages.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { chromium } from "playwright";

const root = new URL("../dist/site/", import.meta.url);
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  const file =
    path === "/orthel-bench/"
      ? "index.html"
      : path.match(/^\/orthel-bench\/(plates\/[a-z0-9-]+\.html)$/)?.[1];
  try {
    if (!file) throw new Error("Not in gallery");
    const bytes = await readFile(new URL(file, root));
    res
      .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
      .end(bytes);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const url = "http://127.0.0.1:" + server.address().port + "/orthel-bench/";
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1120, height: 720 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const requests = [],
    errors = [];
  page.on("request", (req) => {
    if (req.url().includes("/plates/")) requests.push(req.url());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  const cards = page.locator("#contact-sheet [data-card]");
  const total = await page.locator("template[data-id]").count();
  const strip = page.locator("#strip-track");
  await page.locator("#case .compare").waitFor();
  assert.equal(await page.locator("#case-catalog").isVisible(), false);
  assert.equal(await page.locator("#case .drawing svg").count(), 2);
  assert.equal(await strip.locator("a").count(), total);
  assert.equal(
    requests.length,
    1,
    "the landing page should load only the opening case",
  );
  await page.locator("#case-link").click();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    url + "#case=dag-hourglass-layers",
  );

  await strip.hover();
  await page.mouse.wheel(0, 460);
  await page.waitForFunction(
    () => document.querySelector("#strip-track").scrollLeft > 0,
  );
  await page.locator("#strip-next").click();
  assert.equal(
    requests.length,
    1,
    "browsing previews must not load or switch drawings",
  );
  const pick = strip.locator('a[href="#case=cyclic-state-machine"]');
  await pick.click();
  await page.waitForFunction(
    () =>
      document.querySelector("#case-details code")?.textContent ===
      "cyclic-state-machine",
  );
  assert.equal(await pick.getAttribute("aria-current"), "page");
  await page.goBack();
  await page.waitForFunction(
    () =>
      document.querySelector("#case-details code")?.textContent ===
      "dag-hourglass-layers",
  );
  await page.locator("#all-cases").click();
  await page.locator("#case-catalog").waitFor();
  assert.equal(await cards.count(), total);
  requests.length = 0;
  // A direct link to the full index still does not fetch a drawing.
  await page.reload();
  assert.equal(
    requests.length,
    0,
    "the index should not request detailed drawings",
  );
  // Simulate a tab opened before a new Pages release. The old version tag
  // must resolve to a file in the current deployment and to the same case.
  const oldIndexSrc = new URL(
    await page
      .locator('template[data-id="dag-hourglass-layers"]')
      .getAttribute("data-src"),
    url,
  );
  assert.equal(
    oldIndexSrc.pathname,
    "/orthel-bench/plates/dag-hourglass-layers.html",
  );
  assert.ok(oldIndexSrc.searchParams.has("v"));
  oldIndexSrc.searchParams.set("v", "previous-build");
  const previous = await page.request.get(oldIndexSrc.href);
  assert.equal(previous.status(), 200);
  assert.ok(
    (await previous.text()).includes("<code>dag-hourglass-layers</code>"),
  );
  const family = page.locator('[data-family="fixed-ports"]');
  const familyCount = Number(await family.locator("small").textContent());
  await family.click();
  await page.waitForFunction(
    (n) => document.querySelectorAll("[data-card]").length === n,
    familyCount,
  );
  await page.locator("#search").fill("no-such-case");
  await page.locator("#empty").waitFor({ state: "visible" });
  await page.locator("#clear").click();
  await page.waitForFunction(
    (n) => document.querySelectorAll("[data-card]").length === n,
    total,
  );
  const card = cards.nth(Math.floor(total / 2));
  await card.scrollIntoViewIfNeeded();
  const y = await page.evaluate(() => scrollY);
  assert.ok(y > 0);
  await card.click();
  await page.locator("#case .compare").waitFor();
  assert.equal(requests.length, 1);
  await page.locator("#back-to-cases").click();
  await page.locator("#case-catalog").waitFor({ state: "visible" });
  assert.ok(
    Math.abs((await page.evaluate(() => scrollY)) - y) <= 2,
    "should return to the same row",
  );

  const hourglass = "dag-hourglass-layers",
    id = "real-ai-rag-pipeline";
  await page.goto(url + "#case=" + hourglass);
  await page.locator("#case .compare").waitFor();
  const sizes = await page
    .locator("#case .drawing svg")
    .evaluateAll((svgs) =>
      svgs.map((s) => [s.viewBox.baseVal.width, s.viewBox.baseVal.height]),
    );
  assert.equal(sizes.length, 2);
  assert.deepEqual(sizes[0], sizes[1]);
  await page.locator("#case .expand").first().click();
  await page.locator("#drawing-in").click();
  assert.ok(await page.locator("#drawing-dialog").isVisible());
  await page.keyboard.press("Escape");
  await page.locator("#bridges-toggle").click();
  assert.equal(
    await page.locator("#bridges-toggle").getAttribute("aria-pressed"),
    "true",
  );

  // Hold one drawing in flight, then navigate away. The late result must not replace the next drawing.
  const nextSrc = await page
    .locator('template[data-id="' + id + '"]')
    .getAttribute("data-src");
  const target = new URL(nextSrc, url).href;
  let release;
  const inFlight = page.waitForRequest(target);
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(target, async (route) => {
    await gate;
    await route.continue();
  });
  await page.locator("#next").click();
  await inFlight;
  const response = page.waitForResponse(target);
  await page.locator("#next").click();
  const nextId = new URLSearchParams(new URL(page.url()).hash.slice(1)).get(
    "case",
  );
  assert.notEqual(nextId, id);
  await page.locator("#case .compare").waitFor();
  release();
  await (await response).finished();
  assert.equal(
    await page.locator("#case-details .info code").textContent(),
    nextId,
  );
  await page.unroute(target);

  await page.reload();
  await page.locator("#case .compare").waitFor();
  assert.equal(
    await page.locator("#case-details .info code").textContent(),
    nextId,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url + "#family=fixed-ports");
  await page.waitForFunction(
    (n) => document.querySelectorAll("[data-card]").length === n,
    familyCount,
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const first = await cards.nth(0).boundingBox(),
    second = await cards.nth(1).boundingBox();
  assert.equal(
    first.y,
    second.y,
    "two thumbnails should fit across a mobile screen",
  );

  await page.goto(url + "#case=stress-scale-2000");
  await page.locator("#case .compare").waitFor();
  assert.equal(await page.locator("#case .drawing svg").count(), 1);
  assert.ok(
    (await page.locator("#case").textContent()).includes("No reference"),
  );
  await page.goto(url + "#family=fixed-ports");
  await cards.first().click();
  await page.locator("#case .compare").waitFor();
  assert.equal(await strip.locator("a").count(), familyCount);
  await page.locator("#back-to-cases").click();
  await page.locator("#case-catalog").waitFor();
  assert.equal(await cards.count(), familyCount);
  await page.locator("#all-cases").click();
  await page.waitForFunction(
    (n) => document.querySelectorAll("[data-card]").length === n,
    total,
  );
  await page.goto(url);
  await page.locator("#case .compare").waitFor();
  assert.equal(await strip.locator("a").count(), total);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const offline = new URL("../reports/gallery.html", import.meta.url);
  await page.goto(offline.href);
  await page.locator("#case .compare").waitFor();
  assert.equal(await page.locator("template[data-src]").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "Atlas navigation verified: " +
      total +
      " cases, comparison-first landing, scrollable previews, on-demand plates, return position, deep links, offline and mobile views.",
  );
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
