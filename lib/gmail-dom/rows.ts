import { q, qa, visibleRows } from './selectors';
import { isSystemName } from './system';

export interface ThreadRow {
  id: string | null;
  unread: boolean;
  important: boolean;
  senders: string[];
  subject: string;
  labels: string[];
  /** Background colour of each label chip, as Gmail draws it. */
  labelColors: Record<string, string>;
  el: HTMLElement;
}

/** Labels Gmail shows as chips but that are not user labels. */
export const SYSTEM_CHIPS = { has: (n: string) => isSystemName(n) };

export function labelName(chip: Element): string {
  const t = (chip.getAttribute('title') || chip.textContent || '').trim();
  return t;
}

/** First non-transparent background on the chip or its wrapper. */
function chipColor(chip: Element): string {
  let n: Element | null = chip;
  for (let i = 0; n && i < 3; i++, n = n.parentElement) {
    const c = getComputedStyle(n).backgroundColor;
    if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c;
  }
  return '';
}

export function parseRow(el: HTMLElement): ThreadRow {
  const idEl = q('threadId', el);
  const id = idEl?.getAttribute('data-thread-id') ?? idEl?.getAttribute('data-legacy-thread-id') ?? null;
  const senders = qa('sender', el)
    .map((s) => s.getAttribute('name') || s.textContent || '')
    .map((s) => s.trim())
    .filter(Boolean);
  const labelColors: Record<string, string> = {};
  for (const chip of qa('labelChip', el)) {
    const n = labelName(chip);
    if (!n || SYSTEM_CHIPS.has(n) || labelColors[n]) continue;
    labelColors[n] = chipColor(chip);
  }
  const labels = Object.keys(labelColors);
  const imp = q('important', el);
  return {
    id,
    unread: el.matches('.zE') || !!el.closest('.zE'),
    important: !!imp && /important/i.test(imp.getAttribute('aria-label') || '') && !/not important/i.test(imp.getAttribute('aria-label') || ''),
    senders: [...new Set(senders)],
    subject: (q('subject', el)?.textContent || '').trim(),
    labels,
    labelColors,
    el,
  };
}

export function readVisibleRows(): ThreadRow[] {
  return visibleRows().map(parseRow);
}
