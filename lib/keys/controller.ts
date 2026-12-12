/**
 * Arrow-key layer over Gmail's list and reader.
 *
 * Rules (see README):
 * - Listen after Gmail: window, bubble phase. If Gmail handled a key
 *   (defaultPrevented) or stopped it, we never see it or we leave it alone.
 * - Never act in text fields, compose, search, menus or dialogs.
 * - Never reorder Gmail's rows: we move Gmail's own cursor by sending it j/k.
 * - Keys we send are untrusted events, and we ignore untrusted events, so
 *   there is no loop.
 * The panel handles its own keys inside its shadow root.
 */
import { SEL, q, visibleRows } from '../gmail-dom/selectors';
import { keyOn } from './catalog';
import { emailOpen, readerRoot, splitPane } from '../gmail-dom/reader';
import { scrollers, sendPageKey } from '../probe/observe';
import { dbg } from '../debug';
import { archiveBundle, deleteBundle, untickOnReturn } from './bundleArchive';
import { toggleViewAll } from './viewAll';
import { restoreRows, rowOut } from './rowOut';
import { archiveInPlace } from './archiveInPlace';
import { HOME_KEY } from '../bundles/group';
import { isInboxView } from '../gmail-dom/watch';
import { inTrashOrSpam } from '../gmail-dom/hash';
import { onSwap, snapshotUp } from '../gmail-dom/snapshot';
import { fillLabel } from './relabel';
import { setOnMissed } from '../gmail-dom/watch';
import { restoreDropped } from '../gmail-dom/watch';
import { homeCursorToTop, homeStep } from '../home/view';
import { activeKey, bundles, expandPanel, focusPanel, keyLayerPaused, prefs, readerOpen, scanning, splitView, zone } from '../state';
import type { Bundle } from '../bundles/group';

const TYPING_ROLES = new Set(['textbox', 'combobox', 'searchbox', 'menu', 'menuitem', 'spinbutton', 'slider']);

export function isTypingTarget(e: Event): boolean {
  for (const n of e.composedPath()) {
    if (!(n instanceof HTMLElement)) continue;
    const tag = n.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || n.isContentEditable) return true;
    const role = n.getAttribute('role');
    if (role && (TYPING_ROLES.has(role) || role === 'dialog' || role === 'alertdialog')) return true;
  }
  return false;
}

/**
 * The scrollable area of the open email: the nearest scrolling ancestor of its
 * subject (full view: `.Tm.aeJ`, verified 2026-12-07). Found by overflow style,
 * not by content height, so it is found for short emails too.
 */
function readerScroller(): HTMLElement | null {
  const reader = readerRoot();
  if (!reader) return null;
  const start = (reader.querySelector<HTMLElement>('h2.hP') ?? q('messageBody', reader) ?? reader) as HTMLElement;
  for (let n: HTMLElement | null = start; n && n !== document.body; n = n.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(n).overflowY)) return n;
  }
  return scrollers().find((s) => s !== document.scrollingElement && s.contains(start)) ?? null;
}

function focusInReader(): boolean {
  const reader = readerRoot();
  const a = document.activeElement;
  return !!reader && !!a && a !== document.body && (reader.contains(a) || !!readerScroller()?.contains(a));
}

/** Close the open email the way Gmail does (u): back to the list, or empty the split pane. */
function closeEmail() {
  sendPageKey('u', 'KeyU', 85, false, 'body');
  zone.value = 'list';
  setTimeout(focusGmailList, 150);
}

/** Put focus on Gmail's page (not an input) so Gmail's shortcuts apply. */
export function focusGmailList() {
  const a = document.activeElement as HTMLElement | null;
  if (a && a !== document.body) a.blur();
  zone.value = 'list';
  // Gmail keeps focus on its cursor row; put it back there so Gmail's own keys work.
  const focusRow = () => {
    const row = visibleRows().find((r) => r.matches(SEL.cursorRow.join(','))) ?? visibleRows()[0];
    row?.focus({ preventScroll: true });
    return !!row;
  };
  if (!focusRow()) setTimeout(focusRow, 400);
  // Home in sections: start on the first row shown, not Gmail's newest.
  homeCursorToTop();
}

