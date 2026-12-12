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
import { listLoading, markArchived, undoToast } from '../gmail-dom/watch';
import { readVisibleRows } from '../gmail-dom/rows';
import { sendPageKey } from '../probe/observe';
import { activeKey, bundles, leaving, prefs } from '../state';
import { dbg } from '../debug';
import { dropSnapshot, onSwap, riseSnapshot, snapshotUp } from '../gmail-dom/snapshot';

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function until(ok: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (ok()) return true;
    await wait(20);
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
/** Rows Gmail brought back ticked after an Undo, while we untick them. */
const UNTICK = 'gb-untick';
const IN = 'gb-arch-in';
const STYLE_ID = 'gmail-bundles-archive-style';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function installStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  const rise = Array.from({ length: 12 }, (_, i) => `body.${IN} div[role="main"]:not(#gb-snap) tr.zA:nth-child(${i + 1}){animation-delay:${i * 22}ms}`).join('\n');
  st.textContent = `
body.${OUT} div[role="main"]:not(#gb-snap) tr.zA {
  transition: opacity 160ms ease, transform 240ms cubic-bezier(.3,0,.8,.15);
  opacity: 0 !important; transform: translateX(32px);
  pointer-events: none;
}
/* Gmail's ticks and blue selection never show: the rows just go (Jay: one motion, not select-then-act). */
body:is(.${OUT}, .${UNTICK}) div[role="main"]:not(#gb-snap) tr.zA [role="checkbox"][aria-checked="true"] { visibility: hidden !important; }
body:is(.${OUT}, .${UNTICK}) div[role="main"]:not(#gb-snap) tr.zA.x7, body:is(.${OUT}, .${UNTICK}) div[role="main"]:not(#gb-snap) tr.zA.x7 > td, body:is(.${OUT}, .${UNTICK}) div[role="main"]:not(#gb-snap) tr.zA.x7::after { background: transparent !important; }
body.${OUT} div[role="main"]:not(#gb-snap) td.TC,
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
body.${IN} div[role="main"]:not(#gb-snap) tr.zA { animation: gb-rise 260ms cubic-bezier(.2,0,0,1) both; }
${rise}
@media (prefers-reduced-motion: reduce) {
  body.${OUT} div[role="main"]:not(#gb-snap) tr.zA { transition: none; transform: none; }
  body.${IN} div[role="main"]:not(#gb-snap) tr.zA { animation: none; }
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
export function hideNote() {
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

/*
 * The next list is already on screen as a snapshot (lib/gmail-dom/snapshot):
 * let it rise in now, and when Gmail's real rows replace it, show them as
 * they are, with no second motion.
 */
export function handOffToSnapshot() {
  hideNote();
  riseSnapshot();
  const off = onSwap(() => {
    off();
    clearRowStyles();
    document.body.classList.remove(OUT);
  });
}

/** Finish a hand-off: Gmail's list is there, so the snapshot goes now if it hasn't. */
export function endHandOff() {
  if (snapshotUp()) dropSnapshot(true);
  else if (document.body.classList.contains(OUT)) rowsIn();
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
let lastClear = { key: '', at: 0 };
let untickTimer: ReturnType<typeof setInterval> | undefined;

/**
 * Gmail's Undo of a bundle clear brings the rows back still ticked from our
 * select-all, so the bundle would show up fully selected. Called on Undo:
 * the next time that bundle's rows are on screen, untick them out of sight.
 */
export function untickOnReturn() {
  if (!lastClear.key || Date.now() - lastClear.at > 30_000) return;
  const key = lastClear.key;
  const end = Date.now() + 60_000;
  const stop = () => {
    clearInterval(untickTimer);
    untickTimer = undefined;
  };
  stop();
  untickTimer = setInterval(() => {
    if (Date.now() > end) return stop();
    if (busy || activeKey.peek() !== key || emailOpen() || listLoading()) return;
    const rows = visibleRows();
    if (!rows.length) return;
    stop();
    if (!rows.every(checked)) return;
    document.body.classList.add(UNTICK);
    sendPageKey('*', 'Digit8', 56, true);
    sendPageKey('n', 'KeyN', 78);
    void until(() => !visibleRows().some(checked), 1500).then(() => document.body.classList.remove(UNTICK));
    dbg('untick after undo', key);
  }, 40);
}

export interface ArchiveResult {
  archived: number;
  /** The bundle had a full page: more may be left on the next one. */
  more: boolean;
  next: Bundle | null;
}

export type ClearAction = 'archive' | 'delete';

export interface ClearOpts {
  /** Told the next bundle as soon as Gmail has taken the key, before its list loads. */
  onNext?: (next: Bundle | null) => void;
}

/** Archive every conversation in the bundle (Gmail's e). */
export const archiveBundle = (b: Bundle, opts: ClearOpts = {}) => clearBundle(b, 'archive', opts);
/** Move every conversation in the bundle to Trash (Gmail's #). Undo works the same. */
export const deleteBundle = (b: Bundle, opts: ClearOpts = {}) => clearBundle(b, 'delete', opts);

async function clearBundle(b: Bundle, how: ClearAction, opts: ClearOpts = {}): Promise<ArchiveResult | null> {
  if (busy || b.kind === 'home') return null;
  busy = true;
  try {
    // The order as the user sees it now, to find "the next one" afterwards.
    const order = bundles.peek().map((x) => x.key);

    if (activeKey.peek() !== b.key) go(searchHash(b.query));
    // In full view Gmail hides the list while an email is open: no rows show
    // until it closes (live check 2026-12-12: Shift+E there did nothing).
    const ready = await until(() => activeKey.peek() === b.key && !listLoading() && (visibleRows().length > 0 || emailOpen()), 6000);
    if (!ready) return null;
    if (emailOpen()) {
      sendPageKey('u', 'KeyU', 85, false, 'body');
      await until(() => !emailOpen(), 1500);
      if (!(await until(() => visibleRows().length > 0, 3000))) return null;
    }
    const rows = visibleRows();
    const n = rows.length;
    // Gmail's keys go to the focused list; start from a clean selection.
    (rows.find((r) => r.classList.contains('btb')) ?? rows[0])?.focus({ preventScroll: true });
    const index = bundles.peek().findIndex((x) => x.key === b.key);
    // Select while the rows slide out: they are already fading, so Gmail's
    // ticks never show, and the wait for select-all overlaps the motion.
    const out = rowsOut(rows);
    if (rows.some(checked)) {
      sendPageKey('*', 'Digit8', 56, true);
      sendPageKey('n', 'KeyN', 78);
      await until(() => !visibleRows().some(checked), 1000);
    }
    sendPageKey('*', 'Digit8', 56, true);
    sendPageKey('a', 'KeyA', 65);
    if (!(await until(() => visibleRows().length > 0 && visibleRows().every(checked), 1500))) {
      dbg('archive bundle: select all did not take');
      await out;
      rowsIn();
      return null;
    }
    const ids = readVisibleRows().map((r) => r.id).filter((x): x is string => !!x);
    const toastBefore = undoToast();
    if (how === 'delete') sendPageKey('#', 'Digit3', 51, true);
    else sendPageKey('e', 'KeyE', 69);
    showNote(`${b.name} ${how === 'delete' ? 'moved to Trash' : 'archived'}`);
    // One page is the whole bundle: move on as soon as Gmail has taken the
    // key (its Undo toast shows in ~30ms) rather than waiting for the list
    // to empty. With more pages, wait and see what is left.
    const whole = n < 50;
    const taken = () => visibleRows().length < n || (undoToast() !== '' && undoToast() !== toastBefore);
    await until(whole ? taken : () => visibleRows().length < n, whole ? 250 : 4000);
    await out;
    dbg(how, 'bundle', b.key, n);
    lastClear = { key: b.key, at: Date.now() };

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
      opts.onNext?.(target);
      go(target ? searchHash(target.query) : '#inbox');
      const snap = snapshotUp();
      if (snap) handOffToSnapshot();
      // Keep the old list hidden until the next one is on screen.
      await until(() => !listLoading() && (target ? activeKey.peek() === target.key : true) && visibleRows().length > 0, 3000);
      if (snap) {
        endHandOff();
        return { archived: n - left, more: n >= 50, next };
      }
    }
    rowsIn();
    return { archived: n - left, more: n >= 50, next };
  } finally {
    busy = false;
  }
}
