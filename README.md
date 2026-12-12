<p align="center">
  <img src="docs/brand/tidings-icon.svg" width="72" alt="Tidings icon">
</p>

<h1 align="center">Tidings for Gmail™</h1>

<p align="center"><b>Your Gmail inbox, bundled by label. Clear it with arrow keys.</b></p>

<p align="center">
  <img src="docs/screenshots/shot-1-bundles.png" width="860" alt="Tidings adds a bundles panel inside Gmail: the inbox grouped by label">
</p>

Tidings adds a bundles panel right inside Gmail. Your labels become bundles, Home gathers what needs you today, and the arrow keys take you from bundle to list to email and back. Clear a whole bundle with one key and the next one is ready.

Runs entirely in your browser: no sign-up, no server, no Gmail API. [Privacy policy](PRIVACY.md)

## What it does

<table>
<tr>
<td width="50%"><img src="docs/screenshots/shot-2-home.png" alt="Home: To reply, Important, Invites and Starred in one view"></td>
<td width="50%"><img src="docs/screenshots/shot-3-keys.png" alt="Arrow keys move between bundles, the list and the open email"></td>
</tr>
<tr>
<td><b>Start every day at Home.</b> To reply, Important, Invites and Starred in one calm view.</td>
<td><b>Fly through mail with arrow keys.</b> Bundles, list and email, all without touching the mouse.</td>
</tr>
<tr>
<td><img src="docs/screenshots/shot-4-inbox-zero.png" alt="Inbox zero after clearing bundles with Shift+E"></td>
<td><img src="docs/screenshots/shot-5-private.png" alt="Private by design: everything happens inside your Gmail tab"></td>
</tr>
<tr>
<td><b>Inbox zero, one bundle at a time.</b> <kbd>Shift</kbd>+<kbd>E</kbd> clears a bundle and opens the next. Undo anytime.</td>
<td><b>Private by design.</b> Your email stays in your Gmail tab. Nothing is sent to us or anyone else.</td>
</tr>
</table>

- **Bundles by label.** Pin the ones you care about, hide the rest, and see how many are new.
- **Gmail stays Gmail.** Gmail's own list, reader, split pane and shortcuts keep working.
- **Every account.** Each Gmail account you open gets its own bundles and settings.
- **One switch off.** <kbd>Shift</kbd>+<kbd>&#92;</kbd> or the layers button turns Tidings off and gives you plain Gmail.

## Install

