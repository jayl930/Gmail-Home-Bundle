// Refresh reads Gmail's pager while the list is frozen behind a snapshot.
// Gmail's pager sits in its toolbar ([gh="tm"]), which is visibility:hidden
// under a snapshot, and innerText skips hidden text: the pager read as empty,
// so Refresh kept the old total. Live 2026-12-12 it waited 8s on an inbox
// page that doesn't exist; here new mail adds pages it never read.
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
await ctx.addInitScript(() => localStorage.setItem('fake-page-size', '4'));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
// Gmail's toolbar, with the pager in it, as in real Gmail.
await page.evaluate(() => {
  const t = document.createElement('div'); t.className = 'G-atb'; t.setAttribute('gh', 'tm'); t.style.height = '40px';
  document.querySelector('[role=main]').prepend(t);
  t.append(document.getElementById('pager'));
});
await page.waitForTimeout(2500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work')).click());
await page.waitForTimeout(3800);
// New mail: 6 inbox conversations become 9, a third page at 4 a page.
await page.evaluate(() => { data.push(['Ana', 'Contract', ['Receipts'], 1], ['Ben', 'Invoice', ['Receipts'], 1], ['Cy', 'Quote', ['Receipts'], 1]); window.__routes = []; });
const t0 = Date.now();
await page.click('div[act="20"]');
await page.waitForFunction(() => !document.body.classList.contains('gb-refreshing') && (window.__routes || []).length > 0, null, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(300);
const took = Date.now() - t0;
const r = await page.evaluate(() => ({ routes: window.__routes, sum: document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.sum')?.textContent }));
console.log('routes', JSON.stringify(r.routes), 'summary', r.sum, 'took', took, 'ms');
if (!r.routes.includes('#inbox/p3')) console.log('FAIL Refresh did not read the new last page (p3)');
if (r.routes.includes('#inbox/p4')) console.log('FAIL Refresh went past the last page');
if (!/in 9$/.test(r.sum || '')) console.log('FAIL the panel should count 9 inbox conversations');
if (took > 10000) console.log('FAIL Refresh took too long');
console.log('errors', JSON.stringify(errs));
await ctx.close();
