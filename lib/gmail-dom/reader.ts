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
export function syncEmptyPane(enabled: boolean): boolean {
  const pane = document.querySelector<HTMLElement>(`div[role="main"] ${SPLIT_PANE}`);
  const row = pane?.parentElement;
  if (!pane || !row) return false;
  const empty = enabled && !pane.querySelector(SUBJECT);
  if (row.classList.contains(PANE_EMPTY_CLASS) !== empty) {
    row.classList.toggle(PANE_EMPTY_CLASS, empty);
    nudgeGmailLayout();
  }
  return empty;
}
