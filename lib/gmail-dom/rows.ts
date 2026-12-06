import { q, qa, visibleRows } from './selectors';

export interface ThreadRow {
  id: string | null;
  unread: boolean;
  important: boolean;
  senders: string[];
  subject: string;
  labels: string[];
  el: HTMLElement;
}

/** Labels Gmail shows as chips but that are not user labels. */
const SYSTEM_CHIPS = new Set(['Inbox', 'Important', 'Starred', 'Sent', 'Drafts', 'Spam', 'Trash']);

export function labelName(chip: Element): string {
  const t = (chip.getAttribute('title') || chip.textContent || '').trim();
  return t;
}

export function parseRow(el: HTMLElement): ThreadRow {
  const idEl = q('threadId', el);
  const id = idEl?.getAttribute('data-thread-id') ?? idEl?.getAttribute('data-legacy-thread-id') ?? null;
  const senders = qa('sender', el)
    .map((s) => s.getAttribute('name') || s.textContent || '')
    .map((s) => s.trim())
    .filter(Boolean);
  const labels = [...new Set(qa('labelChip', el).map(labelName).filter((n) => n && !SYSTEM_CHIPS.has(n)))];
  const imp = q('important', el);
  return {
    id,
    unread: el.matches('.zE') || !!el.closest('.zE'),
    important: !!imp && /important/i.test(imp.getAttribute('aria-label') || '') && !/not important/i.test(imp.getAttribute('aria-label') || ''),
    senders: [...new Set(senders)],
    subject: (q('subject', el)?.textContent || '').trim(),
    labels,
    el,
  };
}

export function readVisibleRows(): ThreadRow[] {
  return visibleRows().map(parseRow);
}
