// Undo of a delete in a bundle: Gmail doesn't put the conversation back in
// the search list, so it looked like a label search had missed it, and the
// label "fill in" ran with Gmail's label menu and a subject: search on
// screen (QA 2026-12-12). Now the bundle's search simply runs again.
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
const rows = () => page.evaluate(() => [...document.querySelectorAll('tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none').length);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
const n0 = await rows();
await page.evaluate(() => { window.__routes = []; });
await page.keyboard.press('#');
await page.waitForTimeout(1200);
const n1 = await rows();
await page.keyboard.press('z');
await page.waitForTimeout(6000);
const n2 = await rows();
const routes = await page.evaluate(() => window.__routes);
console.log(JSON.stringify({ n0, n1, n2, routes }));
if (n1 !== n0 - 1) console.log('FAIL # did not delete the row');
if (routes.some(r => /subject:/.test(r))) console.log('FAIL undo started the label fill-in (subject: search)');
if (n2 !== n0) console.log('FAIL the conversation back from Undo is not in the list');
console.log('errors', errs);
await ctx.close();
