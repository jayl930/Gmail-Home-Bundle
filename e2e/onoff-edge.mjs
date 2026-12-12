// Turning bundles off and on: the list must not jump at the start or end of
// the panel's slide (QA 2026-12-12: it snapped 16px when Gmail's gutter came
// back after the panel was gone, and the other way on turn-on).
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4000);
const watch = () => page.evaluate(() => {
  window.__f = [];
  const end = performance.now() + 1200;
  const tick = () => {
    const host = document.querySelector('.gmail-bundles-slot');
    window.__f.push([Math.round(document.querySelector('div[role=main]').getBoundingClientRect().left), !!host && host.isConnected]);
    if (performance.now() < end) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
for (const step of ['off', 'on']) {
  await watch();
  await page.click('.gbt-onoff');
  await page.waitForTimeout(1400);
  const f = await page.evaluate(() => window.__f);
  // Where the panel comes or goes, the list should be where it was.
  const i = f.findIndex((x, k) => k > 0 && x[1] !== f[k - 1][1]);
  const jump = i > 0 ? Math.abs(f[i][0] - f[i - 1][0]) : null;
  console.log(step, 'list left', f[0][0], '→', f.at(-1)[0], 'at the edge', i > 0 ? `${f[i - 1][0]} → ${f[i][0]}` : 'no edge');
  if (jump === null) console.log(`FAIL ${step}: the panel never came or went`);
  else if (jump > 2) console.log(`FAIL ${step}: the list jumped ${jump}px where the panel ${step === 'off' ? 'went' : 'came'}`);
}
console.log('errors', JSON.stringify(errs));
await ctx.close();
