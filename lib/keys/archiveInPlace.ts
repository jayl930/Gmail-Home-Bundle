/*
 * e on a row in Home (Jay, 2026-12-11): Home is a search that doesn't care
 * whether a mail is in the inbox, and Gmail keeps an archived row in a
 * search list (only its Inbox chip goes, verified live). So the row stays
 * where it is: no slide-out (that hid the row, and it came back when Gmail
 * kept it). Gmail's e still needs the row ticked, and Gmail leaves it ticked
 * afterwards, so the tick and the ticked colour are hidden while Gmail
 * works, and the row is unticked once the archive is done.
 */
import { dbg } from '../debug';
import { sendPageKey } from '../probe/observe';
import { isInboxName } from '../gmail-dom/system';

const KEEP = 'data-gb-keep';
const STYLE_ID = 'gmail-bundles-keep-style';
/** Gmail drops the Inbox chip ~100ms after e (verified 2026-12-11). */
const GIVE_UP = 2000;

function installStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  const R = `div[role="main"] tr.zA.x7[${KEEP}]`;
  // Look as if not ticked: the plain cursor colours of each row style, and
  // the empty checkbox (Gmail swaps the checkbox's image when it ticks).
  st.textContent = `
div[role="main"] tr.zA[${KEEP}] [role="checkbox"] { background-image: var(--gb-plain-box) !important; }
body.gb-in-bundle ${R} { background: transparent !important; }
body.gb-in-bundle ${R}.btb { background: #eef2f7 !important; }
body.gb-in-bundle.gb-panel-focus ${R}.btb:not(:hover) { background: transparent !important; }
${R}.gbh-row::after { background: transparent !important; }
${R}.gbh-row.btb::after { background: #e3e9f2 !important; }
body.gb-panel-focus ${R}.gbh-row.btb:not(:hover)::after { background: transparent !important; }
${R}.gbh-row:hover::after { background: #e9eef6 !important; }`;
  document.head.append(st);
}

const hasInboxChip = (row: Element) => [...row.querySelectorAll('div.at[title]')].some((c) => isInboxName(c.getAttribute('title')!));
// Gmail re-renders the checkbox when it ticks: always look it up again.
const ticked = (row: Element) =>
  row.classList.contains('x7') || row.querySelector('[role="checkbox"]')?.getAttribute('aria-checked') === 'true';

/**
 * Archive `row` (the row under Gmail's cursor) and leave it on screen, unticked.
 * Verified live 2026-12-11: after x e Gmail drops the Inbox chip within ~40ms
 * and keeps the row ticked (class x7); * n (select none) unticks it at once.
 */
export function archiveInPlace(row: HTMLElement) {
  installStyle();
  const plain = getComputedStyle(row.querySelector('[role="checkbox"]') ?? row).backgroundImage;
  if (plain && plain !== 'none') row.style.setProperty('--gb-plain-box', plain);
  row.setAttribute(KEEP, '');
  // Gmail rewrites the row's className when it ticks it, which drops Home's
  // own classes (card, heading) until Home puts them back: keep them on,
  // before the next paint, so the card never blinks.
  const ours = [...row.classList].filter((c) => c.startsWith('gbh-'));
  const keepClasses = new MutationObserver(() => {
    for (const c of ours) if (!row.classList.contains(c)) row.classList.add(c);
  });
  keepClasses.observe(row, { attributes: true, attributeFilter: ['class'] });
  sendPageKey('x', 'KeyX', 88, false, 'active');
  sendPageKey('e', 'KeyE', 69, false, 'active');
  const t0 = performance.now();
  const since = () => performance.now() - t0;
  const release = () => {
    if (ticked(row) && row.isConnected && since() < GIVE_UP + 1000) {
      setTimeout(release, 30);
      return;
    }
    // Two frames, so Gmail's unticked look is painted before ours goes.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        // Gmail rewrites the row once more ~0.8s after e (verified live).
        setTimeout(() => keepClasses.disconnect(), 1500);
        row.removeAttribute(KEEP);
        row.style.removeProperty('--gb-plain-box');
        dbg('archive in place: done in', Math.round(since()), 'ms');
      }),
    );
  };
  const untick = () => {
    // Select none: unticks without depending on where Gmail's cursor is now.
    if (row.isConnected && ticked(row)) {
      sendPageKey('*', 'Digit8', 56, true);
      sendPageKey('n', 'KeyN', 78);
    }
    setTimeout(release, 30);
  };
  // A mail already out of the inbox has no chip to wait for: give Gmail a moment.
  const minWait = hasInboxChip(row) ? 30 : 300;
  const poll = () => {
    if (!row.isConnected || !hasInboxChip(row) || since() > GIVE_UP) return untick();
    setTimeout(poll, 30);
  };
  setTimeout(poll, minWait);
}
