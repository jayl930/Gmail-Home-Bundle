/**
 * Sectioned Home (Jay's pick D, 2026-12-08): each Home section is a soft
 * tinted card holding Gmail's own rows, stacked like Multiple Inboxes.
 *
 * Gmail still runs the one combined Home search. We never move or copy its
 * rows: each row gets a CSS `order` inside Gmail's tbody (made a flex
 * column), so a row's section decides where it shows. Clicks, stars,
 * checkboxes, opening and the split pane stay Gmail's own. Cards, section
 * headings and row highlights are pseudo-elements of the rows: no element of ours goes inside
 * Gmail's containers (an extra child beside Gmail's table broke Gmail's
 * back-to-list with a script error, verified 2026-12-08).
 *
 * Gmail's keyboard cursor follows its own (date) order, so in Home our key
 * layer turns ↑ ↓ j k into the right number of Gmail j/k presses (homeStep).
 */
import { HOME_KEY } from '../bundles/group';
import { parseRow, SYSTEM_CHIPS } from '../gmail-dom/rows';
import { isInboxName } from '../gmail-dom/system';
import { emailOpen, splitPane } from '../gmail-dom/reader';
import { visibleRows } from '../gmail-dom/selectors';
import { searchHash, go } from '../gmail-dom/nav';
import { sendPageKey } from '../probe/observe';
import { activeKey, settings } from '../state';
import { dbg } from '../debug';
import { rememberHomeShape } from '../gmail-dom/skeleton';
import { OTHER_ID, planSections, sectionOf, type RowFacts, type SectionPlan } from './query';

const STYLE_ID = 'gmail-bundles-home-style';
export const HOME_ON = 'gb-home-sections';
/** Card geometry (canvas D): heading 44px, 8px under the last row, 16px between cards, inset 16px. */
const HEAD = 44;
const PAD_B = 8;
const GAP = 16;
const INSET = 16;

interface Group {
  id: string;
  name: string;
  rows: HTMLElement[];
}

let planKey = '';
let plan: SectionPlan[] = [];
let tbody: HTMLElement | null = null;
let headSig = '';
/**
 * Section each row was put in, by thread id, while this list is shown. Gmail
 * keeps a row on screen after you unstar or relabel it (until it searches
 * again), so the row stays in the card it was in instead of jumping to Other.
 */
const placed = new Map<string, string>();
/** Rows in the order they show. */
let shown: HTMLElement[] = [];

export function homeSectionsOn(): boolean {
  return settings.peek().homeLayout !== 'list';
}

/** Home is on screen as sections now. */
export function homeActive(): boolean {
  return !!tbody && tbody.isConnected && activeKey.peek() === HOME_KEY;
}

