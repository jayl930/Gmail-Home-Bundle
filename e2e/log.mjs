import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox'); await page.waitForTimeout(2500);
// Move "Roadmap" from Work to Receipts, and add Newsletters to "Flights"
await page.evaluate(() => { data[3][2] = ['Receipts', '3.Clients/1. Active/Acme']; route(); });
await page.waitForTimeout(800);
await page.evaluate(() => { data[5][2] = ['Newsletters']; route(); });
await page.waitForTimeout(800);
// The log lives on the options page now (0.2.20): open it from Settings in the panel's ··· menu.
const gear = () => page.evaluate(() => (async () => { const r = document.querySelector('gmail-bundles-panel').shadowRoot; r.querySelector('.foot .dots').click(); await new Promise((f) => setTimeout(f, 50)); [...r.querySelectorAll('.menu .mi')].find((b) => b.textContent.trim() === 'Settings').click(); })());
const [opt] = await Promise.all([ctx.waitForEvent('page'), gear()]);
await opt.waitForLoadState();
await opt.goto(opt.url().split('#')[0] + '#log');
await opt.waitForTimeout(800);
console.log('logged', await opt.locator('.menu .n').textContent(), [...(await opt.locator('tbody tr').allInnerTexts())].map((t) => t.replace(/\s+/g, ' ')));
await opt.screenshot({ path: '/tmp/log-options.png' });
// Recording off: a further change is not logged.
await opt.locator('label.row', { hasText: 'Record label changes' }).click(); // (comment this out to see the row added)
await page.waitForTimeout(500);
await page.evaluate(() => { data[1][2] = ['Receipts']; route(); });
await page.waitForTimeout(1200);
console.log('rows with recording off (same as before)', await opt.locator('tbody tr').count());
console.log('errors', errs);
await ctx.close();
