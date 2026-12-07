import { chromium } from 'playwright';
import fs from 'node:fs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, executablePath: '/usr/bin/google-chrome', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--headless=new'], viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2000);
const host = page.locator('gmail-bundles-panel');
const rows = host.locator('.bun');
// pin Work, then hover Work (pinned) and Newsletters (unpinned)
await rows.filter({ hasText: 'Work' }).hover(); await page.waitForTimeout(300);
await rows.filter({ hasText: 'Work' }).locator('.pin').click(); await page.waitForTimeout(500);
for (const [name, file] of [['Work', 'pinned'], ['Newsletters', 'unpinned']]) {
  const r = rows.filter({ hasText: name });
  await r.hover(); await page.waitForTimeout(300);
  await r.screenshot({ path: `/tmp/pin-${file}.png` });
  await r.locator('.pin').hover(); await page.waitForTimeout(300);
  await r.screenshot({ path: `/tmp/pin-${file}-btn.png` });
}
await ctx.close();
