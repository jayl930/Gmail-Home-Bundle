import { dbg } from '../debug';
/**
 * Watches Gmail's main area and keeps our state in step: inbox rows, which
 * bundle is on screen, live counts, and whether an email is open.
 * One observer on Gmail's main area, debounced to one read per frame.
 */
import { batch } from '@preact/signals';
import { visibleRows } from './selectors';
import { emailOpen, holdReader, readerRoot, splitPane, syncEmptyPane, watchPicks } from './reader';
import { markReadOnOpen } from './markRead';
import { syncHome, syncHomeIfMoved } from '../home/view';
import { capture, captureSoon, checkSwap, noteFrame, showSnapshot, snapshotUp } from './snapshot';
import { readVisibleRows, SYSTEM_CHIPS } from './rows';
import { sawLabels } from '../labelLog';
import { bundleQuery, go, listWidened, noteWidened, searchHash, setBeforeGo } from './nav';
import { activeKey, allKey, bundles, inboxRows, inboxSeenAt, inboxTotal, inboxUnread, liveCounts, prefs, railOverride, readerOpen, settings, splitView } from '../state';
import { HOME_KEY, NO_LABEL_KEY, type IncludedThread, type RowData } from '../bundles/group';

import { listHash, threadInHash } from './hash';
import { isInboxName, navLink } from './system';

export { listHash, threadInHash, viewHash } from './hash';

export function normHash(h: string): string {
  try {
    return decodeURIComponent(h.replace(/\+/g, ' ')).toLowerCase().trimEnd();
  } catch {
    return h.toLowerCase().trimEnd();
  }
}

export function isInboxView(h = location.hash): boolean {
  return inboxTab(h) !== null;
}

/** Gmail's inbox category tabs (Primary is #inbox). */
export const CATEGORY_TABS = ['social', 'promotions', 'updates', 'forums'] as const;

/**
 * Which part of the inbox a hash shows: '' for the inbox (or its Primary
 * tab), a category name for another tab (#category/social), null for
 * anything else. With tabs, each tab lists only its own mail, while bundle
 * searches (in:inbox) cover all of them, so every tab counts (Jay, 2026-12-12).
 */
