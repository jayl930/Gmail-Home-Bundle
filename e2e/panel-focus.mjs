// The panel loses its focused look once focus has left it (QA 2026-12-11:
// after Shift+E from the panel, a blur during the hold kept it "focused",
// highlighting a bundle while the user was elsewhere).
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2000);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(300);
await page.keyboard.press('Shift+E');
await page.waitForTimeout(2500);
// Focus drops to the page while the panel holds it (no focusin to take it back).
await page.evaluate(() => document.activeElement && document.activeElement.blur());
await page.waitForTimeout(12000);
const st = await page.evaluate(() => ({ aside: document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('aside').className, active: document.activeElement.tagName }));
console.log(JSON.stringify(st));
if (/focused/.test(st.aside) && st.active !== 'GMAIL-BUNDLES-PANEL') console.log('FAIL panel still looks focused with focus elsewhere');
console.log('errors', errs);
await ctx.close();
