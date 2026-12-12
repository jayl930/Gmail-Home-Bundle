// Gmail's keyboard shortcuts off (new accounts' default): Tidings can't work,
// so a card at the bottom of the panel says so and turns them on (final QA
// 2026-12-12, Jay's pick B at the bottom). With shortcuts on: no card.
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8'), out = process.argv[4];
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
const card = () => page.evaluate(() => document.querySelector('gmail-bundles-panel')?.shadowRoot?.querySelector('.shortcuts-off')?.textContent ?? null);

await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(5000);
const on = await card();
console.log('shortcuts on: card', on);
if (on !== null) console.log('FAIL card shows while shortcuts are on');

await page.evaluate(() => localStorage.setItem('fake-shortcuts-off', '1'));
await page.reload();
await page.waitForTimeout(6000);
const off = await card();
console.log('shortcuts off: card', off);
if (!off?.includes('Keyboard shortcuts are off')) console.log('FAIL no card while shortcuts are off');
// The card sits at the bottom, right above the footer.
const below = await page.evaluate(() => document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.shortcuts-off')?.nextElementSibling?.className);
console.log('next to', below);
if (below !== 'foot') console.log('FAIL card should sit right above the footer');
if (out) await page.screenshot({ path: `${out}/shortcuts-off.png` });

await page.evaluate(() => document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.shortcuts-off .turn-on').click());
await page.waitForTimeout(2500);
const after = await page.evaluate(() => ({ off: localStorage.getItem('fake-shortcuts-off'), hash: location.hash }));
console.log('after Turn on', JSON.stringify(after), 'card', await card());
if (after.off !== null) console.log('FAIL Turn on did not save Keyboard shortcuts on');
if ((await card()) !== null) console.log('FAIL card still there after Turn on');
console.log('errors', JSON.stringify(errs));
await ctx.close();
