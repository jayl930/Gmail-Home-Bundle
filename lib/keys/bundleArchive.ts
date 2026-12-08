/**
 * Shift+E: archive every conversation in a bundle, then go on to the next
 * bundle that still has mail. Gmail does the archiving with its own keys
 * (* a selects the page, e archives), so its Undo toast and z work as usual.
 * Home is never archived this way: it is the to-do list, not inbox mail.
 */
import type { Bundle } from '../bundles/group';
import { go, searchHash } from '../gmail-dom/nav';
import { emailOpen } from '../gmail-dom/reader';
import { visibleRows } from '../gmail-dom/selectors';
import { listLoading, markArchived } from '../gmail-dom/watch';
import { readVisibleRows } from '../gmail-dom/rows';
import { sendPageKey } from '../probe/observe';
import { activeKey, bundles, leaving, prefs } from '../state';
import { dbg } from '../debug';

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function until(ok: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (ok()) return true;
    await wait(80);
  }
  return ok();
}

/*
 * The motion. Gmail's own steps (select all, archive, the list emptying)
 * stay hidden: the rows slide out first, staggered, and the next bundle's
 * rows rise in. Classes live on <body> because Gmail swaps the list's
 * containers when it navigates.
 */
const OUT = 'gb-arch-out';
const IN = 'gb-arch-in';
const STYLE_ID = 'gmail-bundles-archive-style';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function installStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  const rise = Array.from({ length: 12 }, (_, i) => `body.${IN} div[role="main"] tr.zA:nth-child(${i + 1}){animation-delay:${i * 22}ms}`).join('\n');
  st.textContent = `
body.${OUT} div[role="main"] tr.zA {
  transition: opacity 160ms ease, transform 240ms cubic-bezier(.3,0,.8,.15);
  opacity: 0 !important; transform: translateX(32px);
  pointer-events: none;
}
body.${OUT} div[role="main"] td.TC,
body.${OUT} [gh="tm"] > * { opacity: 0 !important; transition: opacity 120ms ease; }
body.${IN} [gh="tm"] > * { transition: opacity 200ms ease; }
#gb-arch-note {
  position: fixed; z-index: 5; display: flex; align-items: center; justify-content: center; gap: 8px;
  pointer-events: none; font: 500 14px/1.4 'Google Sans', Roboto, system-ui, sans-serif; color: #5f6368;
  opacity: 0; transform: translateY(4px);
  transition: opacity 180ms ease, transform 220ms cubic-bezier(.2,0,0,1);
}
#gb-arch-note.on { opacity: 1; transform: none; transition-delay: 180ms; }
#gb-arch-note i { display: inline-grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: #e6f4ea; color: #137333; font-style: normal; font-size: 13px; }
@media (prefers-color-scheme: dark) { #gb-arch-note { color: #bdc1c6; } #gb-arch-note i { background: #1e3a2a; color: #81c995; } }
@keyframes gb-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
body.${IN} div[role="main"] tr.zA { animation: gb-rise 260ms cubic-bezier(.2,0,0,1) both; }
${rise}
@media (prefers-reduced-motion: reduce) {
  body.${OUT} div[role="main"] tr.zA { transition: none; transform: none; }
  body.${IN} div[role="main"] tr.zA { animation: none; }
}`;
  document.head.append(st);
}

/** Slide the rows out, top first. Resolves when they are gone from view. */
export async function rowsOut(rows: HTMLElement[]) {
  installStyle();
  const n = Math.min(rows.length, 12);
  rows.forEach((r, i) => r.style.setProperty('transition-delay', `${Math.min(i, 11) * 28}ms`));
  document.body.classList.add(OUT);
  if (!reduced()) await wait(240 + (n - 1) * 28);
}

/*
 * Gmail takes about a second to archive and load the next bundle. Rather
 * than a blank list, say what happened, centered where the rows were. It
 * only shows if the wait is long enough to notice.
 */
