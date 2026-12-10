// "No label" must not count a labelled conversation that Gmail's per-email
// has:nouserlabels search lets in (Linear/"3 issues": its newest email lacks
// Work), and should try to fill that label in (a subject search for it).
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
const bun = () => page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('No label'))?.querySelector('.c')?.textContent?.trim());
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('No label')).click());
await page.waitForTimeout(4000);
const rows = await page.evaluate(() => [...document.querySelectorAll('tr.zA')].map(r => r.querySelector('.bog')?.textContent));
const routes = await page.evaluate(() => window.__routes.map(h => h));
console.log('rows on screen', rows, 'No label count', await bun());
let fail = false;
if (!rows.includes('3 issues')) { console.log('FAIL fixture: labelled conversation not in the No label search'); fail = true; }
if ((await bun()) !== '1') { console.log('FAIL No label count should be 1 (Flights only)'); fail = true; }
if (!routes.some(h => h.includes('subject:"3 issues"'))) { console.log('FAIL no attempt to fill the Work label in'); fail = true; }
console.log(fail ? '' : 'ok', 'errors', errs);
await ctx.close();
if (fail) process.exit(1);
