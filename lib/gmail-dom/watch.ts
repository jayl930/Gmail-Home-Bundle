import { dbg } from '../debug';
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

/*
 * Right after the hash changes, Gmail still shows the previous list until the
 * new results arrive. Counting then gave the new bundle the old bundle's
 * numbers for a moment (Home showed 3 instead of 1). So remember what was on
 * screen when the hash changed, and don't read until it changes.
 */
let staleSig: string | null = null;
let staleUntil = 0;
let lastList = listHash();

function viewSig(): string {
  const rows = visibleRows();
  if (rows.length) return rows.map((r) => r.querySelector('[data-thread-id],[data-legacy-thread-id]')?.getAttribute('data-thread-id') ?? r.textContent?.slice(0, 40)).join('|');
  return gmailSaysNoResults() ? 'none' : '';
}

/** Called on every hash change, before Gmail has drawn the new list. */
function markNav() {
  const here = listHash();
  if (here === lastList) return;
  lastList = here;
  staleSig = viewSig();
  staleUntil = Date.now() + 3000;
}

let rescan: () => void = () => {};
let rescanTimer: ReturnType<typeof setTimeout> | undefined;

function viewIsStale(): boolean {
  if (staleSig === null) return false;
  // Read again when the wait runs out, even if nothing on the page changes.
  clearTimeout(rescanTimer);
  rescanTimer = setTimeout(() => rescan(), Math.max(0, staleUntil - Date.now()) + 50);
  if (Date.now() > staleUntil || viewSig() !== staleSig) {
    staleSig = null;
    return false;
  }
  return true;
}

function read() {
  syncEmptyPane(prefs.peek().hideEmptyPane);
  const open = emailOpen();
  const rowsVisible = visibleRows().length > 0;
  const key = keyForHash();
  markNav();
  const stale = viewIsStale();
  batch(() => {
    if (!open && readerOpen.peek()) railOverride.value = false;
    readerOpen.value = open;
    splitView.value = open && rowsVisible;
    if (activeKey.peek() !== key) dbg('activeKey', activeKey.peek(), '→', key, location.hash);
    activeKey.value = key;
    if (stale) return; // still the previous list: wait for Gmail
    if (isInboxView() && rowsVisible) {
      const rows = readVisibleRows().map(strip);
      if (JSON.stringify(rows) !== JSON.stringify(inboxRows.value)) inboxRows.value = rows;
      inboxSeenAt.value = Date.now();
      // The inbox is the source of truth again; drop per-bundle live counts.
      const lc = liveCounts.value;
      if (Object.keys(lc).some((k) => k !== 'home')) liveCounts.value = lc.home ? { home: lc.home } : {};
    } else if (key) {
      if (rowsVisible) {
        seenRowsOn = listHash();
        setLive(key, readVisibleRows());
      } else if (!open && gmailSaysNoResults()) {
        // Gmail found nothing. If this view never showed mail but the inbox
        // has mail with this label, the search form may be wrong: try the
        // other form once. If mail was here and went (archived), it is empty.
        if (seenRowsOn !== listHash() && inboxCount(key) > 0 && scheduleFallback(key)) return;
        setLive(key, []);
      }
      // Otherwise Gmail is still loading: keep the last counts.
    }
  });
}

/*
 * Gmail's own "No messages matched your search." cell (td.TC, verified
 * 2026-12-07). Zero rows alone is not enough: while a search loads, the list
 * is briefly empty too, and treating that as "nothing found" flipped a
 * working label to the wrong search form.
 */
function gmailSaysNoResults(): boolean {
  return [...document.querySelectorAll<HTMLElement>('div[role="main"] td.TC')].some((td) => td.offsetParent !== null && td.textContent!.trim().length > 0);
}

let seenRowsOn = '';

function setLive(key: string, rows: { unread: boolean }[]) {
  const c = { total: rows.length, unread: rows.filter((r) => r.unread).length };
  const prev = liveCounts.peek()[key];
  if (!prev || prev.total !== c.total || prev.unread !== c.unread) dbg('live count', key, c);
  if (!prev || prev.total !== c.total || prev.unread !== c.unread) liveCounts.value = { ...liveCounts.peek(), [key]: c };
}

/** How many inbox threads carried this label when we last saw the inbox. */
function inboxCount(key: string): number {
  if (!key.startsWith('label:')) return 0;
  const label = key.slice('label:'.length);
  return inboxRows.peek().filter((r) => r.labels.includes(label)).length;
}

const triedFallback = new Set<string>();
let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
let fallbackFor = '';

/** If a label search stays empty, switch that label to the other search form and retry once. */
function scheduleFallback(key: string): boolean {
  if (!key.startsWith('label:')) return false;
  if (triedFallback.has(key)) {
    // Both forms found nothing: the bundle really is empty. Go back to the
    // default form so a stale switch never sticks.
    const label = key.slice('label:'.length);
    const s = settings.peek();
    if (s.labelForms?.[label]) {
      const { [label]: _drop, ...rest } = s.labelForms;
      settings.value = { ...s, labelForms: rest };
    }
    return false;
  }
  const hash = location.hash;
  if (fallbackFor === hash) return true; // already waiting
  clearTimeout(fallbackTimer);
  fallbackFor = hash;
  fallbackTimer = setTimeout(() => {
    fallbackFor = '';
    if (location.hash !== hash || visibleRows().length || !gmailSaysNoResults()) return;
    const label = key.slice('label:'.length);
    triedFallback.add(key);
    dbg('label search found nothing, switching form', label);
    const s = settings.peek();
    const cur = s.labelForms?.[label] ?? 'hyphen';
    const next = cur === 'hyphen' ? 'quoted' : 'hyphen';
    settings.value = { ...s, labelForms: { ...s.labelForms, [label]: next } };
    const b = bundles.peek().find((x) => x.key === key);
    if (b) go(searchHash(b.query));
  }, 600);
  return true;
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
  rescan = schedule;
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
    markNav();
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
