// Inbox category tabs (Jay, 2026-12-12: count mail in every tab). With tabs,
// #inbox lists only Primary, while a bundle's search covers all tabs. A
// refresh reads the other tabs too, so the panel counts what the bundle shows.
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2];
// TLDR (Newsletters) sits in Promotions, Linear (Work) in Updates.
const fixture = fs.readFileSync(process.argv[3], 'utf8')
  .replace("['TLDR','Browsers',['Newsletters'],1]", "['TLDR','Browsers',['Newsletters'],1,0,0,'promotions']")
  .replace("['Linear','3 issues',['Work'],1,1]", "['Linear','3 issues',['Work'],1,1,0,'updates']");
if (!fixture.includes("'promotions']")) { console.log('FAIL fixture edit did not apply'); process.exit(1); }
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
await ctx.addInitScript(() => localStorage.setItem('fake-tabs', '1'));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
await page.evaluate(() => { location.hash = '#inbox'; });
await page.waitForTimeout(3800);
const counts = () => page.evaluate(() => Object.fromEntries([...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].map(b => [b.querySelector('.name').textContent, b.querySelector('.c').textContent])));
console.log('Primary only', JSON.stringify(await counts()));
await page.click('div[act="20"]');
await page.waitForTimeout(16000);
const after = await counts();
console.log('after refresh', JSON.stringify(after), 'hash', await page.evaluate(() => location.hash));
if (after.Newsletters !== '2') console.log('FAIL Newsletters should count the Promotions mail too (2)');
if (after.Work !== '2') console.log('FAIL Work should count the Updates mail too (2)');
if (await page.evaluate(() => location.hash) !== '#inbox') console.log('FAIL refresh should come back to the inbox');
console.log('errors', JSON.stringify(errs));
await ctx.close();
