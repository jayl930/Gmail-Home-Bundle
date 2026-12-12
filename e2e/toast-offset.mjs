// Gmail's toast (bottom left) starts at the list, not over the panel's
// footer and its ··· menu (QA 2026-12-12). Bundles off: back where Gmail puts it.
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
// Gmail's toast markup (verified 2026-12-12): div.b8.UC.bAp > div.J-J5-Ji > div.vh, fixed bottom left.
// Gmail puts it 24px right of where our panel starts (its own nav edge).
const x0 = await page.evaluate(() => { const x = Math.round(document.querySelector('.gmail-bundles-slot').getBoundingClientRect().left) + 24; const b = document.createElement('div'); b.className = 'b8 UC bAp'; b.innerHTML = `<div class="J-J5-Ji"><div class="vh" style="position:fixed;left:${x}px;bottom:24px;width:200px;height:40px">Conversation archived.</div></div>`; document.body.append(b); return x; });
const read = () => page.evaluate(() => ({ toast: Math.round(document.querySelector('.bAp .vh').getBoundingClientRect().left), panelRight: Math.round(document.querySelector('.gmail-bundles-slot')?.getBoundingClientRect().right ?? 0) }));
const on = await read();
await page.keyboard.press('Shift+Backslash');
await page.waitForTimeout(800);
const off = await read();
console.log(JSON.stringify({ on, off }));
if (on.toast < on.panelRight) console.log('FAIL the toast starts over the panel');
if (off.toast !== x0) console.log('FAIL with bundles off the toast is not where Gmail put it');
console.log('errors', errs);
await ctx.close();
