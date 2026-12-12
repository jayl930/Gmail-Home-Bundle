// Bundles on/off: the top-bar button and Shift+\ take every trace of bundles
// off Gmail's page and bring them back.
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8'), out = process.argv[4];
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4000);
const state = () => page.evaluate(() => ({
  button: !!document.querySelector('.gbt-onoff'),
  beforeSupport: document.querySelector('.gbt-onoff')?.nextElementSibling?.querySelector('[aria-label="Support"]') != null,
  pressed: document.querySelector('.gbt-onoff')?.getAttribute('aria-pressed'),
  panel: !!document.querySelector('.gmail-bundles-slot'),
  header: !!document.querySelector('.gmail-bundles-header-slot'),
  marks: [...document.body.classList, ...[...document.querySelectorAll('[class*="gb-"],[class*="gbh-"]')].flatMap(e => [...e.classList])].filter(c => c.startsWith('gb-') || c.startsWith('gbh-')),
  hash: location.hash,
}));
let fails = 0;
const expect = (what, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails++; };

let s = await state();
console.log('on at load', JSON.stringify(s));
expect('button in top bar, before Support', s.button && s.beforeSupport && s.pressed === 'true');
expect('panel there', s.panel);
expect('landed on Home', s.hash.startsWith('#search/'));
await page.screenshot({ path: out + '/onoff-on.png' });

await page.click('.gbt-onoff');
await page.waitForTimeout(800);
s = await state();
console.log('after click', JSON.stringify(s));
expect('off: button stays, not pressed', s.button && s.pressed === 'false');
expect('off: no panel, no header', !s.panel && !s.header);
expect('off: no marks on the page', s.marks.length === 0);
expect('off: back on the inbox', s.hash === '#inbox');
await page.screenshot({ path: out + '/onoff-off.png' });

// Our keys are gone while off: \ must not collapse anything, arrows are Gmail's.
await page.mouse.click(900, 300);
await page.keyboard.press('\\');
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(300);
s = await state();
expect('off: keys do nothing of ours', !s.panel && s.marks.filter(c => c !== 'gb-panel-focus').length === 0 && !s.marks.includes('gb-panel-focus'));

// Off sticks across a reload.
await page.reload();
// Off: Gmail's list shows as soon as our script has started, not after the 2.5s first-load fallback.
await page.waitForFunction(() => document.documentElement.hasAttribute('data-gb-ready'), null, { timeout: 2400 }).catch(() => {});
expect('off: list not held hidden', await page.evaluate(() => getComputedStyle(document.querySelector('div[role="main"]')).visibility === 'visible' && performance.now() < 2400));
await page.waitForTimeout(3000);
s = await state();
expect('off after reload', s.button && !s.panel && s.marks.length === 0);

await page.mouse.click(900, 300);
await page.keyboard.press('Shift+Backslash');
await page.waitForTimeout(4000);
s = await state();
console.log('after Shift+\\', JSON.stringify(s));
expect('on again by key: panel and button pressed', s.panel && s.pressed === 'true');
expect('on again: lands on Home', s.hash.startsWith('#search/'));
const rows = await page.evaluate(() => [...document.querySelector('.gmail-bundles-slot').firstElementChild.shadowRoot.querySelectorAll('.bun')].length);
expect('on again: bundles listed', rows > 2);
await page.screenshot({ path: out + '/onoff-on-again.png' });

// Off and on quickly must leave exactly one panel.
await page.click('.gbt-onoff'); await page.click('.gbt-onoff'); await page.click('.gbt-onoff'); await page.click('.gbt-onoff');
await page.waitForTimeout(1500);
expect('fast flips: one panel, one header', await page.evaluate(() => document.querySelectorAll('.gmail-bundles-slot').length === 1 && document.querySelectorAll('.gmail-bundles-header-slot').length === 1));

console.log('errors', errs);
if (fails) console.log(`FAIL ${fails} checks`);
await ctx.close();
