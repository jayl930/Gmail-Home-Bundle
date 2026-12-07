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
import { emailOpen, readerRoot, splitPane } from '../gmail-dom/reader';
import { scrollers, sendPageKey } from '../probe/observe';
import { expandPanel, focusPanelTick, keyLayerPaused, readerOpen, splitView, zone } from '../state';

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

/** The scrollable area of the open email. */
function readerScroller(): HTMLElement | null {
  const reader = readerRoot();
  if (!reader) return null;
  const body = q('messageBody', reader) ?? reader;
  return scrollers().find((s) => s !== document.scrollingElement && s.contains(body)) ?? null;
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

const SCROLL_STEP = 64;

function describeTarget(e: Event): string {
  const t = e.composedPath()[0] as HTMLElement | undefined;
  if (!t || !t.tagName) return String(t);
  const role = t.getAttribute?.('role');
  return t.tagName.toLowerCase() + (role ? `[role=${role}]` : '') + (t.className && typeof t.className === 'string' ? '.' + t.className.split(/\s+/).slice(0, 3).join('.') : '');
}

export function installKeyLayer(opts: { toggleKey: string; onToggle: () => void }): () => void {
  const seen = new WeakSet<Event>();
  const ARROWS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', opts.toggleKey]);
  const log = (e: KeyboardEvent, what: string) => {
    if (ARROWS.has(e.key)) console.info('[gmail-bundles] key', e.key, '→', what, '| target:', describeTarget(e), '| zone:', zone.peek());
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

    if (e.key === opts.toggleKey && !e.shiftKey) {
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
          focusPanelTick.value++;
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
   * The exception to "after Gmail": ← and →. Gmail treats its list as a grid
   * (← and → move between cells, and ← from the first cell jumps to its
   * sidebar), so we must see them first. ← closes an open email, else goes
   * to our panel; → in the list opens the email. Never in fields or menus.
   */
  const onArrowCapture = (e: KeyboardEvent) => {
    if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || !e.isTrusted || keyLayerPaused.value) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (isTypingTarget(e)) return;
    if (e.composedPath().some((n) => n instanceof HTMLElement && (n.dataset.gbHost !== undefined || n.getAttribute('role') === 'navigation'))) return;
    const claim = (what: string) => {
      seen.add(e);
      e.preventDefault();
      e.stopPropagation();
      log(e, 'claimed before Gmail: ' + what);
    };

    if (e.key === 'ArrowLeft') {
      // An open email always closes first, wherever focus is (list or pane).
      // Only with no email open does ← go on to the panel.
      if (emailOpen()) {
        claim('close email');
        closeEmail();
        return;
      }
      if (!visibleRows().length) return;
      claim('focus panel');
      expandPanel();
      focusPanelTick.value++;
      return;
    }

    // →: Gmail treats its list as a grid and moves between cells; we open the
    // email under Gmail's cursor instead. Only from the list, never inside an email.
    if (!visibleRows().length || currentZone() !== 'list') return;
    if (emailOpen() && focusInReader()) return;
    claim('open email');
    sendPageKey('o', 'KeyO', 79, false, 'active');
    afterOpen();
  };
  window.addEventListener('keydown', onArrowCapture, true);

  // Bubble phase only, so Gmail's own handlers run first. Document as well as
  // window, in case Gmail stops propagation at the document.
  document.addEventListener('keydown', onKey, false);
  window.addEventListener('keydown', onKey, false);
  return () => {
    window.removeEventListener('keydown', onArrowCapture, true);
    document.removeEventListener('keydown', onKey, false);
    window.removeEventListener('keydown', onKey, false);
  };
}