let styled = false;
function installStyle() {
  if (styled) return;
  styled = true;
  // A style left by an earlier version of the extension (reloaded in place) goes.
  document.getElementById(STYLE_ID)?.remove();
  const st = document.createElement('style');
  st.id = STYLE_ID;
  // Gmail's list, or our snapshot of Home standing in for it while Gmail loads (lib/gmail-dom/snapshot).
  const M = `:is(body.${HOME_ON} div[role="main"]:not(#gb-snap), #gb-snap.gbh-snap)`;
  st.textContent = `
${M} table.gbh-table { position: relative; z-index: 0; margin: 0 ${INSET + 8}px !important; width: calc(100% - ${2 * (INSET + 8)}px) !important; background: transparent !important; }
${M} tbody.gbh-tbody { display: flex !important; flex-direction: column; padding-bottom: ${PAD_B + GAP}px; }
${M} tr.zA.gbh-row { position: relative; }
${M} tr.zA.gbh-first { margin-top: ${HEAD}px; }
${M} tr.zA.gbh-first.gbh-next { margin-top: ${PAD_B + GAP + HEAD}px; }
/* The card: each row paints its slice, behind every row (the table is the stacking context). */
${M} tr.zA.gbh-row::before {
  content: ""; position: absolute; z-index: -1; left: -8px; right: -8px; top: 0; bottom: 0; background: #f6f8fc; pointer-events: none;
}
${M} tr.zA.gbh-first::before { top: -${HEAD}px; border-top-left-radius: 16px; border-top-right-radius: 16px; }
${M} tr.zA.gbh-last::before { bottom: -${PAD_B}px; border-bottom-left-radius: 16px; border-bottom-right-radius: 16px; }
/* The heading: name and count on the row's first cell (Gmail's empty bar cell), in the space above the row. */
${M} tr.zA.gbh-first > td:first-child { position: static !important; }
${M} tr.zA.gbh-first > td:first-child::before, ${M} tr.zA.gbh-first > td:first-child::after {
  position: absolute; top: -${HEAD}px; height: ${HEAD}px; line-height: ${HEAD}px; pointer-events: none; white-space: nowrap;
  font-family: 'Google Sans', Roboto, Arial, sans-serif; -webkit-font-smoothing: antialiased; visibility: visible !important; display: block !important;
  width: auto !important; background: none !important; border: 0 !important; box-shadow: none !important; margin: 0 !important; padding: 0 !important; opacity: 1 !important;
}
${M} tr.zA.gbh-first > td:first-child::before { content: attr(data-gbh-name); left: var(--gbh-tl, 16px); font-size: 16px; font-weight: 500; letter-spacing: .1px; color: #1f1f1f; }
${M} tr.zA.gbh-first > td:first-child::after { content: attr(data-gbh-count); left: var(--gbh-cl, 120px); font-size: 14px; font-weight: 400; color: #444746; }
/* Gmail's rows are their own stacking context, so the card would cover a row background: highlights are a layer above the card. */
${M} tr.zA.gbh-row { background: transparent !important; }
${M} tr.zA.gbh-row::after { content: ""; position: absolute; z-index: -1; inset: 0; border-radius: 12px; pointer-events: none; background: transparent; transition: background-color 100ms; }
${M} tr.zA.gbh-row:hover::after { background: #e9eef6; }
${M} tr.zA.gbh-row.btb::after { background: #e3e9f2; }
body.gb-panel-focus ${M} tr.zA.gbh-row.btb:not(:hover):not(.x7)::after { background: transparent; }
${M} tr.zA.gbh-row.x7::after { background: #d3e3fd; }
${M} tr.zA.gbh-row.x7.btb::after { background: #c3d7fb; }
body.${HOME_ON} div[role="main"] .G-atb .ar5, body.${HOME_ON} div[role="main"] .G-atb .z57oXc { visibility: hidden !important; }
`;
  document.head.append(st);
  // Heading positions follow the list's width.
  let t: ReturnType<typeof setTimeout> | undefined;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(syncHome, 60);
  });
}

/** What a row shows about itself, for the section searches. */
export function rowFacts(el: HTMLElement): RowFacts {
  const r = parseRow(el);
  const star = el.querySelector('td.apU [aria-label]')?.getAttribute('aria-label') ?? '';
  const chips = [...el.querySelectorAll('.ar.as .at')].map((c) => (c.getAttribute('title') || c.textContent || '').trim());
  return {
    starred: !!el.querySelector('td.apU .T-KT-Jp') || /^starred/i.test(star),
    star: star.match(/"([a-z]+-[a-z]+)"/i)?.[1]?.toLowerCase() ?? null,
    important: r.important,
    unread: r.unread,
    inbox: chips.some(isInboxName),
    attachment: !!el.querySelector('.brd'),
    labels: r.labels.filter((l) => !SYSTEM_CHIPS.has(l)),
  };
}

function planFor(): SectionPlan[] {
  const home = settings.peek().home;
  const k = JSON.stringify(home);
  if (k !== planKey) {
    planKey = k;
    plan = planSections(home);
    placed.clear();
  }
  return plan;
}

function setClass(el: Element, cls: string, on: boolean) {
  if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
}

const ROW_CLASSES = ['gbh-row', 'gbh-first', 'gbh-next', 'gbh-last'];

function clearRow(r: HTMLElement) {
  r.classList.remove(...ROW_CLASSES);
  for (const p of ['order', '--gbh-tl', '--gbh-cl']) r.style.removeProperty(p);
  r.removeAttribute('data-gbh-vars');
  r.firstElementChild?.removeAttribute('data-gbh-name');
  r.firstElementChild?.removeAttribute('data-gbh-count');
}

function threadKey(r: HTMLElement): string | null {
  const el = r.querySelector('[data-thread-id],[data-legacy-thread-id]');
  return el?.getAttribute('data-thread-id') ?? el?.getAttribute('data-legacy-thread-id') ?? null;
}

function teardown() {
  if (!tbody) return;
  dbg('home sections off');
  for (const r of document.querySelectorAll<HTMLElement>('tr.gbh-row')) clearRow(r);
  for (const t of document.querySelectorAll('.gbh-tbody')) t.classList.remove('gbh-tbody');
  for (const t of document.querySelectorAll('.gbh-table')) t.classList.remove('gbh-table');
  tbody = null;
  placed.clear();
  shown = [];
  headSig = '';
  document.body.classList.remove(HOME_ON);
}

/** Bundles turned off: give Gmail its plain list back. */
export function homeOff() {
  teardown();
  lastKey = null;
  wantTop = false;
}

