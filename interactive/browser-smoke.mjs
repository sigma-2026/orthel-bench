// CI uses Playwright's isolated headless browsers; no installed user browser or profile.
import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
const name = process.argv[2];
const driver = { chromium, firefox, webkit }[name];
if (!driver) throw new Error('Pass chromium, firefox, or webkit.');
const server = spawn(process.execPath, ['interactive/serve.mjs'], {
  env: { ...process.env, PORT: '0' }, stdio: ['ignore','pipe','inherit']
});
let browser;
try {
  const lines = createInterface({input: server.stdout});
  const timer = setTimeout(() => server.kill(), 30000);
  let port;
  try {
    for await (const line of lines) {
      port = line.match(/port: (\d+)/)?.[1];
      if (port) break;
    }
  } finally { clearTimeout(timer); }
  assert.ok(port, 'fixture server did not start');
  browser = await driver.launch({headless: true});
  const page = await browser.newPage({viewport:{width:1360,height:900}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + port);
  await page.waitForFunction(() => Number.isFinite(window.dragStats?.initialRouteMs));
  const card = page.getByText('Step 24', {exact:true});
  await card.scrollIntoViewIfNeeded();
  const box = await card.boundingBox();
  assert.ok(box);
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x,y); await page.mouse.down();
  await page.mouse.move(x+20,y+10,{steps:12}); await page.mouse.up();
  await page.waitForFunction(() => window.dragStats.reuse.length > 0);
  const {anchorErrors, empty, reuse} = await page.evaluate(() => window.dragStats);
  assert.equal(anchorErrors, 0); assert.equal(empty, 0);
  assert.ok(Math.min(...reuse) >= 79, 'unrelated routes should survive a local drag');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({browser:name,version:browser.version(),updates:reuse.length,anchorErrors,empty,minReused:Math.min(...reuse)}));
} finally {
  try { await browser?.close(); } finally {
    if (server.exitCode === null && server.signalCode === null) {
      const done = once(server, 'exit'); server.kill(); await done;
    }
  }
}
