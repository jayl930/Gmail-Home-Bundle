// An open email whose header shows other chips than its row (split view) must not make the log flicker (2026-12-09).
// Usage: node e2e/log-open.mjs <ext dir> e2e/fake-gmail.html [diff|same]
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
page.on('close', () => console.log('gmail page closed')); page.on('crash', () => console.log('gmail crashed'));
await page.goto('https://mail.google.com/mail/u/0/#inbox'); await page.waitForTimeout(2500);
const gear = () => page.evaluate(() => (async () => { const r = document.querySelector('gmail-bundles-panel').shadowRoot; r.querySelector('.foot .dots').click(); await new Promise((f) => setTimeout(f, 50)); [...r.querySelectorAll('.menu .mi')].find((b) => b.textContent.trim() === 'Settings').click(); })());
const [opt] = await Promise.all([ctx.waitForEvent('page'), gear()]);
opt.on('close', () => console.log('opt closed'));
await opt.waitForLoadState(); await opt.goto(opt.url().split('#')[0] + '#log'); await opt.waitForTimeout(800);
console.log('rows before', await opt.locator('tbody tr').count());
const mode = process.argv[4] || 'diff';
await page.evaluate((mode) => { const h = document.querySelector('h2.hP'); h.setAttribute('data-thread-perm-id', 'thread-f:1004'); h.insertAdjacentHTML('afterend', '<div class="hN" data-name="Receipts">Receipts</div>' + (mode === 'diff' ? '<div class="hN" data-name="Null">Null</div>' : '')); }, mode);
const seen = [];
for (let i = 0; i < 10; i++) { await page.evaluate(() => document.body.append(document.createElement('i'))).catch(e => console.log('eval fail', String(e).slice(0, 80))); await new Promise(r => setTimeout(r, 400)); seen.push(await opt.locator('tbody tr').count().catch(() => 'x')); }
console.log(mode, 'log rows over time', seen.join(' '));
// A real change on the open email (and its row) is logged once and stays.
await page.evaluate(() => { document.querySelector('h2.hP').insertAdjacentHTML('afterend', '<div class="hN" data-name="Work">Work</div>'); data[4][2] = ['Receipts', 'Work']; route(); });
const seen2 = [];
for (let i = 0; i < 6; i++) { await page.evaluate(() => document.body.append(document.createElement('i'))); await new Promise(r => setTimeout(r, 400)); seen2.push(await opt.locator('tbody tr').count()); }
console.log('after real change', seen2.join(' '), (await opt.locator('tbody tr').allInnerTexts()).map(t => t.replace(/\s+/g, ' ')));
// Undo: back where it started, entry dropped.
await page.evaluate(() => { document.querySelector('.hN[data-name=Work]').remove(); data[4][2] = ['Receipts']; route(); });
await new Promise(r => setTimeout(r, 1200));
console.log('after undo', await opt.locator('tbody tr').count());
await ctx.close(); process.exit(0);