/** Move focus into the open email so arrows scroll it. */
export function focusReader(): boolean {
  const s = readerScroller();
  if (!s) return false;
  if (!s.hasAttribute('tabindex')) s.setAttribute('tabindex', '-1');
  s.focus({ preventScroll: true });
  zone.value = 'reader';
  return document.activeElement === s;
}

/** Read live from the page: the readerOpen/splitView signals can lag a frame behind Gmail. */
function currentZone(): 'list' | 'reader' {
  if (!emailOpen()) return 'list';
  if (!splitPane() || !visibleRows().length) return 'reader';
  return focusInReader() ? 'reader' : 'list';
}

function afterOpen() {
  // Gmail opens the email a moment later; then move focus into it.
  let tries = 0;
  const tick = () => {
    if (emailOpen() && focusReader()) return;
    if (++tries < 20) setTimeout(tick, 100);
  };
  setTimeout(tick, 120);
}

const SCROLL_STEP = 96;

/*
 * Quick presses add up: a smooth scroll that is still running would be
 * restarted from where it is by a plain scrollBy, so a fast ↓↓↓ moved one
 * step. Keep the target and add each press to it.
 */
let scrollGoal: { el: HTMLElement; top: number; at: number } | null = null;
function scrollReader(s: HTMLElement, step: number, repeat: boolean) {
  const max = s.scrollHeight - s.clientHeight;
  const moving = scrollGoal && scrollGoal.el === s && performance.now() - scrollGoal.at < 450 && Math.abs(s.scrollTop - scrollGoal.top) > 1;
  const from = moving ? scrollGoal!.top : s.scrollTop;
  const top = Math.max(0, Math.min(max, from + step));
  scrollGoal = { el: s, top, at: performance.now() };
  s.scrollTo({ top, behavior: repeat ? 'auto' : 'smooth' });
}

/**
 * Archiving takes the row out of this list: the inbox, or a bundle (bundles
 * are in:inbox searches). Elsewhere (Home, a label, Sent, a search) Gmail
 * keeps the row and only its Inbox chip goes.
 */
function archiveRemovesRow(): boolean {
  const k = activeKey.peek();
  return isInboxView() || (!!k && k !== HOME_KEY);
}

/**
 * The row e, d and # act on: the focused row, or, when focus fell back to
 * the page (Gmail does that after it archives the focused row), the row
 * under Gmail's cursor. QA 2026-12-11: every second e did nothing.
 */
function targetRow(e: Event): HTMLElement | null {
  const t = e.composedPath()[0];
  const own = t instanceof Element ? (t.closest('tr.zA') as HTMLElement | null) : null;
  if (own) return own;
  if (t !== document.body && t !== document.documentElement) return null;
  const row = visibleRows().find((r) => r.matches(SEL.cursorRow.join(','))) ?? null;
  row?.focus({ preventScroll: true });
  return row;
}

/** Any row ticked in Gmail's list (then e is Gmail's own: archive the selection). */
function anyRowChecked(): boolean {
  return visibleRows().some((r) => r.querySelector('[role="checkbox"][aria-checked="true"]'));
}

/** A Gmail menu, popup or dialog is showing: Esc belongs to it. */
function popupOpen(): boolean {
  return [...document.querySelectorAll<HTMLElement>('[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"]')].some(
    (n) => n.offsetParent !== null && n.getBoundingClientRect().height > 0,
  );
}

function describeTarget(e: Event): string {
  const t = e.composedPath()[0] as HTMLElement | undefined;
  if (!t || !t.tagName) return String(t);
  const role = t.getAttribute?.('role');
  return t.tagName.toLowerCase() + (role ? `[role=${role}]` : '') + (t.className && typeof t.className === 'string' ? '.' + t.className.split(/\s+/).slice(0, 3).join('.') : '');
}

