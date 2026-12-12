// A bundle that comes back (Undo after Shift+E) folds into the panel instead
// of pushing the rows below down at once (QA 2026-12-12: they jumped 35px).
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
// The first load lands on Home: the panel reads the inbox list.
await page.evaluate(() => { location.hash = '#inbox'; });
await page.waitForTimeout(3800);
const setNews = (v) => page.evaluate((v) => { for (const d of data) if (d[2].includes('Newsletters')) d[5] = v; route(); }, v);
await setNews(1);
await page.waitForTimeout(2000);
const names = () => page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].map(b => b.querySelector('.name')?.textContent));
console.log('gone', JSON.stringify(await names()));
// Watch the rows below Newsletters' spot: they should glide, not jump a whole row.
await page.evaluate(() => {
  window.__steps = [];
  const sr = document.querySelector('gmail-bundles-panel').shadowRoot;
  const last = () => [...sr.querySelectorAll('.bun')].at(-1);
  let prev = last().getBoundingClientRect().top;
  const end = performance.now() + 4000;
  const tick = () => {
    const y = last().getBoundingClientRect().top;
    if (y !== prev) window.__steps.push(Math.round(y - prev));
    prev = y;
    if (performance.now() < end) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
await setNews(0);
await page.waitForTimeout(4000);
const steps = await page.evaluate(() => window.__steps);
console.log('back', JSON.stringify(await names()), 'last row moves', JSON.stringify(steps));
if (!(await names()).includes('Newsletters')) console.log('FAIL Newsletters did not come back');
if (Math.max(0, ...steps) > 20) console.log('FAIL rows below jumped instead of gliding');
console.log('errors', JSON.stringify(errs));
await ctx.close();
