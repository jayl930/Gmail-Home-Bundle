import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, executablePath: '/usr/bin/google-chrome', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--headless=new'], viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox'); await page.waitForTimeout(2500);
// Move "Roadmap" from Work to Receipts, and add Newsletters to "Flights"
await page.evaluate(() => { data[3][2] = ['Receipts', '3.Projects/1. On prem/Hmsec']; route(); });
await page.waitForTimeout(800);
await page.evaluate(() => { data[5][2] = ['Newsletters']; route(); });
await page.waitForTimeout(800);
const sr = 'gmail-bundles-panel';
await page.evaluate(() => document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.logtoggle').click());
await page.waitForTimeout(400);
console.log(await page.evaluate(() => document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.logbar').innerText.replace(/\s+/g, ' ')));
await page.locator(sr).screenshot({ path: '/tmp/log-panel.png' });
console.log('errors', errs);
await ctx.close();
