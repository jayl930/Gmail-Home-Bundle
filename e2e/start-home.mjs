// A fresh load on the bare inbox lands on Home; a deep link stays (Jay, 2026-12-09).
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, executablePath: '/usr/bin/google-chrome', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--headless=new'], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
const active = () => page.evaluate(() => document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun[aria-selected=true] .name')?.textContent ?? null);
for (const start of ['#inbox', '', '#search/in%3Ainbox+has%3Anouserlabels', '#inbox/p2']) {
  await page.goto('https://mail.google.com/mail/u/0/' + start);
  await page.waitForTimeout(3500);
  console.log(JSON.stringify(start), '->', decodeURIComponent(await page.evaluate(() => location.hash)), 'active:', await active(), 'boot class:', await page.evaluate(() => document.body.classList.contains('gb-boot')));
}
console.log('errors', errs);
await ctx.close();
