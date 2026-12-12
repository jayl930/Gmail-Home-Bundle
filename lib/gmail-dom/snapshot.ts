/*
 * Snapshot rows (Jay's pick, 2026-12-08). Gmail takes 0.5 to 1.3s to load a
 * bundle's search and doesn't cache searches, so the list sat blank on
 * every switch. We already read every inbox row, so keep a copy of Gmail's
 * own row markup and show the next bundle's rows at once, over the empty
 * list. When Gmail's real rows arrive, the copy goes in the same frame.
 *
 * The copy is a picture: no clicks (pointer-events none), and the keys that
 * act on the list are held and replayed once the real rows are there.
 */
import { HOME_KEY, NO_LABEL_KEY } from '../bundles/group';
import { homeSectionsOn } from '../home/view';
import { activeKey, allKey, inboxRows, settings } from '../state';
import { visibleRows } from './selectors';
import { dbg } from '../debug';

/** Clones by thread id. Search views win over the inbox: their chips match what the bundle shows. */
const fromSearch = new Map<string, HTMLElement>();
const fromInbox = new Map<string, HTMLElement>();
/** Home as sections: its rows carry card classes and places, so they're kept apart. */
const fromHome = new Map<string, HTMLElement>();
/** Ids in the order a view (list hash) last showed them. */
const viewIds = new Map<string, string[]>();
/** Where a bundle's list sits, and the ancestor chain its rows' styles hang on. */
let frame: { left: number; top: number; width: number; chain: HTMLElement[] } | null = null;
/*
 * Gmail's toolbar above the list (select, refresh, sort, pager) is empty
 * until the search loads too (~0.5s, Jay 2026-12-08). Keep a copy of it,
 * taken while nothing was ticked, and where it sat.
 */
let toolbar: { el: HTMLElement; mainClass: string; left: number; top: number; width: number; height: number } | null = null;

const MAX_ROWS = 50;
const STYLE_ID = 'gmail-bundles-snap-style';

const rowId = (r: Element) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') ?? r.querySelector('[data-legacy-thread-id]')?.getAttribute('data-legacy-thread-id') ?? null;

/** A copy of a Gmail row without ids, selection, cursor or hover. */
export function cloneRow(row: HTMLElement): HTMLElement {
  const c = row.cloneNode(true) as HTMLElement;
  // Selection, cursor and hover are state of the moment, not of the row.
  c.classList.remove('x7', 'btb', 'aqw', 'gb-cursor');
  c.removeAttribute('data-gb-out');
  c.removeAttribute('style');
  // A Home row keeps its section place (flex order) and heading positions.
  if (row.classList.contains('gbh-row')) for (const p of ['order', '--gbh-tl', '--gbh-cl']) {
    const v = row.style.getPropertyValue(p);
    if (v) c.style.setProperty(p, v);
  }
  for (const el of [c, ...c.querySelectorAll<HTMLElement>('*')]) {
    el.removeAttribute('id'); // Gmail looks things up by id: never duplicate one
    el.removeAttribute('tabindex');
    if (el.getAttribute('aria-checked') === 'true') el.setAttribute('aria-checked', 'false');
  }
  return c;
}

/** Let the rows of an archive or refresh rise in, rather than just appear. */
export function riseSnapshot() {
  overlay?.classList.add('rise');
}

/**
 * Where the copy goes: the outermost container's left and width (the
 * table's own margins then fall where Gmail's do), the table's top.
 */
function boxOf(table: Element, outer: Element) {
  const t = table.getBoundingClientRect();
  const o = outer.getBoundingClientRect();
  const mt = parseFloat(getComputedStyle(table).marginTop) || 0;
  return { left: o.left, top: t.top - mt, width: o.width };
}

/** Remember what a list shows now. `hash` is the list it belongs to; `search` for a bundle search. */
export function capture(hash: string, search: boolean): string[] | undefined {
  const rows = visibleRows();
  if (!rows.length) return;
  const ids: string[] = [];
  const into = rows.some((r) => r.classList.contains('gbh-row')) ? fromHome : search ? fromSearch : fromInbox;
  for (const r of rows) {
    const id = rowId(r);
    if (!id) continue;
    ids.push(id);
    into.set(id, cloneRow(r));
  }
  viewIds.set(hash, ids);
  if (search) captureFrame(rows);
  return ids;
}