export function inboxTab(h = location.hash): string | null {
  const l = listHash(h);
  if (l === '' || l === '#' || l === '#inbox' || /^#inbox\/p\d+$/.test(l)) return '';
  const m = l.match(/^#category\/([a-z]+)(?:\/p\d+)?$/);
  return m && (CATEGORY_TABS as readonly string[]).includes(m[1]!) ? m[1]! : null;
}

/** Gmail shows its inbox category tabs (Primary, Social...). */
export function inboxHasTabs(): boolean {
  return !!document.querySelector('div[role="main"] [role="tablist"]');
}

/** Which bundle's search is on screen, if any. */
let seen: { key: string; hash: string; at: number } | null = null;
export function keyForHash(h = location.hash): string | null {
  // Gmail's Trash-and-Spam rerun is not the bundle: don't count it, and let
  // a click on the bundle run the real search again.
  if (listWidened(listHash(h))) return null;
  const l = normHash(listHash(h));
  for (const b of bundles.value) {
    const bh = normHash(searchHash(b.query));
    if (l === bh || l.startsWith(bh + '/p')) return (seen = { key: b.key, hash: l, at: Date.now() }).key;
  }
  // The plain label search (a bookmark, or before missed mail was added) is still that bundle.
  for (const b of bundles.value) {
    if (b.kind !== 'label' || !b.label) continue;
    const bh = normHash(searchHash(bundleQuery(b.label)));
    if (l === bh || l.startsWith(bh + '/p')) return b.key;
  }
  // A bundle just emptied (Shift+E, or e on its last mail) leaves the list
  // while its search is still on screen: it stays the active bundle until the
  // next list takes over, or the header blinked out for a few frames (QA 2026-12-12).
  if (seen && seen.hash === l && Date.now() - seen.at < 1500) return seen.key;
  return null;
}

/** The label bundle whose View all search (no in:inbox) this hash shows, if any. */
export function allKeyForHash(h = location.hash): string | null {
  if (listWidened(listHash(h))) return null;
  const l = normHash(listHash(h));
  for (const b of bundles.value) {
    if (b.kind !== 'label' || !b.allQuery) continue;
    const bh = normHash(searchHash(b.allQuery));
    if (l === bh || l.startsWith(bh + '/p')) return b.key;
  }
  return null;
}

const strip = ({ el: _el, ...r }: ReturnType<typeof readVisibleRows>[number]): RowData => r;

/*
 * Right after the hash changes, Gmail still shows the previous list until the
 * new results arrive. Counting then gave the new bundle the old bundle's
 * numbers for a moment (Home showed 3 instead of 1). So remember what was on
 * screen when the hash changed, and don't read until it changes.
 */
let staleSig: string | null = null;
let staleUntil = 0;
/** How long the next navigation may keep showing the old list (see slowNextList). */
let nextStaleMs = 3000;
let staleRow: Element | null = null;

/*
 * Gmail's first search after a page load is slow: Home's results came 3 to 9
 * seconds after the inbox (measured 2026-12-12). With the usual 3s wait the
 * inbox rows were then taken for Home's: laid out as Home's sections, counted
 * as Home, and dropped from the inbox as "archived" when Home's real rows came.
 */
export function slowNextList(ms: number) {
  nextStaleMs = ms;
}
let lastList = listHash();
/** Conversations shown in the current list since we got here. */
const seenInView = new Set<string>();

function viewSig(): string {
  const rows = visibleRows();
  if (rows.length) return rows.map((r) => r.querySelector('[data-thread-id],[data-legacy-thread-id]')?.getAttribute('data-thread-id') ?? r.textContent?.slice(0, 40)).join('|');
  return gmailSaysNoResults() ? 'none' : '';
}

/** Called on every hash change, before Gmail has drawn the new list. */
function markNav(to = location.hash) {
  const here = listHash(to);
  if (here === lastList) return;
  // Keep a copy of the list we are leaving, unless Gmail never drew it.
  if (staleSig === null && !emailOpen()) capture(lastList, !isInboxView(lastList));
  lastList = here;
  const key = keyForHash(to);
  // The snapshot stands in for a list. A hash that opens a conversation shows
  // the email (or a list we can't see under it): never draw rows over that.
  if (key && (threadInHash(to) || emailOpen())) dbg('no snapshot for', key, ': a conversation is open');
  else if (key && showSnapshot(key, here)) dbg('snapshot for', key);
  else if (key) dbg('no snapshot for', key);
  else {
    // View all of a pinned bundle: keep a list on screen while Gmail searches.
    const all = allKeyForHash(to);
    if (all && !threadInHash(to) && !emailOpen() && showSnapshot(all, here, { viewAll: true })) dbg('snapshot for view all', all);
  }
  pollAfterNav();
  seenInView.clear();
  staleSig = viewSig();
  // On the long wait, a list Gmail drew afresh counts as new even with the
  // same conversations (a Home that holds the whole inbox).
  staleRow = nextStaleMs > 3000 ? (visibleRows()[0] ?? null) : null;
  staleUntil = Date.now() + nextStaleMs;
  nextStaleMs = 3000;
}

let rescan: () => void = () => {};

let snapPoll: ReturnType<typeof setInterval> | undefined;
let navReady = false;
/*
 * Gmail sometimes brings back a list it drew before without any change our
 * observer sees, so a snapshot could sit there until the 3s stale timeout,
 * and Home's sections came a beat after its rows (2026-12-08). After every
 * navigation, look every 40ms until the new list is in (or 4s pass).
 */
function pollAfterNav() {
  clearInterval(snapPoll);
  navReady = false;
  const end = Date.now() + 4000;
  snapPoll = setInterval(() => {
    if ((navReady && !snapshotUp()) || Date.now() > end) return clearInterval(snapPoll);
    rescan();
  }, 40);
}
let rescanTimer: ReturnType<typeof setTimeout> | undefined;

/** Gmail is still showing the previous list after a navigation. */
export function listLoading(): boolean {
  return viewIsStale();
}

function viewIsStale(): boolean {
  if (staleSig === null) return false;
  // Read again when the wait runs out, even if nothing on the page changes.
  clearTimeout(rescanTimer);
  rescanTimer = setTimeout(() => rescan(), Math.max(0, staleUntil - Date.now()) + 50);
  const redrawn = !!staleRow && visibleRows()[0] !== undefined && visibleRows()[0] !== staleRow;
  if (Date.now() > staleUntil || redrawn || viewSig() !== staleSig) {
    staleSig = null;
    staleRow = null;
    return false;
  }
  return true;
}

function read() {
  const { open, held } = holdReader(emailOpen(), readerOpen.peek(), () => rescan());
  syncEmptyPane(prefs.peek().hideEmptyPane, held);
  trackOpenEmail();
  markReadOnOpen(prefs.peek().markReadOnOpen !== false);
  watchLabelChips();
  const u = readInboxUnread();
  if (u !== inboxUnread.peek()) inboxUnread.value = u;
  const rowsVisible = visibleRows().length > 0;
  const key = keyForHash();
  markNav();
  const stale = viewIsStale();
  batch(() => {
    if (!open && readerOpen.peek()) railOverride.value = false;
    readerOpen.value = open;
    // Gmail re-renders the list now and then (marking a row read): keep split as long as a pane is up.
    splitView.value = open && (rowsVisible || (splitView.peek() && !!splitPane()));
    if (activeKey.peek() !== key) dbg('activeKey', activeKey.peek(), '→', key, location.hash);
    activeKey.value = key;
    allKey.value = key ? null : allKeyForHash();
    if (stale) return; // still the previous list: wait for Gmail
    if (isInboxView() && rowsVisible) {
      const rows = mergePage(readVisibleRows().map(strip));
      if (JSON.stringify(rows) !== JSON.stringify(inboxRows.value)) inboxRows.value = rows;
      pruneIncluded(rows);
      inboxSeenAt.value = Date.now();
      // The inbox is the source of truth again; drop per-bundle live counts.
      const lc = liveCounts.value;
      if (Object.keys(lc).some((k) => k !== 'home')) liveCounts.value = lc.home ? { home: lc.home } : {};
    } else if (rowsVisible && !open && normHash(listHash()).startsWith('#search/in:inbox ')) {
      upsertInbox();
    }
    if (key && !isInboxView()) {
      if (rowsVisible) {
        const rows = readVisibleRows();
        // has:nouserlabels matches single emails: labelled conversations can show up in No label.
        setLive(key, key === NO_LABEL_KEY ? rows.filter((r) => !r.labels.length) : rows);
        dropGone(rows);
      } else if (!open && gmailSaysNoResults()) {
        setLive(key, []);
        dropGone([]);
      }
      if (key === NO_LABEL_KEY && !open && (rowsVisible || gmailSaysNoResults())) catchUpNoLabel();
      if (key === NO_LABEL_KEY && !open && rowsVisible) fixLabelledInNoLabel();
      if (!open && (rowsVisible || gmailSaysNoResults())) includeMissed(key);
      // Otherwise Gmail is still loading: keep the last counts.
    }
  });
  // Not over the previous list's rows: they are not Home's (first load, 2026-12-12).
  if (!(stale && key === HOME_KEY)) syncHome();
  const ready = !stale && (rowsVisible || open || gmailSaysNoResults());
  if (ready) navReady = true;
  // An open email is never under a snapshot: take one down at once, stale list or not.
  checkSwap(ready || open);
  if (ready && rowsVisible && !open) {
    if (key) noteFrame();
    captureSoon(listHash(), !isInboxView());
  }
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


function setLive(key: string, rows: { unread: boolean }[]) {
  const c = { total: rows.length, unread: rows.filter((r) => r.unread).length };
  const prev = liveCounts.peek()[key];
  if (!prev || prev.total !== c.total || prev.unread !== c.unread) dbg('live count', key, c);
  if (!prev || prev.total !== c.total || prev.unread !== c.unread) liveCounts.value = { ...liveCounts.peek(), [key]: c };
}


const includeTried = new Set<string>();

/*
 * The inbox showed conversations with this label that the bundle search did
 * not find (their newest email lacks the label). Add them to the bundle by
 * subject and search again. Once per label and set of conversations.
 */
function includeMissed(key: string) {
  if (!key.startsWith('label:')) return;
  const label = key.slice('label:'.length);
  const found = new Set(readVisibleRows().map((r) => r.id));
  // A conversation that was in this list and went was archived, not missed.
  if (found.size >= 50) return; // a full page: the rest may be on the next one
  const s = settings.peek();
  const have = s.include?.[label] ?? [];
  const candidates = inboxRows
    .peek()
    .filter((r) => r.id && r.subject && r.labels.includes(label) && !found.has(r.id) && !seenInView.has(r.id) && !have.some((t) => t.id === r.id));
  // Just brought back by Undo: Gmail's list doesn't put a conversation back
  // from Trash, but its label is fine. Run the search again rather than
  // "fix" its label with Gmail's label menu on screen (QA 2026-12-12).
  const undone = candidates.filter((r) => justUndone(r.id!));
  const missed = candidates.filter((r) => !justUndone(r.id!));
  if (undone.length) researchOnce(key, undone.map((r) => r.id!));
  // Conversations added by subject before labels were filled in: fix those too.
  if (!missed.length && !(onMissed && have.length)) return;
  const tag = label + '|' + [...have.map((t) => t.id), ...missed.map((r) => r.id)].join(',');
  if (includeTried.has(tag)) return;
  includeTried.add(tag);
  dbg('bundle search missed', label, missed.map((r) => r.subject));
  const next = [...have, ...missed.map((r) => ({ id: r.id!, subject: r.subject! }))];
  const reopen = () => {
    const b = bundles.peek().find((x) => x.key === key);
    if (b) go(searchHash(b.query));
  };
  if (onMissed) {
    // Fill the label in on those conversations, so plain label:X finds them.
    void onMissed(label, next).then((ok) => {
      const cur = settings.peek();
      if (ok) {
        const { [label]: _done, ...rest } = cur.include ?? {};
        settings.value = { ...cur, include: rest };
      } else settings.value = { ...cur, include: { ...cur.include, [label]: next } };
      reopen();
    });
    return;
  }
  settings.value = { ...s, include: { ...s.include, [label]: next } };
  reopen();
}

/*
 * Gmail's has:nouserlabels matches single emails, like label:X does. A
 * conversation whose newer email lacks its label (a reply, say) shows up in
 * "No label" with its label chip. Fill the label in on the whole
 * conversation (as for missed label searches), so it leaves No label and
 * every search for its label finds it. Once per set of conversations.
 */
function fixLabelledInNoLabel() {
  if (!onMissed) return;
  const labelled = readVisibleRows().filter((r) => r.id && r.subject && r.labels.length);
  if (!labelled.length || labelled.length >= 50) return;
  const tag = 'nolabel|' + labelled.map((r) => r.id + ':' + r.labels.join('+')).join(',');
  if (includeTried.has(tag)) return;
  includeTried.add(tag);
  const byLabel = new Map<string, IncludedThread[]>();
  for (const r of labelled) {
    for (const l of r.labels) {
      if (!byLabel.has(l)) byLabel.set(l, []);
      byLabel.get(l)!.push({ id: r.id!, subject: r.subject! });
    }
  }
  dbg('no label: labelled conversations', labelled.map((r) => r.labels));
  const fill = onMissed;
  void (async () => {
    for (const [label, threads] of byLabel) await fill(label, threads);
  })();
}

let onMissed: ((label: string, threads: IncludedThread[]) => Promise<boolean>) | null = null;
/** How to fix conversations a label search missed (the key layer fills the label in). */
export function setOnMissed(fn: typeof onMissed) {
  onMissed = fn;
}

/*
 * Remember what this list showed. A conversation that disappears from it
 * was archived (or moved) here: take it out of the inbox snapshot too, so
 * every bundle's count drops at once, not only this one's.
 */
function dropGone(rows: { id: string | null }[]) {
  const now = new Set(rows.map((r) => r.id).filter((x): x is string => !!x));
  const gone = [...seenInView].filter((id) => !now.has(id));
  for (const id of now) seenInView.add(id);
  if (!gone.length) return;
  for (const id of gone) seenInView.delete(id);
  const goneSet = new Set(gone);
  const kept = inboxRows.peek().filter((r) => !r.id || !goneSet.has(r.id));
  if (kept.length !== inboxRows.peek().length) {
    dbg('left the list (archived here)', gone.length);
    lastDropped = { rows: inboxRows.peek().filter((r) => r.id && goneSet.has(r.id)), at: Date.now() };
    inboxRows.value = kept;
  }
}

let lastDropped: { rows: RowData[]; at: number } | null = null;
/** Conversations Undo brought back, and when. */
const undoneAt = new Map<string, number>();
const UNDONE_MS = 60_000;
function justUndone(id: string): boolean {
  const t = undoneAt.get(id);
  return t !== undefined && Date.now() - t < UNDONE_MS;
}
const researched = new Set<string>();
/** Run the bundle's search again (a new spelling, so Gmail doesn't reuse its list), once per Undo. */
function researchOnce(key: string, ids: string[]) {
  const tag = key + '|' + ids.join(',');
  if (researched.has(tag)) return;
  researched.add(tag);
  const b = bundles.peek().find((x) => x.key === key);
  if (!b) return;
  const h = searchHash(b.query);
  dbg('undo: search again for', ids.length, 'conversation(s) back from Undo');
  go(location.hash === h ? h + '+' : h);
}
let lastBundle: string | null = null;

/**
 * We archived a whole bundle and left before Gmail emptied the list, so
 * the list never showed them going. Drop them here (Undo still restores).
 */
export function markArchived(key: string, ids: string[]) {
  dropIds(ids, key);
  liveCounts.value = { ...liveCounts.peek(), [key]: { total: 0, unread: 0 } };
}

/** Conversations that left the inbox: drop them, and let Undo bring them back. */
function dropIds(ids: string[], key: string | null = null) {
  const goneSet = new Set(ids);
  for (const id of ids) seenInView.delete(id);
  const rows = inboxRows.peek();
  // Gmail may already have emptied the list and dropGone recorded them: keep those too.
  const earlier = lastDropped && Date.now() - lastDropped.at < 5000 ? lastDropped.rows.filter((r) => r.id && goneSet.has(r.id)) : [];
  const now = rows.filter((r) => r.id && goneSet.has(r.id) && !earlier.some((x) => x.id === r.id));
  if (!earlier.length && !now.length) return;
  lastDropped = { rows: [...earlier, ...now], at: Date.now() };
  lastBundle = key;
  // Counts read inside a bundle win over the inbox snapshot: take these off them too.
  const lc = { ...liveCounts.peek() };
  let lcChanged = false;
  for (const r of now) {
    const keys = r.labels.length ? r.labels.map((l) => 'label:' + l) : [NO_LABEL_KEY];
    for (const k of keys) {
      const c = lc[k];
      if (!c || k === key) continue;
      lc[k] = { total: Math.max(0, c.total - 1), unread: Math.max(0, c.unread - (r.unread ? 1 : 0)) };
      lcChanged = true;
    }
  }
  if (lcChanged) liveCounts.value = lc;
  inboxRows.value = rows.filter((r) => !r.id || !goneSet.has(r.id));
  dbg('left the inbox', key ?? 'open email', ids.length);
}

/*
 * Gmail's Undo (z, or the toast's Undo link) puts archived conversations
 * back. Put them back in our inbox snapshot too, so their bundles return.
 */
export function restoreDropped() {
  if (!lastDropped || Date.now() - lastDropped.at > 30000) return;
  const have = new Set(inboxRows.peek().map((r) => r.id));
  const back = lastDropped.rows.filter((r) => !have.has(r.id));
  for (const r of lastDropped.rows) if (r.id) undoneAt.set(r.id, Date.now());
  lastDropped = null;
  if (!back.length) return;
  dbg('undo: back in the inbox', back.length);
  inboxRows.value = [...inboxRows.peek(), ...back];
  // The bundle we left shows its mail again.
  const lc = { ...liveCounts.peek() };
  for (const r of back) {
    for (const l of r.labels) delete lc['label:' + l];
    if (!r.labels.length) delete lc[NO_LABEL_KEY];
  }
  if (lastBundle) delete lc[lastBundle];
  liveCounts.value = lc;
}

/*
 * Every row in an in:inbox search is inbox mail. Add any we don't know
 * (new mail, or mail back from Undo) so its bundle shows without a trip to
 * the inbox.
 */
function upsertInbox() {
  const fresh = new Map(readVisibleRows().map(strip).filter((r) => r.id).map((r) => [r.id, r]));
  const rows = inboxRows.peek();
  let changed = false;
  // Known ones: take their labels as they are now (a label added since the inbox was read).
  const next = rows.map((r) => {
    const f = r.id ? fresh.get(r.id) : undefined;
    if (!f) return r;
    fresh.delete(r.id!);
    if (JSON.stringify(f.labels) === JSON.stringify(r.labels) && f.unread === r.unread) return r;
    changed = true;
    return f;
  });
  if (fresh.size) changed = true;
  if (changed) inboxRows.value = [...next, ...fresh.values()];
}

/*
 * Inbox pages. Gmail shows one page (50 or 100) at a time; each page the
 * user opens adds its rows, and none replaces another (page 2 used to
 * replace page 1). When page 1 holds the whole inbox, the rest is dropped.
 */
const pageIds = new Map<string, string[]>();
const pageKey = (tab: string, p: number) => `${CATEGORY_TABS.indexOf(tab as never) + 1}|${String(p).padStart(4, '0')}`;

function pageNumber(): number {
  const m = listHash().match(/\/p(\d+)$/);
  return m ? Number(m[1]) : 1;
}

/*
 * Gmail's sidebar Inbox link carries its unread count in aria-label
 * ("Inbox 22 unread", verified 2026-12-07; 0 shows as plain "Inbox").
 * In any language, the count is also the .bsU beside the link (none at 0,
 * verified 2026-12-12).
 */
function readInboxUnread(): number | null {
  const link = navLink('Inbox');
  if (link) {
    const n = link.closest('.TO')?.querySelector('.bsU')?.textContent?.replace(/[^\d]/g, '') ?? '';
    return n ? Number(n) : 0;
  }
  const a = [...document.querySelectorAll('[aria-label^="Inbox"]')].map((e) => e.getAttribute('aria-label')!).find((l) => /^Inbox( \d|$)/.test(l.trim()));
  if (!a) return null;
  const m = a.match(/^Inbox\s+([\d,]+)\s+unread/i);
  if (m) return Number(m[1]!.replace(/,/g, ''));
  return /^Inbox$/i.test(a.trim()) ? 0 : null;
}

/** Gmail's pager, "1–50 of 234" (or "of many"). */
function readPager(): { first: number; last: number; total: number | null } | null {
  // Never our copy of Gmail's toolbar. And textContent, not innerText: while
  // a snapshot is up (a switch, or the list frozen during Refresh) Gmail's
  // toolbar is visibility:hidden, and innerText skips hidden text. The pager
  // read as empty, so Refresh kept an old total and either missed new pages
  // or waited 8s on a page that doesn't exist (checked live 2026-12-12).
  const el = [...document.querySelectorAll<HTMLElement>('div[role="main"] .Dj, [gh="tm"] .Dj')].find(
    (e) => e.offsetParent !== null && !e.closest('#gb-snap, #gb-snap-tb'),
  );
  const nums = el?.textContent?.match(/\d[\d,.]*/g)?.map((x) => Number(x.replace(/[,.]/g, '')));
  if (!nums || nums.length < 2) return null;
  return { first: nums[0]!, last: nums[1]!, total: nums[2] ?? null };
}

function mergePage(rows: RowData[]): RowData[] {
  const p = pageNumber();
  const tab = inboxTab() ?? '';
  const pager = tab === '' ? readPager() : null;
  if (pager) {
    const pageSize = p === 1 ? Math.max(rows.length, pager.last - pager.first + 1) : inboxTotal.peek()?.pageSize ?? 50;
    const t = { total: pager.total, pageSize: p === 1 && pager.total !== null && pager.total <= rows.length ? Math.max(pageSize, 50) : pageSize };
    if (JSON.stringify(t) !== JSON.stringify(inboxTotal.peek())) inboxTotal.value = t;
  }
  const ids = rows.map((r) => r.id).filter((x): x is string => !!x);
  const here = new Set(ids);
  const k = pageKey(tab, p);
  const whole = p === 1 && (pager ? pager.total !== null && pager.total <= rows.length : rows.length < 50);
  // One page holds this whole tab: its other pages go (other tabs stay).
  if (whole) for (const n of [...pageIds.keys()]) if (n.startsWith(k.split('|')[0] + '|')) pageIds.delete(n);
  // Pages are read at different times: a conversation belongs to the page it was last seen on.
  for (const [n, list] of pageIds) if (n !== k) pageIds.set(n, list.filter((id) => !here.has(id)));
  pageIds.set(k, ids);
  if (whole && pageIds.size === 1) return rows;
  const known = new Map(inboxRows.peek().map((r) => [r.id, r]));
  for (const r of rows) known.set(r.id, r);
  const out: RowData[] = [];
  const used = new Set<string>();
  for (const n of [...pageIds.keys()].sort()) {
    for (const id of pageIds.get(n)!) {
      const r = known.get(id);
      if (r && !used.has(id)) {
        out.push(r);
        used.add(id);
      }
    }
  }
  // Found by bundle searches, on no page read yet.
  for (const r of inboxRows.peek()) if (r.id && !used.has(r.id)) out.push(r);
  return out;
}

/*
 * "No label" is complete on screen: an inbox row we counted there that is
 * missing has left the inbox (deleted on the phone, say). Drop it now
 * instead of waiting for the next inbox visit.
 */
function catchUpNoLabel() {
  const rows = readVisibleRows();
  if (rows.length >= 50) return;
  const here = new Set(rows.map((r) => r.id));
  const hidden = settings.peek().hidden;
  const keep = inboxRows.peek().filter((r) => !r.id || here.has(r.id) || r.labels.some((l) => !hidden.includes(l)));
  if (keep.length !== inboxRows.peek().length) {
    dbg('no label: caught up', inboxRows.peek().length - keep.length);
    inboxRows.value = keep;
  }
}

/*
 * Label changes, for the corrections log. Only where Gmail shows every
 * label chip: the inbox and searches (bundles are searches). A label's own
 * page (#label/X) leaves out X's chip, so it is skipped.
 */
function watchLabelChips() {
  const l = listHash();
  const h = document.querySelector<HTMLElement>('h2.hP[data-thread-perm-id]');
  const openId = h ? '#' + h.getAttribute('data-thread-perm-id') : null;
  if (isInboxView() || l.startsWith('#search/')) {
    for (const r of readVisibleRows()) {
      if (!r.id) continue;
      const fromEl = r.el.querySelector('[email]');
      sawLabels({
        id: r.id,
        labels: r.labels,
        subject: r.subject,
        from: fromEl ? `${fromEl.getAttribute('name') ?? ''} <${fromEl.getAttribute('email')}>`.trim() : r.senders.join(', '),
        legacyId: r.el.querySelector('[data-legacy-thread-id]')?.getAttribute('data-legacy-thread-id') ?? null,
      }, 'row', r.id === openId);
    }
  }
  if (h && openId) {
    const chips = [...(h.parentElement?.querySelectorAll('.hN[data-name]') ?? [])].map((c) => c.getAttribute('data-name')!).filter((n) => n && !SYSTEM_CHIPS.has(n));
    const root = readerRoot();
    const fromEl = root?.querySelector('.gD[email]');
    sawLabels({
      id: openId,
      labels: chips,
      subject: h.textContent?.trim() ?? '',
      from: fromEl ? `${fromEl.getAttribute('name') ?? ''} <${fromEl.getAttribute('email')}>`.trim() : '',
      legacyId: h.getAttribute('data-legacy-thread-id'),
    }, 'open');
  }
}

/*
 * Archive or delete from an open email. Gmail shows its Undo toast and
 * moves on (back to the list, or the next email). The list never showed
 * the row leaving, so drop the conversation here. A label or star change
 * also has Undo, but the same email stays open, so it is left alone.
 */
let shownOpen: string | null = null;
let toastShown = '';
let pendingDrop: { id: string; at: number } | null = null;

function openThreadId(): string | null {
  const id = document.querySelector('h2.hP[data-thread-perm-id]')?.getAttribute('data-thread-perm-id');
  return id ? '#' + id : null;
}

/** The text of Gmail's toast while it offers Undo; '' when there is none. */
export function undoToast(): string {
  const l = document.getElementById('link_undo');
  if (!l || l.offsetParent === null) return '';
  return (l.closest('[role="alert"]') ?? l.parentElement)?.textContent ?? 'undo';
}

/** The open email's "Inbox" label chip (div.hN[data-name=Inbox], verified 2026-12-07). */
function openHasInboxChip(): boolean | null {
  const h = document.querySelector('h2.hP[data-thread-perm-id]');
  if (!h) return null;
  return [...(h.parentElement?.querySelectorAll('.hN[data-name]') ?? [])].some((c) => isInboxName(c.getAttribute('data-name')!));
}
let chipOf: { id: string; inbox: boolean } | null = null;

function trackOpenEmail() {
  const now = openThreadId();
  // Archived while it stays on screen (a search result): its Inbox chip goes.
  const chip = openHasInboxChip();
  if (now && chip !== null) {
    if (chipOf?.id === now && chipOf.inbox && !chip) {
      dropIds([now]);
      pendingDrop = null;
    } else if (chipOf?.id === now && !chipOf.inbox && chip && lastDropped?.rows.some((r) => r.id === now)) {
      restoreDropped(); // back in the inbox (Undo, or a redraw of the header)
    }
    chipOf = { id: now, inbox: chip };
  } else chipOf = null;
  const toast = undoToast();
  // A new toast (or new text in one still showing) is a new action.
  if (toast && toast !== toastShown && shownOpen) pendingDrop = { id: shownOpen, at: Date.now() };
  toastShown = toast;
  if (pendingDrop && Date.now() - pendingDrop.at > 2500) pendingDrop = null;
  if (pendingDrop && now !== pendingDrop.id) {
    dropIds([pendingDrop.id]);
    pendingDrop = null;
  }
  shownOpen = now;
}

/** Forget included conversations that have left the inbox. */
function pruneIncluded(rows: RowData[]) {
  const s = settings.peek();
  if (!s.include) return;
  const inInbox = new Set(rows.map((r) => r.id));
  let changed = false;
  const next: NonNullable<typeof s.include> = {};
  for (const [label, list] of Object.entries(s.include)) {
    const keep = list.filter((t) => inInbox.has(t.id));
    if (keep.length !== list.length) changed = true;
    if (keep.length) next[label] = keep;
  }
  if (changed) settings.value = { ...s, include: next };
}

let onMutation: (() => void) | null = null;
/**
 * Runs in the observer itself, before the browser paints. Gmail swaps the
 * list's container when it navigates, and the bundle header lived in the
 * old one for a frame (a one-frame blink, 2026-12-08); a rAF was too late.
 */
export function setOnMutation(fn: (() => void) | null) {
  onMutation = fn;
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
  setBeforeGo((to) => markNav(to));
  let observed: Element | null = null;
  const mo = new MutationObserver(() => {
    syncHomeIfMoved();
    onMutation?.();
    schedule();
  });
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
  const stopPicks = watchPicks();
  window.addEventListener('hashchange', onHash);
  // Gmail's "View messages" under a search (Trash and Spam): same hash, other results.
  const onWiden = (e: Event) => {
    if (e instanceof KeyboardEvent && e.key !== 'Enter' && e.key !== ' ') return;
    const t = e.target as Element | null;
    if (!t?.closest?.('div[role="main"] td.TC .ahf')) return;
    noteWidened(listHash());
    dbg('list widened to Trash and Spam', location.hash);
    schedule();
  };
  document.addEventListener('click', onWiden, true);
  document.addEventListener('keydown', onWiden, true);
  const poll = setInterval(attach, 2000);
  return () => {
    cancelAnimationFrame(raf);
    raf = 0;
    rescan = () => {};
    mo.disconnect();
    stopPicks();
    clearInterval(poll);
    window.removeEventListener('hashchange', onHash);
    document.removeEventListener('click', onWiden, true);
    document.removeEventListener('keydown', onWiden, true);
  };
}
