// e (or d) on the last mail of a bundle finishes the bundle like Shift+E:
// it goes on to the next bundle instead of leaving Gmail's bare
// "No messages matched" search with no bundle or header (QA 2026-12-12).
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
const open = (name) => page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(n)).click(), name);
const state = () => page.evaluate(() => ({
  hash: decodeURIComponent(location.hash),
  inBundle: document.body.classList.contains('gb-in-bundle'),
  rows: [...document.querySelectorAll('tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none').length,
  on: document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun.on')?.textContent || '',
}));
await open('Receipts');
await page.waitForTimeout(3800);
const before = await state();
await page.keyboard.press('e');
await page.waitForTimeout(4500);
const after = await state();
console.log(JSON.stringify({ before, after }));
if (before.rows !== 1 || !/receipts/i.test(before.hash)) console.log('FAIL Receipts should open with one mail');
if (/Receipts/i.test(after.hash) || !after.inBundle || !after.on || after.rows === 0) console.log('FAIL e on the last mail did not move on to the next bundle');
console.log('errors', errs);
await ctx.close();
