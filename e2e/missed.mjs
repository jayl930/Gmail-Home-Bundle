import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, executablePath: '/usr/bin/google-chrome', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--headless=new'], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500); // after the move to Home has settled
const count = () => page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work'))?.querySelector('.c')?.textContent);
console.log('inbox: Work count', await count());
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work')).click());
await page.waitForTimeout(4000);
console.log('hash', await page.evaluate(() => decodeURIComponent(location.hash)));
console.log('rows', await page.evaluate(() => [...document.querySelectorAll('tr.zA')].map(r => r.querySelector('.bog').textContent)));
console.log('Work count', await count());
// archive simulation: remove a row from the list, count should drop and no re-navigation
const routesBefore = await page.evaluate(() => window.__routes.length);
await page.evaluate(() => document.querySelector('tr.zA').remove());
await page.waitForTimeout(1500);
console.log('after archive: Work count', await count(), 'extra navigations', (await page.evaluate(() => window.__routes.length)) - routesBefore);
console.log('errors', errs);
await ctx.close();