Tidings is coming to the Chrome Web Store. Until then, download `gmail-home-bundle-main.zip` from the
[latest release](https://github.com/jayl930/Tidings/releases/tag/main-latest), unzip it, and load it as shown in
[Load a build by hand](#load-a-build-by-hand).

## Keyboard shortcuts

| Where | Key | Does |
|---|---|---|
| List | ↑ ↓ | Move Gmail's cursor (in Home, in the order the sections show) |
| List | → / Enter | Open the email |
| List | ← | Go to the bundles panel |
| List | e | Archive the email under the cursor (Gmail alone needs `x` first). In Home, a label or a search the row stays and only its Inbox chip goes |
| List or open email | d / `#` | Move the email under the cursor (or the open one) to Trash. Gmail's own `d` (compose in a new tab) never runs |
| List, open email or panel | Shift+E | Archive the whole bundle (one page, up to 50): its rows slide out, the bundle folds out of the panel, and the next bundle with mail rises in. Gmail's Undo / `z` brings it back |
| List, open email or panel | Shift+D | Same, but moves the bundle's mail to Trash (for newsletters and ads). Undo / `z` brings it back |
| Pinned bundle | Shift+V | View all: every conversation with the bundle's label, archived ones too, in Gmail's own pages. The header says "All mail" and hides Archive all / Trash all. Shift+V or "Inbox only" goes back |
| Panel | r | Refresh: ask Gmail for new mail and re-read every inbox page. Gmail's own refresh button above the list does the same |
| Open email | ↑ ↓ | Scroll |
| Open email | ← / Esc | Close it, back to where you were |
| Panel | ↑ ↓ Home End | Move (the list follows) |
| Panel | → / Enter | Into the list |
| Panel | p | Pin / unpin |
| Panel | ? | Keyboard shortcuts |
| Anywhere | \ | Collapse / expand the panel |
| Anywhere | Shift+\ | Bundles on / off (same as the layers button left of Gmail's ? in the top bar). Off = plain Gmail: no panel, no Home, none of these keys. Every Gmail tab follows, and it stays off after a reload |

In Trash and Spam, e and `#` are Gmail's own and d does nothing. While the bundles refresh, shortcut keys are ignored. All other Gmail keys (`x`, `s`, `l`, `v`, `Shift+I`…) work as usual in the list. Keys can be turned off one by one in Settings (panel footer ··· → Settings).

## For developers

Tidings for Gmail™ is a Chrome extension (Manifest V3). It adds its panel beside Gmail's own thread list and reader, and reads everything from the signed-in Gmail tab.

Stack: [WXT](https://wxt.dev) + TypeScript + Preact. Permissions: `storage`
and `https://mail.google.com/*` only.

### Load a build by hand

1. Get a build: either `npm run build` (output in `.output/chrome-mv3`) or
   unzip `gmail-home-bundle-main.zip` from the
   [latest release](https://github.com/jayl930/Tidings/releases/tag/main-latest).
2. Open `chrome://extensions`, turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `chrome-mv3` folder (or the unzipped
   folder, the one that holds `manifest.json`).
4. Open or reload Gmail.

To update: replace the folder's contents, then click the reload arrow on the
extension's card in `chrome://extensions` and reload Gmail.

### Develop

```sh
npm install
npm run dev      # opens Chrome with the extension and hot reload
npm run build    # production build
npm run compile  # type-check
npm test         # unit tests
npm run e2e      # e2e scripts on a fake Gmail page (after build)
npm run check    # all of the above, what CI runs
```

The version is set by the build (see `wxt.config.ts`); don't edit it by hand.
How changes land: [CONTRIBUTING.md](CONTRIBUTING.md).

### Layout

- `entrypoints/gmail.content/` — mounts our UI in Shadow DOM inside Gmail.
- `entrypoints/gmail-main.content.ts` — tiny page-world helper that sends
  keys to Gmail the way Gmail expects them.
- `lib/gmail-dom/` — the only code that knows Gmail's markup.
- `lib/probe/` — milestone 1 checks against real Gmail.
- `ui/` — Preact components and design tokens.

### Rules for the keyboard layer

- Listen after Gmail (window, bubble phase). Claim a key in the capture phase
  only where Gmail would misuse it (← → ↑ ↓ Esc on the list and open email,
  e, #, Shift+E and Shift+D in the list), never in fields, menus or dialogs.
- Never act inside text fields, compose, search, menus or dialogs.
- Never reorder or hide Gmail's rows.

### Smoke test without Gmail

`e2e/fake-gmail.html` is a tiny stand-in for Gmail's markup and shortcuts.
`node e2e/smoke.mjs .output/chrome-mv3 e2e/fake-gmail.html <shots-dir>` loads
the built extension in headless Chrome against it (needs `playwright`). It
proves mounting, layout, grouping and the arrow-key flow, not Gmail itself.
`node e2e/run-all.mjs` runs every script. For real Gmail, set
`localStorage['gb-debug'] = '1'` in the Gmail tab and reload: a debug trace
goes to the console and a "Bundles probe" pill (checks, reload) appears.

### Label corrections log

When you change a conversation's labels in Gmail (label menu, Move to, the chips on an open email), the panel records it: date, sender, subject, labels before and after, what was added and removed, and a link to the mail. Changes to one conversation within 5 minutes merge into one entry; one that is undone is dropped. The extension's own label fixes are not logged. `seen` is `live` when the change happened on screen, `later` when it was found changed since the last visit (phone, filter, another tab). Open it in Settings (panel footer ··· → Settings → Label log) and download CSV or JSON, or copy JSON. Stored on this computer, per Gmail account.

---

Gmail is a trademark of Google LLC. Tidings is not made or endorsed by Google.
