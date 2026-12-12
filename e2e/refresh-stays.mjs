// Refresh keeps the list on screen (Jay's pick A, 2026-12-12; QA: rows slid
// out like an archive, and the header and panel highlight went for ~1s while
// the inbox pages were read). Every frame from the click until it is back:
// the bundle's rows show, its header shows, its panel row stays highlighted,
// and Gmail's refresh icon spins meanwhile (Jay's pick R1).
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
await ctx.addInitScript(() => localStorage.setItem('fake-page-size', '4'));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => { const t = document.createElement('div'); t.className = 'G-atb'; t.style.height = '40px'; document.querySelector('[role=main]').prepend(t); });
await page.waitForTimeout(2500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work')).click());
await page.waitForTimeout(3800);
const start = await page.evaluate(() => location.hash);
await page.evaluate(() => {
  window.__bad = []; window.__n = 0; window.__done = false;
  const tick = () => {
    const sr = document.querySelector('gmail-bundles-panel').shadowRoot;
    const on = sr.querySelector('.bun.on .name')?.textContent;
    const hdr = document.querySelector('gmail-bundles-header')?.shadowRoot?.querySelector('.bh h1')?.textContent;
    const snap = [...document.querySelectorAll('#gb-snap tr.zA')];
    const shown = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (+cs.opacity < 0.5 || cs.visibility === 'hidden') return false; } return el.offsetHeight > 0; };
    const real = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(shown);
    const rows = (snap.length ? snap : real).map(r => r.querySelector('[name]')?.getAttribute('name'));
    const workOnly = rows.length > 0 && rows.every(n => n === 'Linear' || n === 'Priya');
    window.__n++;
    if (document.body.classList.contains('gb-refreshing')) window.__spin = (window.__spin || 0) + ([...document.querySelectorAll('div[act="20"]')].some(b => getComputedStyle(b, '::after').animationName === 'gb-refresh-spin') ? 1 : 0);
    if (on !== 'Work' || hdr !== 'Work' || !workOnly) window.__bad.push(`${on}|${hdr}|${rows.join(',')}`);
    if (!window.__done) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
await page.click('div[act="20"]');
await page.waitForTimeout(9000);
const r = await page.evaluate(() => { window.__done = true; return { bad: window.__bad, n: window.__n, spin: window.__spin || 0 }; });
console.log('frames with the refresh icon spinning', r.spin);
if (!r.spin) console.log('FAIL the refresh icon never spun');
const end = await page.evaluate(() => location.hash);
console.log('frames', r.n, 'bad', r.bad.length, JSON.stringify([...new Set(r.bad)].slice(0, 5)), 'back', end === start);
if (r.bad.length) console.log('FAIL the list, header or highlight left the bundle during Refresh');
if (end !== start) console.log('FAIL Refresh should end on the same bundle');
console.log('errors', JSON.stringify(errs));
await ctx.close();