function captureFrame(rows: HTMLElement[]) {
  {
    const table = rows[0]!.closest('table');
    const main = rows[0]!.closest<HTMLElement>('div[role="main"]');
    if (!table || !main) return;
    const chain: HTMLElement[] = [];
    for (let el: HTMLElement | null = table; el && el !== main; el = el.parentElement) chain.unshift(el);
    const box = boxOf(table, chain[0]!);
    if (box.top >= main.getBoundingClientRect().top) frame = { ...box, chain };
    const tm = [...main.querySelectorAll<HTMLElement>('[gh="tm"]')].find((e) => e.getBoundingClientRect().height > 0);
    const ticked = rows.some((r) => r.querySelector('[role="checkbox"][aria-checked="true"]'));
    if (tm && !ticked) {
      const r = tm.getBoundingClientRect();
      const el = tm.cloneNode(true) as HTMLElement;
      for (const x of [el, ...el.querySelectorAll<HTMLElement>('*')]) {
        x.removeAttribute('id');
        x.removeAttribute('gh');
        x.removeAttribute('tabindex');
      }
      // The box includes the toolbar's margins (16px on the right), or its right side lands 16px short.
      const cs = getComputedStyle(tm);
      const m = (v: string) => parseFloat(v) || 0;
      toolbar = {
        el,
        mainClass: main.className,
        left: r.left - m(cs.marginLeft),
        top: r.top - m(cs.marginTop),
        width: r.width + m(cs.marginLeft) + m(cs.marginRight),
        height: r.height + m(cs.marginTop) + m(cs.marginBottom),
      };
    }
  }
}

const lastCapture = new Map<string, number>();
/** Rows change often (read state, new mail): take a copy of a view at most once a second. */
export function captureSoon(hash: string, search: boolean) {
  if (Date.now() - (lastCapture.get(hash) ?? 0) < 1000) return;
  lastCapture.set(hash, Date.now());
  capture(hash, search);
}

/** Thread ids the bundle should show, newest first, from what we know now. */
/**
 * Mail that came in since the inbox was last on screen has no clone yet, but
 * Gmail keeps the inbox's rows in the page (hidden) while a search shows.
 */
function fromPage(id: string): HTMLElement | undefined {
  for (const r of document.querySelectorAll<HTMLElement>('div[role="main"]:not(#gb-snap) tr.zA')) {
    if (rowId(r) !== id || r.classList.contains('gbh-row')) continue;
    const c = cloneRow(r);
    fromInbox.set(id, c);
    return c;
  }
  return undefined;
}

/** Newest first, by the full date in each row's date cell; as given if any date won't parse. */
function byDate(rows: HTMLElement[]): HTMLElement[] {
  const at = rows.map((r) => Date.parse([...r.querySelectorAll<HTMLElement>('td.xW span[title]')][0]?.title ?? ''));
  if (at.some((t) => Number.isNaN(t))) return rows;
  return rows.map((r, i) => ({ r, t: at[i]!, i })).sort((a, b) => b.t - a.t || a.i - b.i).map((x) => x.r);
}

function idsFor(key: string, hash: string): string[] {
  const inbox = inboxRows.peek();
  const s = settings.peek();
  if (key.startsWith('label:')) {
    const label = key.slice('label:'.length);
    const parent = s.nested === 'parent';
    return inbox.filter((r) => r.id && r.labels.some((l) => l === label || (parent && l.startsWith(label + '/')))).map((r) => r.id!);
  }
  if (key === NO_LABEL_KEY) {
    return inbox.filter((r) => r.id && !r.labels.some((l) => !s.hidden.includes(l))).map((r) => r.id!);
  }
  // Home searches beyond the inbox: only what the view showed last time.
  return viewIds.get(hash) ?? [];
}

let overlay: HTMLElement | null = null;
let bar: HTMLElement | null = null;