/**
 * From the page observer itself, before the browser paints: Gmail swapped
 * Home's tbody (it re-renders now and then), and one frame showed the plain
 * list between the cards (2026-12-08). Only does work when that happened.
 */
export function syncHomeIfMoved() {
  if (!tbody || activeKey.peek() !== HOME_KEY || !homeSectionsOn()) return;
  if (tbody.isConnected && tbody.offsetParent !== null) return;
  syncHome();
}

/** Called on every read of the page (lib/gmail-dom/watch). */
/**
 * Entering Home (from the panel, a fresh load, a link): once its rows are
 * sorted into sections, put Gmail's cursor on the first row shown. Gmail
 * puts it on its own first (newest) row, which may sit in a later section
 * (QA 2026-12-11: the top section was skipped). Closing an email inside
 * Home is not entering it: the key stays Home, so the cursor stays put.
 */
let lastKey: string | null = null;
let wantTop = false;
let topTimer: ReturnType<typeof setTimeout> | undefined;

export function syncHome() {
  const key = activeKey.peek();
  if (key !== lastKey) {
    if (key === HOME_KEY) wantTop = true;
    lastKey = key;
  }
  const on = key === HOME_KEY && homeSectionsOn();
  const rows = on ? visibleRows() : [];
  if (!rows.length) {
    // Gmail is loading the next list, or an email is open full view: keep what we set.
    if (!on) teardown();
    return;
  }
  const tb = rows[0]!.parentElement as HTMLElement | null;
  const table = tb?.closest('table') as HTMLElement | null;
  if (!tb || !table) return;
  if (tbody && tbody !== tb) teardown();
  installStyle();
  document.body.classList.add(HOME_ON);
  tbody = tb;
  setClass(tb, 'gbh-tbody', true);
  setClass(table, 'gbh-table', true);

  const p = planFor();
  const groups: Group[] = p.map((s) => ({ id: s.id, name: s.name, rows: [] }));
  const other: Group = { id: OTHER_ID, name: 'Other', rows: [] };
  for (const r of rows) {
    const facts = rowFacts(r);
    const id = threadKey(r);
    const was = id ? placed.get(id) : undefined;
    let g = was === undefined ? undefined : was === OTHER_ID ? other : groups.find((x) => x.id === was);
    if (!g) {
      const i = sectionOf(p, facts);
      g = i < 0 ? other : groups[i]!;
      if (id) placed.set(id, g.id);
    }
    g.rows.push(r);
  }
  if (placed.size > rows.length * 2) {
    const ids = new Set(rows.map(threadKey));
    for (const k of placed.keys()) if (!ids.has(k)) placed.delete(k);
  }
  const live = [...groups, other].filter((g) => g.rows.length);

  let n = 0;
  const order: HTMLElement[] = [];
  live.forEach((g, gi) => {
    g.rows.forEach((r, ri) => {
      const o = String(++n);
      if (r.style.order !== o) r.style.setProperty('order', o);
      setClass(r, 'gbh-row', true);
      setClass(r, 'gbh-first', ri === 0);
      setClass(r, 'gbh-next', ri === 0 && gi > 0);
      setClass(r, 'gbh-last', ri === g.rows.length - 1);
      if (ri > 0 && r.firstElementChild?.hasAttribute('data-gbh-name')) {
        r.firstElementChild.removeAttribute('data-gbh-name');
        r.firstElementChild.removeAttribute('data-gbh-count');
      }
      order.push(r);
    });
  });
  shown = order;
  heads(table, live);
  if (wantTop && !emailOpen()) {
    wantTop = false;
    // After Gmail has put its own cursor on the new list.
    clearTimeout(topTimer);
    topTimer = setTimeout(homeCursorToTop, 150);
  }
}

let measure: CanvasRenderingContext2D | null = null;
function nameWidth(name: string): number {
  measure ??= document.createElement('canvas').getContext('2d');
  if (!measure) return name.length * 9;
  measure.font = "500 16px 'Google Sans', Roboto, Arial, sans-serif";
  return measure.measureText(name).width + 0.1 * name.length;
}

