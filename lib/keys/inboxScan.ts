/*
 * Read every inbox page, on request (Jay chose an on-demand scan,
 * 2026-12-07). The panel only sees rows Gmail has on screen, one page of 50
 * or 100. A hidden copy of Gmail can't do this: Gmail takes over the tab's
 * address from a frame, and refuses to run in a sandboxed one. So flip
 * through the pages in this tab behind a note, then go back.
 */
import { cleanHash, go } from '../gmail-dom/nav';
import { visibleRows } from '../gmail-dom/selectors';
import { CATEGORY_TABS, inboxHasTabs, inboxTab, isInboxView, listHash, listLoading } from '../gmail-dom/watch';
import { activeKey, allKey, heldView, inboxTotal, scanning, shownKey } from '../state';
import { endHandOff, handOffToSnapshot, rowsIn, rowsOut, setNoteText, showNote, until, wait } from './bundleArchive';
import { dropSnapshot, freezeList, holdSnapshot, snapshotUp } from '../gmail-dom/snapshot';
import { dbg } from '../debug';

const MAX_PAGES = 20;

const onPage = (p: number) => () => {
  const h = listHash();
  const ok = p === 1 ? inboxTab(h) === '' && !/\/p\d+$/.test(h) : h === `#inbox/p${p}`;
  return ok && !listLoading() && visibleRows().length > 0;
};

/** A category tab's page `p` is on screen (or Gmail says it is empty). */
const onTab = (tab: string, p: number) => () => {
  const h = listHash();
  const ok = inboxTab(h) === tab && (p === 1 ? !/\/p\d+$/.test(h) : h.endsWith(`/p${p}`));
  return ok && !listLoading() && (visibleRows().length > 0 || !!document.querySelector('div[role="main"] td.TC'));
};

/** Gmail's own refresh button above the list (div[act="20"], verified 2026-12-07). */
function clickGmailRefresh(): boolean {
  const b = [...document.querySelectorAll<HTMLElement>('div[act="20"]')].find((e) => e.offsetParent !== null);
  if (!b) return false;
  for (const type of ['mousedown', 'mouseup', 'click']) b.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
  return true;
}

/**
 * Watches for Gmail's next server answer: a /sync/ request that starts
 * after now and completes. The page's resource timeline is shared with
 * content scripts, so no hooks into Gmail are needed.
 */
function syncAnswered() {
  const t0 = performance.now();
  let done = false;
  let po: PerformanceObserver | null = null;
  try {
    po = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (e.startTime >= t0 - 5 && /\/sync\//.test(e.name)) done = true;
    });
    po.observe({ type: 'resource' });
  } catch {
    done = false;
  }
  return { done: () => done, stop: () => po?.disconnect() };
}