/** The toolbar copy, its pager saying what the snapshot shows ("1–3 of 3"). */
function toolbarCopy(n: number, total: number): HTMLElement | null {
  if (!toolbar) return null;
  const root = document.createElement('div');
  root.id = 'gb-snap-tb';
  root.className = toolbar.mainClass;
  root.setAttribute('role', 'main'); // Gmail's and our toolbar styles hang off it, as for the rows
  root.setAttribute('aria-hidden', 'true');
  root.inert = true;
  Object.assign(root.style, { left: `${toolbar.left}px`, top: `${toolbar.top}px`, width: `${toolbar.width}px`, height: `${toolbar.height}px` });
  const el = toolbar.el.cloneNode(true) as HTMLElement;
  const ts = [...el.querySelectorAll('.Dj .ts')];
  if (ts.length === 3 && n > 0) {
    ts[0]!.textContent = '1';
    ts[1]!.textContent = String(n);
    ts[2]!.textContent = String(total);
  } else el.querySelector<HTMLElement>('.Dj')?.style.setProperty('visibility', 'hidden');
  root.append(el);
  return root;
}
let target: string | null = null;
let shownAt = 0;
const swapListeners = new Set<() => void>();

/** A snapshot is standing in for Gmail's list. */
export const snapshotUp = () => !!overlay;
export const snapshotKey = () => target;
/** Run after the real rows replace the snapshot (or it is dropped). */
export function onSwap(fn: () => void) {
  swapListeners.add(fn);
  return () => swapListeners.delete(fn);
}

function installStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  const rise = Array.from({ length: 12 }, (_, i) => `#gb-snap.rise tr.zA:nth-child(${i + 1}){animation-delay:${i * 22}ms}`).join('\n');
  st.textContent = `
#gb-snap { position: fixed; z-index: 4; pointer-events: none; overflow: hidden; }
body.gb-snap div[role="main"]:not(#gb-snap) tr.zA, body.gb-snap div[role="main"]:not(#gb-snap) td.TC { visibility: hidden !important; }
#gb-snap-tb { position: fixed; z-index: 4; pointer-events: none; overflow: hidden; margin: 0 !important; padding: 0 !important; box-shadow: none !important; }
body.gb-snap [gh="tm"] { visibility: hidden !important; }
#gb-snap.rise tr.zA { animation: gb-rise 260ms cubic-bezier(.2,0,0,1) both; }
${rise}
@media (prefers-reduced-motion: reduce) { #gb-snap-tb { position: fixed; z-index: 4; pointer-events: none; overflow: hidden; margin: 0 !important; padding: 0 !important; box-shadow: none !important; }
body.gb-snap [gh="tm"] { visibility: hidden !important; }
#gb-snap.rise tr.zA { animation: none; } }`;
  document.head.append(st);
}

/**
 * Show `key`'s rows over the list now. Returns false when we know too
 * little (never saw a bundle list, or no rows for it).
 */