/** Section names and counts, on each section's first row. */
function heads(table: HTMLElement, groups: Group[]) {
  // Headings start where the toolbar's select-all square is drawn (3px inside its 20px box).
  const cb = [...document.querySelectorAll<HTMLElement>('div[role="main"] .G-atb [role="checkbox"]')].find((e) => e.offsetParent !== null);
  const rowLeft = table.getBoundingClientRect().left;
  const tl = cb ? Math.round(cb.getBoundingClientRect().left + 3 - rowLeft) : 8;
  for (const g of groups) {
    const r = g.rows[0]!;
    const count = String(g.rows.length);
    const td = r.firstElementChild;
    if (td && td.getAttribute('data-gbh-name') !== g.name) td.setAttribute('data-gbh-name', g.name);
    if (td && td.getAttribute('data-gbh-count') !== count) td.setAttribute('data-gbh-count', count);
    const vars = `${tl}px|${Math.round(tl + nameWidth(g.name) + 8)}px`;
    if (r.getAttribute('data-gbh-vars') !== vars) {
      r.setAttribute('data-gbh-vars', vars);
      const [a, b] = vars.split('|');
      r.style.setProperty('--gbh-tl', a!);
      r.style.setProperty('--gbh-cl', b!);
    }
  }
  const sig = groups.map((g) => `${g.id}:${g.rows.length}`).join(',');
  if (sig !== headSig) {
    headSig = sig;
    dbg('home sections', sig);
    rememberHomeShape(groups.map((g) => ({ name: g.name, count: g.rows.length })));
  }
}

/** The section search on its own, as a plain Gmail search. */
export function openSection(id: string) {
  const s = planFor().find((x) => x.id === id);
  if (s) go(searchHash(s.query));
}

/** Rows the user can reach, in the order they show. */
function reachable(): HTMLElement[] {
  return shown.filter((r) => r.isConnected);
}

/**
 * Move Gmail's cursor `dir` rows down (1) or up (-1) in the order Home shows.
 * Gmail's own j/k step through its date order, so send as many as it takes.
 * Returns false when Home sections aren't on screen (Gmail keeps the key).
 */
/*
 * Gmail moves its cursor a moment after each j/k we send. A quick or held
 * ↑/↓ came in before that, read the old cursor and sent the wrong count, so
 * the top section could not be reached (QA 2026-12-11). Count from where
 * the last step sent the cursor while Gmail catches up.
 */
let sentTo: { row: HTMLElement; at: number } | null = null;
const SENT_FRESH_MS = 600;

function cursorRow(domAll: HTMLElement[]): HTMLElement | undefined {
  const had = domAll.find((r) => r.classList.contains('btb'));
  const s = sentTo;
  if (s && s.row !== had && s.row.isConnected && domAll.includes(s.row) && performance.now() - s.at < SENT_FRESH_MS) return s.row;
  return had;
}

function sendSteps(delta: number, to: HTMLElement) {
  for (let k = 0; k < Math.abs(delta); k++) {
    if (delta > 0) sendPageKey('j', 'KeyJ', 74, false, 'body');
    else sendPageKey('k', 'KeyK', 75, false, 'body');
  }
  sentTo = { row: to, at: performance.now() };
}

export function homeStep(dir: 1 | -1): boolean {
  if (!homeActive() || (emailOpen() && !splitPane())) return false;
  const vis = reachable();
  if (!vis.length) return false;
  const domAll = [...(tbody?.children ?? [])].filter((r) => r.matches('tr.zA')) as HTMLElement[];
  const had = cursorRow(domAll);
  // After a fresh load Gmail has no cursor yet: its first j puts one on its
  // first row, so the step starts from there and lands on the first row shown.
  const cur = had ?? domAll[0]!;
  if (!had) sendPageKey('j', 'KeyJ', 74, false, 'body');
  let i = had ? vis.indexOf(cur) : -1;
  if (i < 0) i = dir > 0 || !had ? -1 : vis.length;
  const next = vis[Math.max(0, Math.min(vis.length - 1, i + dir))]!;
  const delta = domAll.indexOf(next) - domAll.indexOf(cur);
  if (!delta) return true;
  dbg('home step', dir, 'sends', delta > 0 ? 'j' : 'k', Math.abs(delta));
  sendSteps(delta, next);
  return true;
}

/**
 * Entering Home's list from the panel: Gmail put its cursor on its first
 * (newest) row, which may sit in a later section. Start on the first row shown.
 */
export function homeCursorToTop() {
  if (!homeActive()) return;
  const domAll = [...(tbody?.children ?? [])].filter((r) => r.matches('tr.zA')) as HTMLElement[];
  const vis = reachable();
  const cur = cursorRow(domAll);
  if (!vis.length || (cur && cur !== domAll[0])) return; // the user moved it: keep it
  if (!cur) sendPageKey('j', 'KeyJ', 74, false, 'body'); // no cursor yet: j makes one on row 1
  const delta = domAll.indexOf(vis[0]!) - (cur ? domAll.indexOf(cur) : 0);
  if (delta) dbg('home cursor to top', delta);
  sendSteps(delta, vis[0]!);
}
