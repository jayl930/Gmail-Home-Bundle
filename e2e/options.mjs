// Options page: Settings in the panel's ··· menu opens it on this account; a change there reaches the open Gmail tab.
// node e2e/options.mjs <ext dir> <fake-gmail.html> <out dir>
import { chromium } from 'playwright';
import fs from 'node:fs';
const [ext, fx, out] = process.argv.slice(2);
const fixture = fs.readFileSync(fx, 'utf8');
const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
const sr = (sel) => page.evaluate((s) => !!document.querySelector('gmail-bundles-panel').shadowRoot.querySelector(s), sel);
const names = () => page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun .name')].map((n) => n.textContent));
console.log('log bar gone', !(await sr('.logbar')), 'more', await sr('.foot .dots'));
console.log('bundles before', await names());
await page.locator('gmail-bundles-panel').screenshot({ path: out + '/panel-footer.png' });
const [opt] = await Promise.all([ctx.waitForEvent('page'), page.evaluate(() => (async () => { const r = document.querySelector('gmail-bundles-panel').shadowRoot; r.querySelector('.foot .dots').click(); await new Promise((f) => setTimeout(f, 50)); [...r.querySelectorAll('.menu .mi')].find((b) => b.textContent.trim() === 'Settings').click(); })())]);
await opt.waitForLoadState();
await opt.waitForTimeout(800);
opt.on('pageerror', (e) => errs.push('options: ' + e));
console.log('options url', opt.url().replace(/^chrome-extension:\/\/[^/]+/, ''), 'shows account', await opt.evaluate(() => !!document.querySelector('main section')));
await opt.goto(opt.url().split('#')[0] + '#bundles');
await opt.waitForTimeout(500);
await opt.locator('label.row', { hasText: 'Show a No label bundle' }).click();
await page.waitForTimeout(800);
console.log('bundles after hiding No label', await names());
await opt.locator('label.row', { hasText: 'Show a No label bundle' }).click();
await page.waitForTimeout(800);
console.log('bundles after showing it again', await names());
// second gear click reuses the tab
const before = ctx.pages().length;
await page.bringToFront();
await page.evaluate(() => (async () => { const r = document.querySelector('gmail-bundles-panel').shadowRoot; r.querySelector('.foot .dots').click(); await new Promise((f) => setTimeout(f, 50)); [...r.querySelectorAll('.menu .mi')].find((b) => b.textContent.trim() === 'Settings').click(); })());
await page.waitForTimeout(1000);
console.log('tabs before/after second click', before, ctx.pages().length);
console.log('errors', errs);
await ctx.close();