let note: HTMLElement | null = null;
export function showNote(text: string, markText = '✓') {
  const main = document.querySelector<HTMLElement>('div[role="main"]');
  if (!main) return;
  const r = main.getBoundingClientRect();
  note?.remove();
  note = document.createElement('div');
  note.id = 'gb-arch-note';
  Object.assign(note.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${Math.min(r.height, 240)}px` });
  const mark = document.createElement('i');
  mark.textContent = markText;
  const label = document.createElement('span');
  label.textContent = text;
  if (markText) note.append(mark);
  note.append(label);
  document.body.append(note);
  requestAnimationFrame(() => note?.classList.add('on'));
}
/** Change the note's words in place (no new fade). */
export function setNoteText(text: string) {
  const span = note?.querySelector('span');
  if (span) span.textContent = text;
}
function hideNote() {
  const n = note;
  note = null;
  if (!n) return;
  n.style.transitionDelay = '0ms';
  n.classList.remove('on');
  setTimeout(() => n.remove(), 240);
}

function clearRowStyles() {
  for (const r of visibleRows()) r.style.removeProperty('transition-delay');
}

/** Let the next list rise in, then drop the classes. */
export function rowsIn() {
  hideNote();
  clearRowStyles();
  document.body.classList.remove(OUT);
  document.body.classList.add(IN);
  setTimeout(() => document.body.classList.remove(IN), 700);
}

const checked = (r: HTMLElement) => !!r.querySelector('[role="checkbox"][aria-checked="true"]');

let busy = false;

export interface ArchiveResult {
  archived: number;
  /** The bundle had a full page: more may be left on the next one. */
  more: boolean;
  next: Bundle | null;
}

export type ClearAction = 'archive' | 'delete';

/** Archive every conversation in the bundle (Gmail's e). */
export const archiveBundle = (b: Bundle) => clearBundle(b, 'archive');
/** Move every conversation in the bundle to Trash (Gmail's #). Undo works the same. */
export const deleteBundle = (b: Bundle) => clearBundle(b, 'delete');

async function clearBundle(b: Bundle, how: ClearAction): Promise<ArchiveResult | null> {
  if (busy || b.kind === 'home') return null;
  busy = true;
  try {
    // The order as the user sees it now, to find "the next one" afterwards.
    const order = bundles.peek().map((x) => x.key);

    if (activeKey.peek() !== b.key) go(searchHash(b.query));
    const ready = await until(() => activeKey.peek() === b.key && !listLoading() && visibleRows().length > 0, 6000);
    if (!ready) return null;
    if (emailOpen()) {
      sendPageKey('u', 'KeyU', 85, false, 'body');
      await until(() => !emailOpen(), 1500);
    }
    const rows = visibleRows();
    const n = rows.length;
    // Gmail's keys go to the focused list; start from a clean selection.
    (rows.find((r) => r.classList.contains('btb')) ?? rows[0])?.focus({ preventScroll: true });
    const index = bundles.peek().findIndex((x) => x.key === b.key);
    await rowsOut(rows);
    if (rows.some(checked)) {
      sendPageKey('*', 'Digit8', 56, true);
      sendPageKey('n', 'KeyN', 78);
      await until(() => !visibleRows().some(checked), 1000);
    }
    sendPageKey('*', 'Digit8', 56, true);
    sendPageKey('a', 'KeyA', 65);
    if (!(await until(() => visibleRows().length > 0 && visibleRows().every(checked), 1500))) {
      dbg('archive bundle: select all did not take');
      rowsIn();
      return null;
    }
    const ids = readVisibleRows().map((r) => r.id).filter((x): x is string => !!x);
    if (how === 'delete') sendPageKey('#', 'Digit3', 51, true);
    else sendPageKey('e', 'KeyE', 69);
    showNote(`${b.name} ${how === 'delete' ? 'moved to Trash' : 'archived'}`);
    // One page is the whole bundle: don't wait for Gmail's round trip to
    // empty the list (most of a second); start loading the next bundle as
    // soon as Gmail has taken the key. With more pages, wait and see.
    const whole = n < 50;
    await until(() => visibleRows().length < n, whole ? 250 : 4000);
    dbg(how, 'bundle', b.key, n);

    const left = whole ? 0 : visibleRows().length;
    if (whole) markArchived(b.key, ids);
    let next: Bundle | null = null;
    if (left === 0) leaving.value = { bundle: { ...b, done: true }, index, at: Date.now() };
    if (left === 0 && prefs.peek().autoAdvance) {
      const now = bundles.peek();
      const i = order.indexOf(b.key);
      const after = [...order.slice(i + 1), ...order.slice(0, Math.max(i, 0))];
      for (const k of after) {
        const c = now.find((x) => x.key === k);
        if (c && c.kind !== 'home' && !c.done && c.total > 0) {
          next = c;
          break;
        }
      }
      const target = next;
      go(target ? searchHash(target.query) : '#inbox');
      // Keep the old list hidden until the next one is on screen.
      await until(() => !listLoading() && (target ? activeKey.peek() === target.key : true) && visibleRows().length > 0, 3000);
    }
    rowsIn();
    return { archived: n - left, more: n >= 50, next };
  } finally {
    busy = false;
  }
}