export function showSnapshot(
  key: string,
  hash: string,
  opts: { rise?: boolean; viewAll?: boolean; ids?: string[] } = {},
): boolean {
  if (held) return true; // a frozen list stays until it is released
  dropSnapshot(false);
  if (!frame) return false;
  const main = document.querySelector<HTMLElement>('div[role="main"]');
  if (!main) return false;
  // View all: what it showed last time, or at first the bundle's inbox mail
  // (Gmail adds the archived ones when its list comes, QA 2026-12-12).
  const all = opts.ids ?? ((opts.viewAll && viewIds.get(hash)) || idsFor(key, hash));
  const ids = all.slice(0, MAX_ROWS);
  let rows = ids.map((id) => (key === HOME_KEY && homeSectionsOn() ? fromHome.get(id) : fromSearch.get(id) ?? fromInbox.get(id) ?? fromPage(id))).filter((r): r is HTMLElement => !!r);
  // Missing clones would show a list that jumps on swap; better none at all.
  if (!rows.length || rows.length < ids.length) {
    dbg('snapshot: ids', ids.length, 'clones', rows.length, 'missing', ids.filter((id) => !fromSearch.get(id) && !fromInbox.get(id)), 'inbox clones', fromInbox.size);
    return false;
  }
  // A label's ids come in inbox order, which isn't date order when the inbox
  // has sections (Multiple Inboxes, Important first). Gmail's search lists by
  // date, so do the same or the rows reshuffle when the real ones swap in.
  if (key !== HOME_KEY) rows = byDate(rows);
  installStyle();
  // Rebuild the chain of containers Gmail's row styles depend on, classes only.
  const root = document.createElement('div');
  root.id = 'gb-snap';
  // Gmail's and our skin's row styles hang off div[role="main"]. Every
  // lookup of ours that could meet this one skips #gb-snap or takes the
  // first match (Gmail's, earlier in the page).
  root.setAttribute('role', 'main');
  root.setAttribute('aria-hidden', 'true');
  root.inert = true;
  let parent: HTMLElement = root;
  let tbody: HTMLElement | null = null;
  for (const el of frame.chain) {
    const c = el.cloneNode(false) as HTMLElement;
    c.removeAttribute('id');
    c.removeAttribute('style');
    parent.append(c);
    parent = c;
    if (el.tagName === 'TABLE') {
      const cg = el.querySelector(':scope > colgroup');
      if (cg) c.append(cg.cloneNode(true));
      tbody = document.createElement('tbody');
      c.append(tbody);
      // Home as sections (lib/home/view): its cards are drawn by CSS that also matches #gb-snap.gbh-snap.
      // The table is copied from the list on screen now, so set Home's inset here
      // too, or the cards start 16px wide and jump in when the real rows swap.
      c.classList.remove('gbh-table');
      if (rows.some((r) => r.classList.contains('gbh-row'))) {
        c.classList.add('gbh-table');
        tbody.classList.add('gbh-tbody');
        root.classList.add('gbh-snap');
      }
      break;
    }
  }
  if (!tbody) return false;
  for (const r of rows) tbody.append(r.cloneNode(true));
  // Gmail puts its cursor on the first row of a new list.
  tbody.firstElementChild?.classList.add('btb');
  const m = main.getBoundingClientRect();
  Object.assign(root.style, { left: `${frame.left}px`, top: `${frame.top}px`, width: `${frame.width}px`, height: `${Math.max(0, m.bottom - frame.top)}px` });
  if (opts.rise) root.classList.add('rise');
  document.body.append(root);
  bar = toolbarCopy(ids.length, all.length);
  if (bar) document.body.append(bar);
  document.body.classList.add('gb-snap');
  overlay = root;
  target = key;
  shownAt = Date.now();
  dbg('snapshot up', key, rows.length);
  return true;
}

let held = false;
/**
 * Keep the snapshot up whatever Gmail shows under it, until released or
 * replaced: Refresh reads inbox pages under a frozen copy of the list.
 */
export function holdSnapshot(on: boolean) {
  held = on && !!overlay;
}

/** Freeze the list on screen as it is now. False if it can't be copied. */
export function freezeList(key: string, hash: string, search: boolean): boolean {
  const ids = capture(hash, search);
  if (!ids?.length || !showSnapshot(key, hash, { ids })) return false;
  holdSnapshot(true);
  return true;
}

/** Take the snapshot down; `swapped` when Gmail's real list is there. */
export function dropSnapshot(swapped = true) {
  held = false;
  if (!overlay) return;
  overlay.remove();
  overlay = null;
  bar?.remove();
  bar = null;
  document.body.classList.remove('gb-snap');
  dbg('snapshot down', target, swapped ? `swapped after ${Date.now() - shownAt}ms` : 'dropped');
  target = null;
  for (const fn of swapListeners) fn();
}

/**
 * Called on every read of the page. Gmail's list for the target is there
 * (rows, or its "no results" cell, or an open email): swap. Give up after
 * a few seconds, or if the user went somewhere else.
 */
export function checkSwap(listReady: boolean) {
  if (!overlay || held) return;
  if ((activeKey.peek() ?? allKey.peek()) !== target) return dropSnapshot(false);
  if (listReady || Date.now() - shownAt > 5000) dropSnapshot(true);
}

/** Keep the frame in step when the bundle list is on screen (the panel can be resized). */
export function noteFrame() {
  const rows = visibleRows();
  const table = rows[0]?.closest('table');
  const main = table?.closest('div[role="main"]');
  if (!frame || !table || !main) return;
  let outer: Element = table;
  while (outer.parentElement && outer.parentElement !== main) outer = outer.parentElement;
  const box = boxOf(table, outer);
  if (box.top < main.getBoundingClientRect().top) return; // scrolled
  Object.assign(frame, box);
}

