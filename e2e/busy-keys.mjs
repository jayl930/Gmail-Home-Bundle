// While Refresh reads the inbox pages (list frozen, or hidden behind a note), shortcut
// keys are dropped: e used to archive a row the user could not see (QA 2026-12-11).
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
await ctx.addInitScript(() => localStorage.setItem('fake-page-size', '4'));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2000);
await page.evaluate(() => { location.hash = '#inbox'; });
await page.waitForTimeout(3600);
// Let any missed-label fill finish (it holds the same busy flag).
await page.waitForTimeout(6000);
await page.click('div[act="20"]');
const pressed = [];
for (let i = 0; i < 25; i++) {
  // The list hides behind a note, or (Jay's pick A, 2026-12-12) stays frozen with body.gb-refreshing.
  const busy = await page.evaluate(() => !!document.getElementById('gb-arch-note') || document.body.classList.contains('gb-refreshing'));
  if (busy) { await page.evaluate(() => document.querySelector('tr.zA.btb')?.focus()); await page.keyboard.press('e'); pressed.push(i); }
  await page.waitForTimeout(150);
}
await page.waitForTimeout(3000);
const archived = await page.evaluate(() => data.filter((d) => d[5]).map((d) => d[1]));
console.log('pressed e during refresh', pressed.length, 'times; archived', JSON.stringify(archived), 'hash', await page.evaluate(() => location.hash));
if (!pressed.length) console.log('FAIL refresh note never showed');
if (archived.length) console.log('FAIL e during refresh archived hidden mail');
console.log('errors', errs);
await ctx.close();