const listSig = () => visibleRows().map((r) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') + (r.classList.contains('zE') ? 'u' : '')).join('|');

/**
 * Read every inbox page (and with refresh, ask Gmail for new mail first),
 * behind a note, then go back to where the user was.
 */
export async function scanInbox(opts: { refresh?: boolean } = {}): Promise<number | null> {
  if (scanning.peek()) return null;
  scanning.value = true;
  // A list Gmail widened to Trash and Spam comes back as the normal search.
  const back = cleanHash(location.hash || '#inbox');
  let hidden = false;
  let handedOff = false;
  let frozen = false;
  // The list stays as it is while the pages are read under a copy of it,
  // with the header and the panel highlight held on the same view (Jay's
  // pick A, 2026-12-12). Only if it can't be copied do the rows go out
  // behind a note, as before.
  const hide = async (text: string) => {
    if (frozen) return;
    if (hidden) return setNoteText(text);
    const view = { key: activeKey.peek(), all: allKey.peek() };
    if (freezeList(shownKey.peek() ?? '__list', listHash(), !isInboxView())) {
      frozen = true;
      heldView.value = view;
      document.body.classList.add('gb-refreshing');
      return;
    }
    hidden = true;
    await rowsOut(visibleRows());
    showNote(text, '');
  };
  try {
    if (opts.refresh) await hide('Refreshing bundles…');
    if (!onPage(1)()) {
      go('#inbox');
      if (!(await until(onPage(1), 6000))) return null;
    }
    if (opts.refresh) {
      const before = listSig();
      const answered = syncAnswered();
      if (clickGmailRefresh()) {
        // Gmail asks the server (/sync/…, ~0.4s) and redraws the list if
        // anything changed. Stop waiting once it has answered, rather than
        // waiting out a fixed time for a change that may never come.
        await until(() => listSig() !== before || answered.done(), 2500);
        answered.stop();
        if (listSig() === before) await until(() => listSig() !== before, 120);
      }
    }
    await wait(60); // let the panel read page 1 and Gmail's pager
    const t = inboxTotal.peek();
    const size = t?.pageSize ?? 50;
    const pages = t?.total != null ? Math.min(MAX_PAGES, Math.ceil(t.total / size)) : MAX_PAGES;
    let read = 1;
    if (pages > 1) {
      await hide(`Reading inbox page 2${t?.total != null ? ` of ${pages}` : ''}…`);
      for (let p = 2; p <= pages; p++) {
        setNoteText(`Reading inbox page ${p}${t?.total != null ? ` of ${pages}` : ''}…`);
        go(`#inbox/p${p}`);
        if (!(await until(onPage(p), 8000))) break;
        await wait(150);
        read = p;
        // "of many": stop at the first page that isn't full.
        if (visibleRows().length < size) break;
      }
    }
    // Inbox tabs: Primary was the inbox above; each other tab lists only its own mail.
    if (inboxHasTabs()) {
      for (const tab of CATEGORY_TABS) {
        await hide(`Reading ${tab}…`);
        setNoteText(`Reading ${tab}…`);
        for (let p = 1; p <= MAX_PAGES; p++) {
          go(p === 1 ? `#category/${tab}` : `#category/${tab}/p${p}`);
          if (!(await until(onTab(tab, p), 4000))) break;
          await wait(150);
          read++;
          if (visibleRows().length < size) break;
        }
      }
    }
    dbg('scan: read pages', read, opts.refresh ? '(refresh)' : '');
    if (location.hash !== back) {
      go(back);
      // The list we left shows again at once from its snapshot.
      if (hidden && !frozen && snapshotUp()) {
        handOffToSnapshot();
        handedOff = true;
      }
      await until(() => location.hash === back && !listLoading() && visibleRows().length > 0, 6000);
    }
    return read;
  } finally {
    if (handedOff) endHandOff();
    else if (hidden) rowsIn();
    if (frozen) {
      // Back on the view we froze: its own list (or its usual snapshot) takes over.
      holdSnapshot(false);
      if (location.hash === back && !listLoading() && visibleRows().length > 0) dropSnapshot(true);
      heldView.value = null;
      document.body.classList.remove('gb-refreshing');
    }
    scanning.value = false;
  }
}

/** Ask Gmail for new mail and rebuild the bundles from the whole inbox. */
export const refreshBundles = () => scanInbox({ refresh: true });

/**
 * The panel has no refresh button of its own (Jay, 2026-12-09: the header
 * was cluttered, and Gmail's refresh sits right beside it). A real click on
 * Gmail's toolbar refresh also rebuilds the bundles: let Gmail answer
 * first, then run the same refresh as r. Our own synthetic clicks on that
 * button are not trusted, so they don't come back here.
 */
export function hookGmailRefresh(): () => void {
  const onClick = (e: MouseEvent) => {
    if (!e.isTrusted || scanning.peek()) return;
    if (!(e.target as Element | null)?.closest?.('div[act="20"]')) return;
    dbg('gmail refresh clicked');
    const answered = syncAnswered();
    void until(answered.done, 2500).then(() => {
      answered.stop();
      void refreshBundles();
    });
  };
  document.addEventListener('click', onClick, true);
  return () => document.removeEventListener('click', onClick, true);
}
