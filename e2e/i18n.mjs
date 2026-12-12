// Gmail in another language (QA 2026-12-12: the extension only knew English
// names). Korean fake: the sidebar's Inbox link says 받은편지함, rows carry
// a 받은편지함 chip, Support is 지원. The chip must not become a bundle, it
// hides in a bundle like the English one, and the on/off button still finds
// its place in the top bar.
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2];
let fixture = fs.readFileSync(process.argv[3], 'utf8');
const INBOX = '받은편지함';
fixture = fixture
  .replace('aria-label="Support"', 'aria-label="지원"')
  .replace('<div class="gb_v" style="display:flex"><a role="button" aria-label="지원"', '<div class="gb_v bGJ" style="display:flex"><a role="button" aria-label="지원"')
  .replace('<nav role="navigation">Gmail nav</nav>', `<nav role="navigation"><div class="TO"><a class="J-Ke" href="https://mail.google.com/mail/u/0/#inbox">${INBOX}</a><div class="bsU">4</div></div></nav>`)
  .replace("['Stripe','Receipt',['Receipts'],0]", `['Stripe','Receipt',['Receipts','${INBOX}'],0]`);
if (!fixture.includes('bGJ') || !fixture.includes(`'${INBOX}'],0]`)) { console.log('FAIL fixture edit did not apply'); process.exit(1); }
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
await page.evaluate(() => { location.hash = '#inbox'; });
await page.waitForTimeout(3800);
const names = await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun .name')].map(n => n.textContent));
console.log('bundles', JSON.stringify(names));
if (names.includes(INBOX)) console.log('FAIL the Inbox chip in Korean became a bundle');
if (!names.includes('Receipts')) console.log('FAIL Receipts bundle missing');
const btn = await page.evaluate(() => { const b = document.querySelector('.gbt-onoff'); return b ? b.nextElementSibling?.className ?? '' : null; });
console.log('on/off button before', btn);
if (btn === null || !btn.includes('bGJ')) console.log('FAIL on/off button not placed before Support (지원)');
// In the Receipts bundle the Inbox chip hides, like the English one.
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Receipts')).click());
await page.waitForTimeout(3800);
const chip = await page.evaluate((n) => { const c = [...document.querySelectorAll('div[role=main] tr.zA .at')].find(x => x.getAttribute('title') === n); return c ? getComputedStyle(c.closest('.ar.as')).display : 'none-found'; }, INBOX);
console.log('inbox chip display in bundle', chip);
if (chip !== 'none' && chip !== 'none-found') console.log('FAIL the Korean Inbox chip shows in the bundle');
console.log('errors', JSON.stringify(errs));
await ctx.close();
