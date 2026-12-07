/**
 * The open email, in either layout. Verified on real Gmail 2026-12-06:
 * - Right split: a flex row `.Nr` holds [list `.Nu.tf`][divider `.Nt`][pane `.Nu.S3`].
 *   The pane shows "No conversations selected" when nothing is open, and
 *   Gmail's `u` empties it. The hash does not change when an email opens.
 * - No split: the email replaces the list inside [role=main]; `u` goes back.
 * An open email has a visible subject heading `h2.hP`.
 */
import { isVisible } from './selectors';
import { nudgeGmailLayout } from './layout';

export const SPLIT_PANE = 'div.Nu.S3';
const SUBJECT = 'h2.hP';

export function splitPane(): HTMLElement | null {
  const p = document.querySelector<HTMLElement>(`div[role="main"] ${SPLIT_PANE}`);
  return p && isVisible(p) ? p : null;
}

/** The visible subject heading of the open email, if any. */
function subject(): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>(`div[role="main"] ${SUBJECT}`)].find(isVisible) ?? null;
}

export function emailOpen(): boolean {
  return !!subject();
}

/** The element that holds the open email (the split pane, or the main area in full view). */
export function readerRoot(): HTMLElement | null {
  const s = subject();
  if (!s) return null;
  return (s.closest(SPLIT_PANE) as HTMLElement | null) ?? (s.closest('div[role="main"]') as HTMLElement | null);
}

/*
 * Hide the split pane while it is empty, so the list gets the full width
 * (like closing Shortwave's reader). Gmail's own split stays on.
 */
const STYLE_ID = 'gmail-bundles-page-style';
export const PANE_EMPTY_CLASS = 'gb-pane-empty';

export function installPageStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = `.${PANE_EMPTY_CLASS} > .Nt, .${PANE_EMPTY_CLASS} > ${SPLIT_PANE} { display: none !important; }`;
  document.head.append(st);
}

/** Toggle the empty-pane class on Gmail's split row. Returns whether the pane is hidden. */
export function syncEmptyPane(enabled: boolean, hold = false): boolean {
  const pane = document.querySelector<HTMLElement>(`div[role="main"] ${SPLIT_PANE}`);
  const row = pane?.parentElement;
  if (!pane || !row) return false;
  const empty = enabled && !hold && !pane.querySelector(SUBJECT);
  if (row.classList.contains(PANE_EMPTY_CLASS) !== empty) {
    row.classList.toggle(PANE_EMPTY_CLASS, empty);
    nudgeGmailLayout();
  }
  return empty;
}

/*
 * Switching emails in the right split: Gmail empties the pane for a moment
 * (longer when it has to fetch the email, so mostly for unread mail) before
 * the next one shows. Read literally, that is "reader closed": the pane got
 * hidden, the list went full width and the panel came out of its rail, then
 * all of it went back a moment later, which looked like a blink
 * (seen 2026-12-07: 70ms gap). So an email that was showing counts as still
 * open for a short grace, and for longer right after a row was picked.
 */
const CLOSE_GRACE = 150;
const PICK_GRACE = 1500;
let emptySince: number | null = null;
let pickAt = -Infinity;
let holdTimer: ReturnType<typeof setTimeout> | undefined;

/** A row was clicked or opened with a key: an email is on its way. */
export function notePick() {
  pickAt = performance.now();
}

/**
 * Whether the reader should count as open. `raw` is what the page shows now,
 * `wasOpen` what we showed last. Calls `wake` when a hold runs out.
 */
export function holdReader(raw: boolean, wasOpen: boolean, wake: () => void): { open: boolean; held: boolean } {
  const now = performance.now();
  clearTimeout(holdTimer);
  if (raw) {
    emptySince = null;
    return { open: true, held: false };
  }
  if (!wasOpen || !splitPane()) {
    emptySince = null;
    return { open: false, held: false };
  }
  emptySince ??= now;
  const until = Math.max(emptySince + CLOSE_GRACE, pickAt + PICK_GRACE);
  if (now >= until) {
    emptySince = null;
    return { open: false, held: false };
  }
  holdTimer = setTimeout(wake, until - now + 30);
  return { open: true, held: true };
}

/** Track row picks (mouse, or Enter/o on Gmail's list). Returns a remover. */
export function watchPicks(): () => void {
  const onDown = (e: MouseEvent) => {
    if (e.button === 0 && (e.target as Element | null)?.closest?.('div[role="main"] tr.zA')) notePick();
  };
  const onKey = (e: KeyboardEvent) => {
    // Closing or archiving on purpose: no reason to wait for another email.
    if (['Escape', 'ArrowLeft', 'u', 'e', 'E', '#', 'd', 'D'].includes(e.key)) pickAt = -Infinity;
    if ((e.key === 'Enter' || e.key === 'o' || e.key === 'ArrowRight') && (document.activeElement as Element | null)?.closest?.('tr.zA')) notePick();
  };
  window.addEventListener('mousedown', onDown, true);
  window.addEventListener('keydown', onKey, true);
  return () => {
    window.removeEventListener('mousedown', onDown, true);
    window.removeEventListener('keydown', onKey, true);
  };
}
