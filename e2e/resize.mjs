// The panel's resize handle can be grabbed across its whole width, and a drag resizes (QA 2026-12-11).
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
const handle = () => page.evaluate(() => {
  const sr = document.querySelector('gmail-bundles-panel').shadowRoot;
  const h = sr.querySelector('.resize'); const r = h.getBoundingClientRect();
  const y = r.top + r.height / 2;
  // Every column of the handle must be ours (the panel host), not Gmail's.
  const hits = [];
  for (let x = Math.ceil(r.left); x < r.right; x++) hits.push(document.elementFromPoint(x, y)?.tagName === 'GMAIL-BUNDLES-PANEL' && sr.elementFromPoint(x, y) === h);
  return { x: r.left + r.width / 2, y, w: r.width, hits: hits.filter(Boolean).length, slot: Math.round(document.querySelector('.gmail-bundles-slot').getBoundingClientRect().width) };
});
const h0 = await handle();
await page.mouse.move(h0.x, h0.y); await page.mouse.down(); await page.mouse.move(h0.x + 60, h0.y, { steps: 5 }); await page.mouse.up();
await page.waitForTimeout(300);
const h1 = await handle();
console.log(JSON.stringify(h0), '->', h1.slot);
if (h0.hits < h0.w - 1) console.log('FAIL part of the handle is covered');
if (h1.slot <= h0.slot) console.log('FAIL drag did not resize');
console.log('errors', errs);
await ctx.close();
