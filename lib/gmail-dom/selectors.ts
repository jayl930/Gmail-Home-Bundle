/**
 * The one place that knows Gmail's markup.
 *
 * Gmail's class names are obfuscated and change a few times a year, so each
 * concept lists candidates in order of preference. The probe (lib/probe)
 * reports which candidate matched on the user's Gmail, and the parser uses
 * the first that matches.
 */
export const SEL = {
  /** The area that holds the thread list and, with split on, the reader. */
  main: ['div[role="main"]'],
  /** One conversation row in a thread list. */
  row: ['tr.zA', 'div[role="main"] tr[role="row"]'],
  /** Gmail's keyboard cursor row (what j/k and ↑↓ move). Confirmed on real Gmail 2026-12-06. */
  cursorRow: ['tr.zA.btb'],
  /** Row is unread. */
  unread: ['.zE'],
  /** Element in a row that carries the thread id. */
  threadId: ['[data-thread-id]', '[data-legacy-thread-id]'],
  /** Sender(s) in a row. */
  sender: ['.yW [email]', '.yX [email]', '[email]'],
  /** Subject in a row. */
  subject: ['.bog', '.y6'],
  /** Label chips in a row. Text or title holds the label name. */
  labelChip: ['.ar.as .at', '.at[title]', '.ar .av'],
  /** Gmail's "important" marker in a row, when on. */
  important: ['.pG[aria-label]', '.pH'],
  /** Gmail's Compose button (in the left nav we hide; still clickable). */
  compose: ['.T-I.T-I-KE', 'div[role="button"][gh="cm"]'],
  /** Gmail's search box. */
  search: ['input[name="q"]'],
  /** An open conversation (full view or right pane). */
  reader: ['div[role="main"] .nH.if', 'div[role="main"] [data-message-id]', 'div[role="main"] h2.hP'],
  /** Message body inside an open conversation. */
  messageBody: ['.a3s'],
} as const;

export type SelKey = keyof typeof SEL;

/** First element matching any candidate, searching from root. */
export function q(key: SelKey, root: ParentNode = document): Element | null {
  for (const s of SEL[key]) {
    const el = root.querySelector(s);
    if (el) return el;
  }
  return null;
}

/** All elements for the first candidate that matches anything. */
export function qa(key: SelKey, root: ParentNode = document): Element[] {
  for (const s of SEL[key]) {
    const els = root.querySelectorAll(s);
    if (els.length) return [...els];
  }
  return [];
}

/** Which candidate selector matched, for the probe report. */
export function whichMatched(key: SelKey, root: ParentNode = document): { selector: string | null; count: number } {
  for (const s of SEL[key]) {
    const n = root.querySelectorAll(s).length;
    if (n) return { selector: s, count: n };
  }
  return { selector: null, count: 0 };
}

export function isVisible(el: Element): boolean {
  const r = (el as HTMLElement).getBoundingClientRect?.();
  return !!r && r.width > 0 && r.height > 0;
}

/** Thread rows of the list Gmail is showing now (Gmail keeps hidden lists around). */
export function visibleRows(): HTMLElement[] {
  // Not our snapshot's copies of Gmail's rows (lib/gmail-dom/snapshot).
  return qa('row').filter((r) => isVisible(r) && !r.closest('#gb-snap') && !r.hasAttribute('data-gb-ghost')) as HTMLElement[];
}
