// View all keeps a list on screen while Gmail searches (QA 2026-12-12: the
// list sat blank for ~1.3s). The fixture draws the next list 800ms late.
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => { const t = document.createElement('div'); t.className = 'G-atb'; t.style.height = '40px'; document.querySelector('[role=main]').prepend(t); });
await page.waitForTimeout(2000);
const row = (n) => `[...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('${n}'))`;
await page.evaluate(`${row('Work')}.click()`);
await page.waitForTimeout(3800);
await page.evaluate(`${row('Work')}.querySelector('.pin').click()`);
await page.waitForTimeout(600);
await page.evaluate(() => localStorage.setItem('fake-route-delay', '800'));
// Count frames where neither Gmail's rows nor a snapshot is on screen.
const sample = () => page.evaluate(() => {
  window.__blank = 0; window.__n = 0;
  const end = performance.now() + 1500;
  const tick = () => {
    const real = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].some(r => r.offsetHeight > 0);
    const snap = !!document.querySelector('#gb-snap tr.zA');
    window.__n++; if (!real && !snap) window.__blank++;
    if (performance.now() < end) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const hdr = () => page.evaluate(() => document.querySelector('gmail-bundles-header')?.shadowRoot?.querySelector('.bh-btn')?.textContent ?? '');
for (const step of ['view all', 'back']) {
  await sample();
  await page.evaluate(() => document.body.focus());
  await page.keyboard.press('Shift+V');
  await page.waitForTimeout(1700);
  const r = await page.evaluate(() => [window.__blank, window.__n]);
  console.log(step, 'blank frames', r[0], 'of', r[1], 'hash', await page.evaluate(() => decodeURIComponent(location.hash)), 'button', await hdr());
  if (r[0] > 2) console.log(`FAIL ${step}: the list sat blank while Gmail searched`);
  await page.waitForTimeout(2500);
}
await page.evaluate(() => localStorage.removeItem('fake-route-delay'));
console.log('errors', JSON.stringify(errs));
await ctx.close();
