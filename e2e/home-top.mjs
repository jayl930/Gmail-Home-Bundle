// Home's first section is reachable (QA 2026-12-11): entering Home puts the
// cursor on the first row shown, and quick ↑ presses get back to it even
// though Gmail moves its cursor a moment after each key.
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2];
let fixture = fs.readFileSync(process.argv[3], 'utf8');
// Same rows as home.mjs: the newest row (Linear) is in a later section than Receipt.
fixture = fixture
  .replace("['Linear','3 issues',['Work'],1,1]", "['Linear','3 issues',['Work'],1,0,0,1,0,1]")
  .replace("['Priya','Roadmap',['Work','3.Clients/1. Active/Acme'],0]", "['Priya','Roadmap',['Work','3.Clients/1. Active/Acme'],0,0,0,0,1,1]")
  .replace("['Stripe','Receipt',['Receipts'],0]", "['Stripe','Receipt',['Receipts'],0,0,0,1,1,1]")
  .replace('<td><div class="ar as">${d[2]', '<td class="apU"><span aria-label="${d[6]?\'Starred\':\'Not starred\'}"></span></td><td>${d[7]?\'<div class="pG" aria-label="Important because of the people in the conversation."></div>\':\'\'}<div class="ar as">${d[8]?\'<div class="at" title="Inbox">Inbox</div>\':\'\'}${d[2]')
  // Like Gmail, j and k move the cursor a moment later, not at once.
  .replace("if(e.keyCode===74&&i<rows.length-1){rows[i].classList.remove('btb');rows[i+1].classList.add('btb');e.preventDefault()}", "if(e.keyCode===74||e.keyCode===75){e.preventDefault();const dd=e.keyCode===74?1:-1;setTimeout(()=>{const rs=[...document.querySelectorAll('tr.zA')];const j=rs.findIndex(r=>r.classList.contains('btb'));const n=j<0?0:j+dd;if(n<0||n>=rs.length)return;if(j>=0)rs[j].classList.remove('btb');rs[n].classList.add('btb')},40)}")
  .replace("if(e.keyCode===75&&i>0){rows[i].classList.remove('btb');rows[i-1].classList.add('btb');e.preventDefault()}", '');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
const visual = () => page.evaluate(() => [...document.querySelectorAll('tr.zA')].filter(r => r.offsetParent).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map(r => r.querySelector('.bog').textContent + (r.classList.contains('btb') ? '*' : '')));
const cur = async () => (await visual()).find(v => v.endsWith('*'));
// Into Home from the panel (a click, the way Jay does it).
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')][0].click());
await page.waitForTimeout(3800);
const v = await visual();
const top = v[0].replace('*', '');
console.log('home', JSON.stringify(v));
const entered = await cur();
console.log('entered on', entered);
if (entered !== top + '*') console.log('FAIL entering Home should put the cursor on the first row shown');
// Quick presses: no wait between keys.
await page.evaluate(() => document.querySelector('tr.zA.btb')?.focus());
for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
await page.waitForTimeout(500);
const down = await cur();
for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowUp');
await page.waitForTimeout(500);
const up = await cur();
console.log('quick ↓×3', down, '| quick ↑×6', up);
if (down !== v[3]?.replace('*', '') + '*') console.log('FAIL quick ↓ should land three rows down');
if (up !== top + '*') console.log('FAIL quick ↑ should reach the first row shown');
console.log('errors', errs);
await ctx.close();
