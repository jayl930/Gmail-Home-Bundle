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
import { listLoading } from '../gmail-dom/watch';
import { sendPageKey } from '../probe/observe';
import { activeKey, bundles, prefs } from '../state';
import { dbg } from '../debug';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(ok: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (ok()) return true;
    await wait(80);
  }
  return ok();
}

const checked = (r: HTMLElement) => !!r.querySelector('[role="checkbox"][aria-checked="true"]');

let busy = false;

export interface ArchiveResult {
  archived: number;
  /** The bundle had a full page: more may be left on the next one. */
  more: boolean;
  next: Bundle | null;
}

export async function archiveBundle(b: Bundle): Promise<ArchiveResult | null> {
  if (busy || b.kind === 'home') return null;
  busy = true;
  try {
    // The order as the user sees it now, to find "the next one" afterwards.
    const order = bundles.peek().map((x) => x.key);

    if (activeKey.peek() !== b.key) go(searchHash(b.query));
    const ready = await until(() => activeKey.peek() === b.key && !listLoading() && visibleRows().length > 0, 6000);
    if (!ready) return null;
    if (emailOpen()) {
      sendPageKey('u', 'KeyU', 85, false, 'body');
      await until(() => !emailOpen(), 1500);
    }
    const rows = visibleRows();
    const n = rows.length;
    // Gmail's keys go to the focused list; start from a clean selection.
    (rows.find((r) => r.classList.contains('btb')) ?? rows[0])?.focus({ preventScroll: true });
    if (rows.some(checked)) {
      sendPageKey('*', 'Digit8', 56, true);
      sendPageKey('n', 'KeyN', 78);
      await until(() => !visibleRows().some(checked), 1000);
    }
    sendPageKey('*', 'Digit8', 56, true);
    sendPageKey('a', 'KeyA', 65);
    if (!(await until(() => visibleRows().length > 0 && visibleRows().every(checked), 1500))) {
      dbg('archive bundle: select all did not take');
      return null;
    }
    sendPageKey('e', 'KeyE', 69);
    await until(() => visibleRows().length < n, 4000);
    dbg('archive bundle', b.key, n);

    const left = visibleRows().length;
    let next: Bundle | null = null;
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
      go(next ? searchHash(next.query) : '#inbox');
    }
    return { archived: n - left, more: n >= 50, next };
  } finally {
    busy = false;
  }
}
