import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
const tabs0 = ctx.pages().length;
await page.waitForTimeout(2000);
const panel = () => page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].map(b => b.querySelector('.name').textContent + '=' + b.querySelector('.c').textContent).join(' '));
console.log('start', await panel());
// 1) e on a row in the list archives just that row
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(1500);
await page.keyboard.press('#');
await page.waitForTimeout(1200);
console.log('after e: rows', await page.evaluate(() => [...document.querySelectorAll('tr.zA')].map(r => r.querySelector('.bog').textContent)), await panel());
// 1b) d does the same as #, and never opens Gmail's compose tab
await page.keyboard.press('d');
await page.waitForTimeout(1200);
console.log('after d: rows', await page.evaluate(() => [...document.querySelectorAll('tr.zA')].map(r => r.querySelector('.bog').textContent)), await panel(), 'new tabs', ctx.pages().length - tabs0);
if (ctx.pages().length !== tabs0) console.log('FAIL: d opened a new tab');
// 2) Shift+D archives the rest and moves on
await page.keyboard.press('Shift+D');
const samples = [];
for (let t = 0; t < 14; t++) { samples.push(await page.evaluate(() => [document.body.className.match(/gb-arch-\w+/g)?.join('+') ?? '-', getComputedStyle(document.querySelector('tr.zA') ?? document.body).opacity, !!document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun.leaving')].join('/'))); await page.waitForTimeout(100); }
console.log('motion', samples.join(' '));
await page.waitForTimeout(1600);
console.log('after Shift+D: hash', await page.evaluate(() => decodeURIComponent(location.hash)), await panel());
// 3) from the panel: ← then Shift+D on the highlighted bundle
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(300);
await page.keyboard.press('Shift+D');
await page.waitForTimeout(3500);
console.log('panel Shift+D: hash', await page.evaluate(() => decodeURIComponent(location.hash)), await panel(), 'focus', await page.evaluate(() => document.activeElement.tagName));
console.log('errors', errs);
await ctx.close();
