// The bundle header must not blink out while the emptied bundle is still on
// screen (QA 2026-12-12: after Shift+E it vanished for a frame before the next
// bundle's list arrived). Samples every frame from Shift+E until the hash moves.
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => { const t = document.createElement('div'); t.className = 'G-atb'; t.style.height = '40px'; document.querySelector('[role=main]').prepend(t); });
await page.waitForTimeout(2000);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
const start = await page.evaluate(() => location.hash);
await page.evaluate((start) => {
  window.__hh = [];
  const tick = () => {
    const bh = document.querySelector('gmail-bundles-header')?.shadowRoot?.querySelector('.bh');
    const onBundle = location.hash === start;
    if (onBundle) { window.__hh.push(!!bh); (window.__hd ??= []).push(bh ? bh.querySelector('h1')?.textContent : (document.querySelector('gmail-bundles-header') ? 'host-empty' : 'no-host')); }
    if (onBundle || window.__hh.length < 2) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}, start);
await page.evaluate(() => document.body.focus());
await page.keyboard.press('Shift+E');
await page.waitForTimeout(3800);
const frames = await page.evaluate(() => window.__hh);
const gaps = frames.filter((x) => !x).length;
console.log('frames on the emptied bundle', frames.length, 'without header', gaps, 'now', await page.evaluate(() => location.hash));
if (frames.length < 2) console.log('FAIL too few frames sampled');
if (gaps) console.log('FAIL header blinked out while the bundle was still on screen');
console.log('detail', JSON.stringify(await page.evaluate(() => window.__hd)));
console.log('errors', JSON.stringify(errs));
await ctx.close();