/**
 * The cursor row is the last one in a label bundle: emptying it finishes the
 * bundle, so do what Shift+E does (fold it, go on to the next one). A plain
 * e or d there left Gmail's bare "No messages matched" search on screen, with
 * no bundle and no header (QA 2026-12-12).
 */
function lastOfBundle(): Bundle | null {
  if (!prefs.peek().autoAdvance) return null;
  const b = bundles.peek().find((x) => x.key === activeKey.peek());
  if (!b || b.kind === 'home') return null;
  return visibleRows().length === 1 ? b : null;
}

export function installKeyLayer(opts: { toggleKey: string; onToggle: () => void }): () => void {
  setOnMissed(fillLabel);
  const seen = new WeakSet<Event>();
  const ARROWS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', opts.toggleKey]);
  const log = (e: KeyboardEvent, what: string) => {
    if (ARROWS.has(e.key)) dbg('key', e.key, '→', what, '| target:', describeTarget(e), '| zone:', zone.peek());
  };
  const onKey = (e: KeyboardEvent) => {
    // We listen on both document and window (after Gmail on each); act once.
    if (seen.has(e)) return;
    seen.add(e);
    if (!e.isTrusted) return;
    if (keyLayerPaused.value) return log(e, 'skipped: probe running');
    if (e.defaultPrevented) return log(e, 'skipped: Gmail handled it');
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTypingTarget(e)) return log(e, 'skipped: typing target');
    // Events from inside our panel are the panel's business.
    if (e.composedPath().some((n) => n instanceof HTMLElement && n.dataset.gbHost !== undefined)) return;
    log(e, `handling (reader ${readerOpen.value ? 'open' : 'closed'}, split ${splitView.value}, rows ${visibleRows().length})`);

    if (e.key === opts.toggleKey && !e.shiftKey && keyOn('collapse')) {
      e.preventDefault();
      opts.onToggle();
      return;
    }
    if (e.shiftKey) return;

    const z = currentZone();
    zone.value = z;
    if (z === 'list') {
      if (!visibleRows().length) return;
      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          sendPageKey('j', 'KeyJ', 74, false, 'body');
          return;
        case 'ArrowUp':
          e.preventDefault();
          sendPageKey('k', 'KeyK', 75, false, 'body');
          return;
        case 'ArrowRight':
          e.preventDefault();
          sendPageKey('o', 'KeyO', 79, false, 'body');
          afterOpen();
          return;
        case 'Enter':
          // Gmail opens on Enter itself; we only follow focus into the email.
          afterOpen();
          return;
        case 'Escape':
          // Split view with an email open and focus on the list: close it.
          if (!emailOpen()) return;
          e.preventDefault();
          closeEmail();
          return;
        case 'ArrowLeft':
          e.preventDefault();
          expandPanel();
          focusPanel();
          return;
      }
    } else {
      switch (e.key) {
        case 'ArrowDown':
        case 'ArrowUp': {
          const s = readerScroller();
          if (!s) return;
          if (s.contains(document.activeElement)) return; // the browser scrolls it natively
          e.preventDefault();
          s.scrollBy({ top: e.key === 'ArrowDown' ? SCROLL_STEP : -SCROLL_STEP, behavior: 'smooth' });
          return;
        }
        case 'ArrowLeft':
        case 'Escape':
          e.preventDefault();
          closeEmail();
          return;
      }
    }
  };
  /*
   * The exceptions to "after Gmail". Gmail treats its list as a grid (← and →
   * move between cells, ← from the first cell jumps to its sidebar) and it
   * eats ↑ ↓ Esc on an open email's heading. So we see these first:
   * - ← closes an open email, else goes to our panel.
   * - → in the list opens the email under Gmail's cursor.
   * - In an open email: ↑ ↓ scroll it, Esc closes it.
   * Never in fields, menus or dialogs, and never in Gmail's sidebar.
   */
  const CAPTURED = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Escape', 'e', 'E', 'd', 'D', '#', 'j', 'k', 'V']);
  const onCapture = (e: KeyboardEvent) => {
    if (!CAPTURED.has(e.key) || !e.isTrusted || keyLayerPaused.value) return;
    if (e.key === 'V') {
      // Shift+V in a pinned bundle: View all (archived too), and back.
      if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e) || !keyOn('viewAll')) return;
      if (!toggleViewAll()) return;
      seen.add(e);
      e.preventDefault();
      e.stopPropagation();
      log(e, 'claimed before Gmail: view all');
      return;
    }
    const bundleKey = /^[eEdD]$/.test(e.key) && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey;
    if (bundleKey) {
      // Shift+E in a bundle's list: archive the whole bundle. Shift+D: move it to Trash.
      if (isTypingTarget(e)) return;
      if (!keyOn(e.key.toLowerCase() === 'd' ? 'trashBundle' : 'archiveBundle')) return;
      const t = e.composedPath()[0];
      // The list, or an open email: in full view focus sits on Gmail's
      // scroller around the main area (div.Tm.aeJ), not inside it. Missing
      // that let Gmail take Shift+E as a plain e (QA 2026-12-11).
      const inPanel = e.composedPath().some((n) => n instanceof HTMLElement && n.dataset.gbHost !== undefined);
      const inReader = emailOpen() && !inPanel && t instanceof Element && !t.closest('[role="navigation"]') && (t.contains(readerRoot()) || !!readerRoot()?.contains(t) || !!readerScroller()?.contains(t));
      const inList = t === document.body || (t instanceof Element && !!t.closest('div[role="main"]')) || inReader;
      const b = bundles.peek().find((x) => x.key === activeKey.peek());
      if (!inList) return;
      seen.add(e);
      e.preventDefault();
      e.stopPropagation();
      // Never let Gmail see a shifted e: some builds treat it as plain e.
      if (!b || b.kind === 'home') return log(e, 'claimed: Shift+E outside a bundle, ignored');
      seen.add(e);
      e.preventDefault();
      e.stopPropagation();
      log(e, 'claimed before Gmail: clear bundle');
      void (e.key.toLowerCase() === 'd' ? deleteBundle(b) : archiveBundle(b));
      return;
    }
    const plainD = e.key === 'd' && !e.shiftKey;
    if ((e.key === '#' || plainD) && inTrashOrSpam()) {
      if (!plainD || isTypingTarget(e) || e.ctrlKey || e.metaKey || e.altKey) return; // # stays Gmail's own
      // Never Gmail's d (compose in a new tab), and no delete forever from a d.
      seen.add(e);
      e.preventDefault();
      e.stopPropagation();
      return log(e, 'claimed: d in Trash or Spam, ignored');
    }
    if ((e.key === '#' || plainD) && keyOn('deleteRow') && !e.ctrlKey && !e.metaKey && !e.altKey && !isTypingTarget(e)) {
      // Like e: with no row ticked, delete the row under the cursor.
      // d does the same as #. Gmail's own d (compose in a new tab) never runs:
      // in an open email or on ticked rows it becomes Gmail's #, elsewhere nothing.
      const row = emailOpen() || anyRowChecked() ? null : targetRow(e);
      if (emailOpen() || !row || anyRowChecked()) {
        if (!plainD) return;
        seen.add(e);
        e.preventDefault();
        e.stopPropagation();
        const inPanel = e.composedPath().some((n) => n instanceof HTMLElement && n.dataset.gbHost !== undefined);
        if (inPanel || (!emailOpen() && !anyRowChecked())) return log(e, 'claimed: d with nothing to delete');
        log(e, 'claimed before Gmail: d = #');
        sendPageKey('#', 'Digit3', 51, true, 'active');
        return;
      }
      seen.add(e);
      e.preventDefault();
      e.stopPropagation();
      const lastD = lastOfBundle();
      if (lastD) {
        log(e, 'claimed before Gmail: delete the last row = trash the bundle');
        void deleteBundle(lastD);
        return;
      }
      log(e, 'claimed before Gmail: delete cursor row');
      rowOut(row as HTMLElement, () => {
        sendPageKey('x', 'KeyX', 88, false, 'active');
        sendPageKey('#', 'Digit3', 51, true, 'active');
      });
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (isTypingTarget(e)) return;
    if (e.composedPath().some((n) => n instanceof HTMLElement && (n.dataset.gbHost !== undefined || n.getAttribute('role') === 'navigation'))) return;
    const claim = (what: string) => {
      seen.add(e);
      e.preventDefault();
      e.stopPropagation();
      log(e, 'claimed before Gmail: ' + what);
    };
    const open = emailOpen();

    if (e.key === 'e' && keyOn('archiveRow') && !inTrashOrSpam()) {
      // Gmail's e in the list needs a selected row ("No conversations
      // selected"). With none selected, archive the row under the cursor:
      // select it (x), then e. Gmail removes it and keeps the cursor here.
      const row = open || anyRowChecked() ? null : targetRow(e);
      if (!row) return;
      if (!archiveRemovesRow()) {
        // Home, a label, Sent, a search: Gmail keeps the row, only its Inbox chip goes.
        claim('archive cursor row in place');
        archiveInPlace(row as HTMLElement);
        return;
      }
      const lastE = lastOfBundle();
      if (lastE) {
        claim('archive the last row = archive the bundle');
        void archiveBundle(lastE);
        return;
      }
      claim('archive cursor row');
      // One motion: the row slides out with its tick never showing (lib/keys/rowOut).
      rowOut(row as HTMLElement, () => {
        sendPageKey('x', 'KeyX', 88, false, 'active');
        sendPageKey('e', 'KeyE', 69, false, 'active');
      });
      return;
    }

    if (e.key === 'ArrowLeft') {
      // An open email always closes first, wherever focus is (list or pane).
      // Only with no email open does ← go on to the panel.
      if (open) {
        claim('close email');
        closeEmail();
        return;
      }
      // From the list, or from nowhere in particular (an empty result leaves
      // focus on the page body). Elsewhere, Gmail keeps its own ←.
      const t = e.composedPath()[0];
      const fromPage = t === document.body || t === document.documentElement;
      if (!fromPage && !(t instanceof Element && t.closest('div[role="main"]'))) return;
      claim('focus panel');
      expandPanel();
      focusPanel();
      return;
    }

    if (e.key === 'Escape') {
      if (!open || popupOpen()) return;
      claim('close email');
      closeEmail();
      return;
    }

    const z = currentZone();
    zone.value = z;
    // Home in sections: rows show in section order, not Gmail's date order.
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'j' || e.key === 'k') && z === 'list') {
      if (homeStep(e.key === 'ArrowDown' || e.key === 'j' ? 1 : -1)) claim('home step');
      return;
    }
    if (e.key === 'j' || e.key === 'k') return;
    if (e.key === 'ArrowRight') {
      if (z !== 'list' || !visibleRows().length) return;
      claim('open email');
      sendPageKey('o', 'KeyO', 79, false, 'active');
      afterOpen();
      return;
    }

    // ↑ ↓ in an open email scroll it. In the list, Gmail moves its own cursor.
    if (!open || z !== 'reader') return;
    const s = readerScroller();
    if (!s) return;
    claim('scroll email');
    scrollReader(s, e.key === 'ArrowDown' ? SCROLL_STEP : -SCROLL_STEP, e.repeat);
  };
  /*
   * While a snapshot stands in for Gmail's list, the list isn't there yet:
   * keys that act on it are held, and replayed once the real rows are in.
   */
  const HOLD = new Set(['ArrowUp', 'ArrowDown', 'ArrowRight', 'Enter', 'j', 'k', 'o', 'x', 'e', 's', '#', 'E', 'D']);
  const held: { key: string; code: string; keyCode: number; shift: boolean }[] = [];
  const onHold = (e: KeyboardEvent) => {
    if (!snapshotUp() || !e.isTrusted || !HOLD.has(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTypingTarget(e)) return;
    if (e.composedPath().some((n) => n instanceof HTMLElement && n.dataset.gbHost !== undefined)) return; // our panel's own keys
    if ((e.key === 'D' || e.key === 'E') && !e.shiftKey) return;
    seen.add(e);
    e.preventDefault();
    e.stopImmediatePropagation();
    if (held.length < 8) held.push({ key: e.key, code: e.code, keyCode: e.keyCode, shift: e.shiftKey });
    dbg('key', e.key, '→ held until the list loads');
  };
  const replay = () => {
    const keys = held.splice(0);
    if (keys.length) dbg('replaying held keys', keys.map((k) => k.key).join(' '));
    for (const k of keys) {
      if (k.key === 'E' || k.key === 'D') {
        const b = bundles.peek().find((x) => x.key === activeKey.peek());
        if (b && b.kind !== 'home' && keyOn(k.key === 'D' ? 'trashBundle' : 'archiveBundle')) void (k.key === 'D' ? deleteBundle(b) : archiveBundle(b));
        return; // anything after it belongs to the next bundle
      }
      if (!visibleRows().length) return;
      if (k.key === 'ArrowDown') sendPageKey('j', 'KeyJ', 74, false, 'body');
      else if (k.key === 'ArrowUp') sendPageKey('k', 'KeyK', 75, false, 'body');
      else if (k.key === 'ArrowRight' || k.key === 'Enter') {
        sendPageKey('o', 'KeyO', 79, false, 'body');
        afterOpen();
        return; // the email is opening: later keys were meant for the list
      } else sendPageKey(k.key, k.code, k.keyCode, k.shift, 'body');
    }
  };
  const offSwap = onSwap(() => setTimeout(replay, 0));
  /*
   * While Refresh reads the inbox pages, or a label is being filled in, the
   * list on screen is hidden and is not the one the user sees: Gmail's keys
   * would act on mail they can't see (e on inbox page 2, say), and our panel
   * keys would navigate away mid-read (QA 2026-12-11). Drop shortcut keys
   * until it is done; it takes a few seconds and shows a note.
   */
  const onBusy = (e: KeyboardEvent) => {
    if (!scanning.peek() || !e.isTrusted || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Tab' || e.key === 'Shift' || e.key === 'Escape' || e.key.startsWith('F')) return;
    if (isTypingTarget(e)) return;
    seen.add(e);
    e.preventDefault();
    e.stopImmediatePropagation();
    dbg('key', e.key, '→ dropped: bundles are refreshing');
  };
  window.addEventListener('keydown', onBusy, true);
  window.addEventListener('keydown', onHold, true);
  window.addEventListener('keydown', onCapture, true);

  // Gmail's Undo: z, or the Undo link in its toast.
  const onUndoKey = (e: KeyboardEvent) => {
    if (e.key === 'z' && e.isTrusted && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !isTypingTarget(e)) {
      restoreRows(); // Gmail brings back the same row elements
      untickOnReturn();
      setTimeout(restoreDropped, 300);
    }
  };
  const onUndoClick = (e: MouseEvent) => {
    const t = e.target instanceof Element ? e.target : null;
    if (t?.closest('#link_undo') || (t?.closest('[role="alert"]') && t.textContent?.trim() === 'Undo')) {
      restoreRows();
      untickOnReturn();
      setTimeout(restoreDropped, 300);
    }
  };
  window.addEventListener('keydown', onUndoKey, true);
  document.addEventListener('click', onUndoClick, true);

  // Bubble phase only, so Gmail's own handlers run first. Document as well as
  // window, in case Gmail stops propagation at the document.
  document.addEventListener('keydown', onKey, false);
  window.addEventListener('keydown', onKey, false);
  return () => {
    offSwap();
    window.removeEventListener('keydown', onBusy, true);
    window.removeEventListener('keydown', onHold, true);
    window.removeEventListener('keydown', onCapture, true);
    window.removeEventListener('keydown', onUndoKey, true);
    document.removeEventListener('click', onUndoClick, true);
    document.removeEventListener('keydown', onKey, false);
    window.removeEventListener('keydown', onKey, false);
  };
}
