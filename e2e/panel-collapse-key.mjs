// \ collapses and expands the panel while focus is in the panel (QA
// 2026-12-12: it only worked from the list, and after clicking the collapse
// button focus stayed in the rail with no key to bring it back).
import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
const rail = () => page.evaluate(() => /\brail\b/.test(document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('aside').className));
const inPanel = () => page.evaluate(() => document.activeElement?.tagName === 'GMAIL-BUNDLES-PANEL');
// Into the panel with ←, then \ there.
await page.evaluate(() => document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun').click());
await page.waitForTimeout(3800);
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(300);
const before = { rail: await rail(), inPanel: await inPanel() };
await page.keyboard.press('Backslash');
await page.waitForTimeout(400);
const collapsed = await rail();
await page.keyboard.press('Backslash');
await page.waitForTimeout(400);
const expanded = !(await rail());
console.log(JSON.stringify({ before, collapsed, expanded }));
if (!before.inPanel) console.log('FAIL focus did not reach the panel');
if (before.rail || !collapsed) console.log('FAIL \\ in the panel did not collapse it');
if (!expanded) console.log('FAIL \\ in the collapsed panel did not expand it');
console.log('errors', errs);
await ctx.close();
