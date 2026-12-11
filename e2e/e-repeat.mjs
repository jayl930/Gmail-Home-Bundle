// e, then e again: Gmail leaves focus on the page after an archive, and the
// second e must still archive the row under Gmail's cursor (QA 2026-12-11).
// Same for d after an archive.
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2000);
await page.evaluate(() => { location.hash = '#inbox'; });
await page.waitForTimeout(1500);
const rows = () => page.evaluate(() => [...document.querySelectorAll('tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none').length);
const focus = () => page.evaluate(() => document.activeElement.tagName);
const n0 = await rows();
await page.keyboard.press('e');
await page.waitForTimeout(1200);
const n1 = await rows(), f1 = await focus();
await page.keyboard.press('e');
await page.waitForTimeout(1200);
const n2 = await rows(), f2 = await focus();
await page.keyboard.press('d');
await page.waitForTimeout(1200);
const n3 = await rows();
console.log('rows', n0, n1, n2, n3, 'focus after archive', f1, f2);
if (f1 !== 'BODY') console.log('FAIL fixture should leave focus on the page after an archive');
if (!(n1 === n0 - 1 && n2 === n0 - 2 && n3 === n0 - 3)) console.log('FAIL e/d after an archive did not act on the cursor row');
console.log('errors', errs);
await ctx.close();
