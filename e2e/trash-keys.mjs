// In Trash and Spam, e, d and # are Gmail's own (QA 2026-12-11): e used to
// slide the row out though nothing happened, and leave it ticked; d would
// have sent # (delete forever in Trash).
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2000);
for (const view of ['#trash', '#spam']) {
  await page.evaluate((v) => { location.hash = v; window.__keys = []; }, view);
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelector('tr.zA.btb')?.focus());
  const n0 = await page.evaluate(() => document.querySelectorAll('tr.zA').length);
  await page.keyboard.press('e');
  await page.keyboard.press('d');
  await page.waitForTimeout(1200);
  const st = await page.evaluate(() => ({
    n: document.querySelectorAll('tr.zA').length,
    out: document.querySelectorAll('tr.zA[data-gb-out]').length,
    ticked: document.querySelectorAll('tr.zA [role=checkbox][aria-checked=true]').length,
    sent: (window.__keys || []).filter((k) => k.endsWith(':false')),
  }));
  console.log(view, n0, JSON.stringify(st));
  if (st.out || st.ticked || st.n !== n0 || st.sent.length) console.log('FAIL', view, 'e/d should not act here');
}
console.log('errors', errs);
await ctx.close();
