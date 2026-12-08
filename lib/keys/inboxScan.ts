/*
 * Read every inbox page, on request (Jay chose an on-demand scan,
 * 2026-12-07). The panel only sees rows Gmail has on screen, one page of 50
 * or 100. A hidden copy of Gmail can't do this: Gmail takes over the tab's
 * address from a frame, and refuses to run in a sandboxed one. So flip
 * through the pages in this tab behind a note, then go back.
 */
import { go } from '../gmail-dom/nav';
import { visibleRows } from '../gmail-dom/selectors';
import { isInboxView, listHash, listLoading } from '../gmail-dom/watch';
import { inboxTotal, scanning } from '../state';
import { rowsIn, rowsOut, setNoteText, showNote, until, wait } from './bundleArchive';
import { dbg } from '../debug';

const MAX_PAGES = 20;

const onPage = (p: number) => () => {
  const h = listHash();
  const ok = p === 1 ? isInboxView() && !/\/p\d+$/.test(h) : h === `#inbox/p${p}`;
  return ok && !listLoading() && visibleRows().length > 0;
};

/** Gmail's own refresh button above the list (div[act="20"], verified 2026-12-07). */
function clickGmailRefresh(): boolean {
  const b = [...document.querySelectorAll<HTMLElement>('div[act="20"]')].find((e) => e.offsetParent !== null);
  if (!b) return false;
  for (const type of ['mousedown', 'mouseup', 'click']) b.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
  return true;
}

const listSig = () => visibleRows().map((r) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') + (r.classList.contains('zE') ? 'u' : '')).join('|');

/**
 * Read every inbox page (and with refresh, ask Gmail for new mail first),
 * behind a note, then go back to where the user was.
 */
export async function scanInbox(opts: { refresh?: boolean } = {}): Promise<number | null> {
  if (scanning.peek()) return null;
  scanning.value = true;
  const back = location.hash || '#inbox';
  let hidden = false;
  const hide = async (text: string) => {
    if (hidden) return setNoteText(text);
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
      if (clickGmailRefresh()) {
        // Gmail asks the server and redraws the list if anything changed.
        await until(() => listSig() !== before, 2500);
        await wait(300);
      }
    }
    await wait(150); // let the panel read page 1 and Gmail's pager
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
    dbg('scan: read pages', read, opts.refresh ? '(refresh)' : '');
    if (location.hash !== back) {
      go(back);
      await until(() => location.hash === back && !listLoading() && visibleRows().length > 0, 6000);
    }
    return read;
  } finally {
    if (hidden) rowsIn();
    scanning.value = false;
  }
}

/** Ask Gmail for new mail and rebuild the bundles from the whole inbox. */
export const refreshBundles = () => scanInbox({ refresh: true });
