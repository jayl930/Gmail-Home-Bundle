import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, executablePath: '/usr/bin/google-chrome', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--headless=new'], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
await ctx.addInitScript(() => { localStorage.setItem('fake-page-size', '4'); localStorage.setItem('gb-debug','1'); });
const errs = [];
const panel = (page) => page.evaluate(() => { const sr = document.querySelector('gmail-bundles-panel').shadowRoot; return [...sr.querySelectorAll('.bun')].map(b => b.querySelector('.name').textContent + '=' + b.querySelector('.c').textContent).join(' ') + ' || ' + (sr.querySelector('.coverage')?.textContent ?? 'no coverage'); });
let page = await ctx.newPage(); page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (/dbg|gb/.test(m.text())) console.log('   ', m.text().slice(0,150)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox'); await page.waitForTimeout(2000);
// A fresh load lands on Home (startHome.ts); this test is about the inbox, so go back to it.
await page.evaluate(() => { location.hash = '#inbox'; }); await page.waitForTimeout(3600);
console.log('p1     ', await panel(page));
await page.evaluate(() => location.hash = '#inbox/p2'); await page.waitForTimeout(3600);
console.log('p2     ', await panel(page));
await page.evaluate(() => location.hash = '#inbox'); await page.waitForTimeout(3600);
console.log('p1 again', await panel(page));
await page.close();
// fresh tab: scan button
await ctx.close();
const ctx2 = await chromium.launchPersistentContext('', { headless: true, executablePath: '/usr/bin/google-chrome', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--headless=new'], viewport: { width: 1280, height: 800 } });
await ctx2.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
await ctx2.addInitScript(() => localStorage.setItem('fake-page-size', '4'));
page = await ctx2.newPage(); page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#search/in%3Ainbox+label%3Awork'); await page.waitForTimeout(800);
await page.evaluate(() => location.hash = '#inbox'); await page.waitForTimeout(3600);
console.log('fresh  ', await panel(page));
await page.evaluate(() => location.hash = '#search/in%3Ainbox+label%3Awork'); await page.waitForTimeout(3600);
console.log('scan btn', await page.evaluate(() => document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.coverage button') ? 'STILL THERE' : 'gone'));
// Shift+S in the panel must do nothing now.
await page.evaluate(() => document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun').focus());
await page.keyboard.press('Shift+S'); await page.waitForTimeout(600);
console.log('shift+S', decodeURIComponent(await page.evaluate(() => location.hash)), await page.evaluate(() => document.getElementById('gb-arch-note')?.textContent ?? 'no note'));
// Let the fixture's missed-label fill finish first (it holds the same busy flag).
for (let i = 0; i < 60 && await page.evaluate(() => !!document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('button.refresh').disabled); i++) await page.waitForTimeout(250);
await page.waitForTimeout(500);
console.log('before ', decodeURIComponent(await page.evaluate(() => location.hash)));
// The one Refresh button reads every page.
await page.evaluate(() => document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('button.refresh').click());
const hs = []; for (let i = 0; i < 70; i++) { hs.push(await page.evaluate(() => decodeURIComponent(location.hash).slice(0, 22) + (document.getElementById('gb-arch-note')?.textContent ?? ''))); await page.waitForTimeout(200); }
console.log('refresh', [...new Set(hs)].join(' -> '));
console.log('after  ', await panel(page));
console.log('errors', errs);
await ctx2.close();
