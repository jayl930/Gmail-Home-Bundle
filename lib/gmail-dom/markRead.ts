/**
 * Mark an email read as soon as it shows in the right split pane.
 *
 * In the reading pane Gmail waits about 3 seconds before it marks an email
 * read (measured on Jay's Gmail 2026-12-07: 3.2s), and it forgets if you
 * open another one sooner. Clicking quickly through a bundle left every
 * email unread. We send Gmail's own Shift+I once, when a new unread email
 * opens. Full-view emails are left alone: Gmail marks those at once.
 */
import { sendPageKey } from '../probe/observe';
import { splitPane } from './reader';
import { isVisible } from './selectors';

let handled: string | null = null;

export function markReadOnOpen(enabled: boolean) {
  const pane = splitPane();
  const h = pane ? [...pane.querySelectorAll<HTMLElement>('h2.hP[data-thread-perm-id]')].find(isVisible) : undefined;
  if (!h) {
    if (!pane) handled = null; // pane closed: a later open counts again
    return;
  }
  const id = '#' + h.dataset.threadPermId;
  if (id === handled) return; // once per open, so Shift+U to keep it unread sticks
  handled = id;
  if (!enabled) return;
  // Gmail's Shift+I acts on its cursor row: only send it when that row is this email and still unread.
  const row = document.querySelector<HTMLElement>('div[role="main"] tr.zA.btb');
  if (!row || !isVisible(row) || !row.classList.contains('zE')) return;
  if (row.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') !== id) return;
  const a = document.activeElement as HTMLElement | null;
  if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
  sendPageKey('I', 'KeyI', 73, true);
}
