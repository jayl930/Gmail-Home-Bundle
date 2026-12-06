/** Small observers the probe uses to see what Gmail did after something happened. */
import { SEL, isVisible, visibleRows } from '../gmail-dom/selectors';

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function describe(el: Element | null | undefined): string {
  if (!el) return 'none';
  if (el === document.body) return 'body';
  const h = el as HTMLElement;
  const parts = [el.tagName.toLowerCase()];
  const role = el.getAttribute('role');
  if (role) parts.push(`[role=${role}]`);
  if (h.isContentEditable) parts.push('[editable]');
  if (h.id) parts.push('#' + h.id.slice(0, 20));
  const cls = (typeof h.className === 'string' ? h.className : '').trim().split(/\s+/).slice(0, 4).join('.');
  if (cls) parts.push('.' + cls);
  const inMain = !!el.closest('div[role="main"]');
  const inReader = !!el.closest(SEL.reader.join(','));
  return parts.join('') + (inReader ? ' (in reader)' : inMain ? ' (in main)' : '');
}

/** Class list of every visible row, to spot which class marks Gmail's cursor. */
export function rowClassSnapshot(): string[] {
  return visibleRows().map((r) => r.className);
}

/** Tokens that moved between rows: added to row i, removed from row j. */
export function diffRowClasses(before: string[], after: string[]): { row: number; added: string[]; removed: string[] }[] {
  const out: { row: number; added: string[]; removed: string[] }[] = [];
  const n = Math.max(before.length, after.length);
  for (let i = 0; i < n; i++) {
    const b = new Set((before[i] || '').split(/\s+/).filter(Boolean));
    const a = new Set((after[i] || '').split(/\s+/).filter(Boolean));
    const added = [...a].filter((t) => !b.has(t));
    const removed = [...b].filter((t) => !a.has(t));
    if (added.length || removed.length) out.push({ row: i, added, removed });
  }
  return out;
}

/** Scrollable areas inside Gmail's main area, with their scroll positions. */
export function scrollers(): HTMLElement[] {
  const main = document.querySelector('div[role="main"]');
  const found: HTMLElement[] = [];
  const all = [document.scrollingElement as HTMLElement, ...(main ? [main, ...main.querySelectorAll('div')] : [])];
  for (const el of all) {
    if (!el || !isVisible(el)) continue;
    if (el.scrollHeight - el.clientHeight < 20) continue;
    const oy = getComputedStyle(el).overflowY;
    if (el !== document.scrollingElement && !/(auto|scroll)/.test(oy)) continue;
    found.push(el as HTMLElement);
    if (found.length >= 8) break;
  }
  return found;
}

export function scrollSnapshot(els: HTMLElement[]): number[] {
  return els.map((e) => Math.round(e.scrollTop));
}

/** Stable signature of the list on screen, to tell when Gmail finished rendering. */
export function listSignature(): string {
  const rows = visibleRows();
  return location.hash + '|' + rows.length + '|' + rows.slice(0, 5).map((r) => r.textContent?.slice(0, 40)).join('¦');
}

/** Waits until the hash is `hash` and the visible list stops changing. */
export async function waitForList(hash: string, prevSig: string, timeout = 10000): Promise<{ ms: number; settled: boolean }> {
  const t0 = performance.now();
  let lastSig = '';
  let stableSince = 0;
  while (performance.now() - t0 < timeout) {
    await sleep(60);
    if (location.hash !== hash) continue;
    const sig = listSignature();
    if (sig !== lastSig) {
      lastSig = sig;
      stableSince = performance.now();
      continue;
    }
    const changed = sig !== prevSig;
    const stableFor = performance.now() - stableSince;
    if ((changed && stableFor > 400) || stableFor > 1500) {
      return { ms: Math.round(stableSince - t0), settled: true };
    }
  }
  return { ms: Math.round(performance.now() - t0), settled: false };
}

/** Ask the page-world script to send Gmail a key that carries keyCode. */
export function sendPageKey(key: string, code: string, keyCode: number, shift = false, target: 'active' | 'body' = 'active') {
  window.dispatchEvent(
    new CustomEvent('gmail-bundles:key', { detail: JSON.stringify({ key, code, keyCode, shift, target }) }),
  );
}

/** Send a key from the isolated world (no keyCode). */
export function sendIsolatedKey(key: string, code: string, target: EventTarget = document.activeElement ?? document.body) {
  for (const type of ['keydown', 'keypress', 'keyup']) {
    if (type === 'keypress' && key.length !== 1) continue;
    target.dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true, cancelable: true, composed: true }));
  }
}
