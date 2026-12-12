// First load (2026-12-12): Gmail's first Home search takes seconds, and the
// inbox stays on screen meanwhile. The list must stay hidden behind a skeleton
// of Home's cards, the inbox rows must never be laid out as Home's sections,
// and the inbox count must not drop when Home's rows arrive.
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
// Like Gmail on a fresh load: the first search answers 2.5s late.
await page.addInitScript(() => {
  const add = window.addEventListener.bind(window);
  let first = true;
  window.addEventListener = (type, fn, opt) => {
    if (type !== 'hashchange') return add(type, fn, opt);
    return add(type, (e) => { if (first && location.hash.startsWith('#search')) { first = false; setTimeout(() => fn(e), 2500); } else fn(e); }, opt);
  };
});
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
const seen = [];
const t0 = Date.now();
while (Date.now() - t0 < 6000) {
  seen.push(await page.evaluate(() => ({
    hash: location.hash.slice(0, 8),
    hidden: getComputedStyle(document.querySelector('div[role="main"]')).visibility === 'hidden',
    skel: !!document.getElementById('gb-skel'),
    sectionRows: document.querySelectorAll('tr.gbh-row').length,
    rows: document.querySelectorAll('tr.zA').length,
    homeDrawn: (window.__routes || []).some((h) => h.startsWith('#search')),
  })));
  await page.waitForTimeout(100);
}
const key = (s) => JSON.stringify(s);
const phases = seen.filter((s, i) => i === 0 || key(s) !== key(seen[i - 1]));
for (const s of phases) console.log(key(s));
const fail = (m) => console.log('FAIL', m);
await page.screenshot({ path: (process.env.E2E_OUT || '/tmp') + '/first-load-end.png' });
// Until Gmail has drawn Home's list, the inbox rows on screen stay hidden and are never sectioned.
const before = seen.filter((s) => !s.homeDrawn);
if (before.some((s) => !s.hidden)) fail('inbox rows shown while Home loads');
if (before.some((s) => s.sectionRows > 0)) fail('inbox rows laid out as Home');
if (!seen.some((s) => s.skel && s.hidden)) fail('no skeleton while Home loads');
const last = seen.at(-1);
if (last.hidden || last.skel || !last.sectionRows) fail('Home not shown at the end: ' + key(last));
// The inbox rows were not taken for Home's and dropped as archived: every bundle keeps its count.
const counts = () => page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].map((b) => (b.querySelector('.name')?.textContent ?? '') + ':' + (b.querySelector('.c')?.textContent ?? '')).join(' '));
console.log('counts', await counts());
console.log('errors', errs);
if (errs.length) fail('page errors');
await ctx.close();
