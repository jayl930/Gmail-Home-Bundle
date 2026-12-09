// Header has no refresh of its own (0.2.26): a real click on Gmail's toolbar
// refresh (div[act="20"]) rebuilds the bundles from every inbox page.
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, executablePath: '/usr/bin/google-chrome', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--headless=new'], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
await ctx.addInitScript(() => { localStorage.setItem('fake-page-size', '4'); localStorage.setItem('gb-debug', '1'); });
const errs = [], dbg = [];
const page = await ctx.newPage(); page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (/gmail refresh clicked|scan: read/.test(m.text())) dbg.push(m.text().slice(0, 120)); });
await page.goto('https://mail.google.com/mail/u/0/#search/in%3Ainbox+label%3Awork'); await page.waitForTimeout(4000);
const sr = () => page.evaluateHandle(() => document.querySelector('gmail-bundles-panel').shadowRoot);
console.log('head buttons', await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.head button')].map(b => b.getAttribute('aria-label')).join(', ')));
// Our own synthetic click must not loop back.
await page.evaluate(() => document.querySelector('div[act="20"]').dispatchEvent(new MouseEvent('click', { bubbles: true })));
await page.waitForTimeout(800);
console.log('synthetic click ->', dbg.length ? dbg : 'ignored');
const before = decodeURIComponent(await page.evaluate(() => location.hash));
await page.click('div[act="20"]');
const hs = []; for (let i = 0; i < 70; i++) { hs.push(await page.evaluate(() => decodeURIComponent(location.hash).slice(0, 22) + ' ' + (document.getElementById('gb-arch-note')?.textContent ?? ''))); await page.waitForTimeout(200); }
console.log('real click ->', [...new Set(hs)].join(' -> '));
const after = decodeURIComponent(await page.evaluate(() => location.hash)); console.log('back to', after === before ? 'same view' : 'DIFFERENT view', before, after);
console.log('dbg', dbg, 'errors', errs);
await ctx.close();
