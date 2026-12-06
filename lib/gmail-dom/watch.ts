/**
 * Watches Gmail's main area and keeps our state in step: inbox rows, which
 * bundle is on screen, live counts, and whether an email is open.
 * One observer on Gmail's main area, debounced to one read per frame.
 */
import { batch } from '@preact/signals';
import { visibleRows } from './selectors';
import { emailOpen, syncEmptyPane } from './reader';
import { readVisibleRows } from './rows';
import { go, searchHash } from './nav';
import { activeKey, bundles, inboxRows, inboxSeenAt, liveCounts, prefs, railOverride, readerOpen, settings, splitView } from '../state';
import type { RowData } from '../bundles/group';

const THREAD_ID = /^[A-Za-z0-9]{16,}$/;

export function normHash(h: string): string {
  try {
    return decodeURIComponent(h.replace(/\+/g, ' ')).toLowerCase();
  } catch {
    return h.toLowerCase();
  }
}

/** The list part of the hash, without an open thread id at the end. */
export function listHash(h = location.hash): string {
  const parts = h.split('/');
  if (parts.length > 1 && THREAD_ID.test(parts[parts.length - 1]!)) parts.pop();
  return parts.join('/');
}

export function isInboxView(h = location.hash): boolean {
  const l = listHash(h);
  return l === '' || l === '#' || l === '#inbox' || /^#inbox\/p\d+$/.test(l);
}

/** Which bundle's search is on screen, if any. */
export function keyForHash(h = location.hash): string | null {
  const l = normHash(listHash(h));
  for (const b of bundles.value) {
    const bh = normHash(searchHash(b.query));
    if (l === bh || l.startsWith(bh + '/p')) return b.key;
  }
  return null;
}

const strip = ({ el: _el, subject: _s, ...r }: ReturnType<typeof readVisibleRows>[number]): RowData => r;

function read() {
  syncEmptyPane(prefs.peek().hideEmptyPane);
  const open = emailOpen();
  const rowsVisible = visibleRows().length > 0;
  const key = keyForHash();
  batch(() => {
    if (!open && readerOpen.peek()) railOverride.value = false;
    readerOpen.value = open;
    splitView.value = open && rowsVisible;
    activeKey.value = key;
    if (isInboxView() && rowsVisible) {
      const rows = readVisibleRows().map(strip);
      if (JSON.stringify(rows) !== JSON.stringify(inboxRows.value)) inboxRows.value = rows;
      inboxSeenAt.value = Date.now();
      // The inbox is the source of truth again; drop per-bundle live counts.
      const lc = liveCounts.value;
      if (Object.keys(lc).some((k) => k !== 'home')) liveCounts.value = lc.home ? { home: lc.home } : {};
    } else if (key && !rowsVisible && !open && expectedTotal(key) > 0) {
      // Gmail found nothing, but the inbox had mail with this label: the search form may be wrong.
      scheduleFallback(key);
    } else if (key && (rowsVisible || !open)) {
      const rows = readVisibleRows();
      const c = { total: rows.length, unread: rows.filter((r) => r.unread).length };
      const prev = liveCounts.value[key];
      if (!prev || prev.total !== c.total || prev.unread !== c.unread) liveCounts.value = { ...liveCounts.value, [key]: c };
    }
  });
}

function expectedTotal(key: string): number {
  return bundles.peek().find((b) => b.key === key)?.total ?? 0;
}

const triedFallback = new Set<string>();
let fallbackTimer: ReturnType<typeof setTimeout> | undefined;

/** If a label search stays empty, switch that label to the other search form and retry once. */
function scheduleFallback(key: string) {
  if (!key.startsWith('label:') || triedFallback.has(key)) return;
  const hash = location.hash;
  clearTimeout(fallbackTimer);
  fallbackTimer = setTimeout(() => {
    if (location.hash !== hash || visibleRows().length) return;
    const label = key.slice('label:'.length);
    triedFallback.add(key);
    const s = settings.peek();
    const cur = s.labelForms?.[label] ?? 'hyphen';
    const next = cur === 'hyphen' ? 'quoted' : 'hyphen';
    settings.value = { ...s, labelForms: { ...s.labelForms, [label]: next } };
    const b = bundles.peek().find((x) => x.key === key);
    if (b) go(searchHash(b.query));
  }, 1500);
}

export function watchGmail(onChange?: () => void): () => void {
  let raf = 0;
  const schedule = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      read();
      onChange?.();
    });
  };
  let observed: Element | null = null;
  const mo = new MutationObserver(schedule);
  const attach = () => {
    const main = document.querySelector('div[role="main"]');
    if (main && main !== observed) {
      mo.disconnect();
      // Gmail keeps several views; watch their common parent so view switches are seen.
      observed = main.parentElement?.parentElement ?? main;
      mo.observe(observed, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
    }
  };
  const onHash = () => {
    attach();
    schedule();
  };
  attach();
  schedule();
  window.addEventListener('hashchange', onHash);
  const poll = setInterval(attach, 2000);
  return () => {
    mo.disconnect();
    clearInterval(poll);
    window.removeEventListener('hashchange', onHash);
  };
}
