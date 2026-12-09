// Closing an attachment preview (Gmail adds ?projector=… to the open thread's hash)
// must not draw the bundle's row snapshot over the open email (Jay, 2026-12-09).
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, executablePath: '/usr/bin/google-chrome', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--headless=new'], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
const LIST = '#search/in%3Ainbox+has%3Anouserlabels';
const T = 'FMfcgzQfBGdKvhwXqLrTzWkPsJbNcMmD';
await page.evaluate((h) => { location.hash = h; }, LIST);
await page.waitForTimeout(3600);
// Like Gmail: a hash with a thread id shows the email in place of the list.
await page.evaluate((T) => addEventListener('hashchange', () => {
  const open = location.hash.includes(T);
  document.querySelector('table.F').style.display = open ? 'none' : '';
  document.getElementById('rd').style.display = open ? 'block' : 'none';
}), T);
const sample = async (ms) => page.evaluate((ms) => new Promise((res) => {
  let seen = 0; const end = Date.now() + ms;
  const id = setInterval(() => { if (document.getElementById('gb-snap')) seen++; if (Date.now() > end) { clearInterval(id); res(seen); } }, 20);
}), ms);
await page.evaluate((h) => { location.hash = h; }, `${LIST}/${T}`);
await page.waitForTimeout(1000);
await page.evaluate((h) => { location.hash = h; }, `${LIST}/${T}?projector=1&messagePartId=0.1`);
const onOpen = await sample(800);
await page.evaluate((h) => { location.hash = h; }, `${LIST}/${T}`);
const onClose = await sample(1500);
// Back to the list: the snapshot may stand in, and must be gone once rows are in.
await page.evaluate((h) => { location.hash = h; }, LIST);
await page.waitForTimeout(4000);
const after = await page.evaluate(() => !!document.getElementById('gb-snap'));
console.log(JSON.stringify({ snapFramesOnPreviewOpen: onOpen, snapFramesOnPreviewClose: onClose, snapLeftOnList: after, errs }));
const ok = onOpen === 0 && onClose === 0 && !after && !errs.length;
console.log(ok ? 'PASS' : 'FAIL');
await ctx.close();
process.exit(ok ? 0 : 1);
