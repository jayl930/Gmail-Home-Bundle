/**
 * Sectioned Home (Jay's pick D, 2026-12-08): each Home section is a soft
 * tinted card holding Gmail's own rows, stacked like Multiple Inboxes.
 *
 * Gmail still runs the one combined Home search. We never move or copy its
 * rows: each row gets a CSS `order` inside Gmail's tbody (made a flex
 * column), so a row's section decides where it shows. Clicks, stars,
 * checkboxes, opening and the split pane stay Gmail's own. Card backgrounds
 * and section headings are two thin layers of ours beside Gmail's table.
 *
 * Gmail's keyboard cursor follows its own (date) order, so in Home our key
 * layer turns ↑ ↓ j k into the right number of Gmail j/k presses (see
 * homeStep). Long sections show their first rows with "Show all".
 */
import { HOME_KEY } from '../bundles/group';
import { parseRow, SYSTEM_CHIPS } from '../gmail-dom/rows';
import { emailOpen, splitPane } from '../gmail-dom/reader';
import { visibleRows } from '../gmail-dom/selectors';
import { searchHash, go } from '../gmail-dom/nav';
import { sendPageKey } from '../probe/observe';
import { activeKey, settings } from '../state';
import { dbg } from '../debug';
import { OTHER_ID, planSections, sectionOf, type RowFacts, type SectionPlan } from './query';

const STYLE_ID = 'gmail-bundles-home-style';
export const HOME_ON = 'gb-home-sections';
/** Rows a section shows before "Show all". */
const CAP = 5;
/** Card geometry (canvas D): header 44px, 8px under the last row, 16px between cards, inset 16px. */
const HEAD = 44;
const PAD_B = 8;
const GAP = 16;
const INSET = 16;

const expanded = new Set<string>();

interface Group {
  id: string;
  name: string;
  query: string | null;
  rows: HTMLElement[];
}

let planKey = '';
let plan: SectionPlan[] = [];
let tbody: HTMLElement | null = null;
let layers: { host: HTMLElement; back: HTMLElement; front: HTMLElement } | null = null;
let layerSig = '';
/** Rows in the order they show, and the visible ones among them. */
let shown: HTMLElement[] = [];

export function homeSectionsOn(): boolean {
  return settings.peek().homeLayout !== 'list';
}

/** Home is on screen as sections now. */
export function homeActive(): boolean {
  return !!tbody && activeKey.peek() === HOME_KEY;
}

function installStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  const M = `body.${HOME_ON} div[role="main"]:not(#gb-snap)`;
  st.textContent = `
${M} tbody.gbh-tbody { display: flex !important; flex-direction: column; padding-bottom: ${PAD_B + GAP}px; }
${M} table.gbh-table { position: relative; z-index: 1; margin: 0 ${INSET + 8}px !important; width: calc(100% - ${2 * (INSET + 8)}px) !important; background: transparent !important; }
${M} tr.zA.gbh-cap { display: none !important; }
${M} tr.zA.gbh-first { margin-top: ${HEAD}px; }
${M} tr.zA.gbh-first.gbh-next { margin-top: ${PAD_B + GAP + HEAD}px; }
${M} tr.zA.gbh-row:hover { background: #e9eef6 !important; }
${M} tr.zA.gbh-row.btb { background: #e3e9f2 !important; }
body.${HOME_ON}.gb-panel-focus div[role="main"]:not(#gb-snap) tr.zA.gbh-row.btb:not(:hover):not(.x7) { background: transparent !important; }
${M} tr.zA.gbh-row.x7 { background: #d3e3fd !important; }
${M} tr.zA.gbh-row.x7.btb { background: #c3d7fb !important; }
body.${HOME_ON} div[role="main"] .G-atb .ar5, body.${HOME_ON} div[role="main"] .G-atb .z57oXc { visibility: hidden !important; }
.gbh-layer { position: absolute; left: 0; top: 0; width: 100%; height: 0; pointer-events: none; }
.gbh-back { z-index: 0; }
.gbh-front { z-index: 2; }
.gbh-card { position: absolute; background: #f6f8fc; border-radius: 16px; }
.gbh-head { position: absolute; height: ${HEAD}px; display: flex; align-items: center; gap: 8px; box-sizing: border-box;
  font-family: 'Google Sans', Roboto, Arial, sans-serif; color: #1f1f1f; -webkit-font-smoothing: antialiased; }
.gbh-name { font-size: 16px; font-weight: 500; letter-spacing: .1px; line-height: 24px; white-space: nowrap; }
.gbh-count { font-size: 14px; color: #444746; line-height: 20px; }
.gbh-more { margin-left: auto; pointer-events: auto; cursor: pointer; border: 0; background: transparent; font: 500 14px/20px 'Google Sans', Roboto, Arial, sans-serif;
  color: #444746; padding: 6px 12px; border-radius: 16px; }
.gbh-more:hover { background: #e9eef6; }
.gbh-more:focus { outline: none; }
.gbh-more:focus-visible { background: #e3e9f2; }
`;
  document.head.append(st);
  // Card sizes follow the list's width.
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
    starred: /^starred/i.test(star),
    important: r.important,
    unread: r.unread,
    inbox: chips.includes('Inbox'),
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
  }
  return plan;
}

function setClass(el: Element, cls: string, on: boolean) {
  if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
}

const ROW_CLASSES = ['gbh-row', 'gbh-cap', 'gbh-first', 'gbh-next'];

function teardown() {
  if (!tbody && !layers) return;
  dbg('home sections off');
  for (const r of document.querySelectorAll<HTMLElement>('tr.gbh-row')) {
    r.classList.remove(...ROW_CLASSES);
    r.style.removeProperty('order');
  }
  for (const t of document.querySelectorAll('.gbh-tbody')) t.classList.remove('gbh-tbody');
  for (const t of document.querySelectorAll('.gbh-table')) t.classList.remove('gbh-table');
  layers?.host.style.removeProperty('position');
  layers?.back.remove();
  layers?.front.remove();
  layers = null;
  layerSig = '';
  tbody = null;
  shown = [];
  document.body.classList.remove(HOME_ON);
}

/** Called on every read of the page (lib/gmail-dom/watch). */
export function syncHome() {
  const rows = activeKey.peek() === HOME_KEY && homeSectionsOn() ? visibleRows() : [];
  // Rows of a collapsed section are hidden, so not "visible": take the whole tbody.
  if (!rows.length) {
    // Gmail is loading the next list, or an email is open full view: keep what we set.
    if (activeKey.peek() !== HOME_KEY || !homeSectionsOn()) teardown();
    return;
  }
  const tb = rows[0]!.parentElement as HTMLElement | null;
  if (tb) rows.splice(0, rows.length, ...([...tb.children].filter((r) => r.matches('tr.zA')) as HTMLElement[]));
  const table = tb?.closest('table') as HTMLElement | null;
  const host = table?.parentElement as HTMLElement | null;
  if (!tb || !table || !host) return;
  if (tbody && tbody !== tb) teardown();
  installStyle();
  document.body.classList.add(HOME_ON);
  tbody = tb;
  setClass(tb, 'gbh-tbody', true);
  setClass(table, 'gbh-table', true);

  const p = planFor();
  const groups: Group[] = p.map((s) => ({ id: s.id, name: s.name, query: s.query, rows: [] }));
  const other: Group = { id: OTHER_ID, name: 'Other', query: null, rows: [] };
  for (const r of rows) {
    const i = sectionOf(p, rowFacts(r));
    (i < 0 ? other : groups[i]!).rows.push(r);
  }
  const live = [...groups, other].filter((g) => g.rows.length);

  let n = 0;
  const order: HTMLElement[] = [];
  live.forEach((g, gi) => {
    const open = expanded.has(g.id) || g.rows.length <= CAP + 1;
    g.rows.forEach((r, ri) => {
      const o = String(++n);
      if (r.style.order !== o) r.style.setProperty('order', o);
      setClass(r, 'gbh-row', true);
      setClass(r, 'gbh-cap', !open && ri >= CAP);
      setClass(r, 'gbh-first', ri === 0);
      setClass(r, 'gbh-next', ri === 0 && gi > 0);
      order.push(r);
    });
  });
  shown = order;
  drawLayers(host, table, live);
}

function drawLayers(host: HTMLElement, table: HTMLElement, groups: Group[]) {
  if (!layers || layers.host !== host || !layers.back.isConnected) {
    layers?.back.remove();
    layers?.front.remove();
    const back = document.createElement('div');
    back.className = 'gbh-layer gbh-back';
    const front = document.createElement('div');
    front.className = 'gbh-layer gbh-front';
    host.insertBefore(back, table);
    host.append(front);
    layers = { host, back, front };
    layerSig = '';
  }
  if (getComputedStyle(host).position === 'static') host.style.setProperty('position', 'relative');
  const h = host.getBoundingClientRect();
  const t = table.getBoundingClientRect();
  // Headings start where the toolbar's select-all square is drawn (3px inside its 20px box).
  const cb = [...document.querySelectorAll<HTMLElement>('div[role="main"] .G-atb [role="checkbox"]')].find((e) => e.offsetParent !== null);
  const left = Math.round(t.left - h.left - 8);
  const width = Math.round(t.width + 16);
  const textLeft = cb ? Math.round(cb.getBoundingClientRect().left - h.left) + 3 : left + 16;
  const boxes = groups.map((g) => {
    const vis = g.rows.filter((r) => !r.classList.contains('gbh-cap'));
    const a = vis[0]!.getBoundingClientRect();
    const b = vis[vis.length - 1]!.getBoundingClientRect();
    return { g, top: Math.round(a.top - h.top - HEAD), bottom: Math.round(b.bottom - h.top + PAD_B), more: g.rows.length > CAP + 1 };
  });
  const sig = JSON.stringify([left, width, textLeft, boxes.map((x) => [x.g.id, x.g.name, x.g.rows.length, x.top, x.bottom, x.more, expanded.has(x.g.id)])]);
  if (sig === layerSig) return;
  layerSig = sig;
  const { back, front } = layers!;
  back.replaceChildren(
    ...boxes.map((x) => {
      const c = document.createElement('div');
      c.className = 'gbh-card';
      Object.assign(c.style, { left: `${left}px`, width: `${width}px`, top: `${x.top}px`, height: `${x.bottom - x.top}px` });
      return c;
    }),
  );
  front.replaceChildren(
    ...boxes.map((x) => {
      const head = document.createElement('div');
      head.className = 'gbh-head';
      Object.assign(head.style, { left: `${textLeft}px`, width: `${left + width - textLeft - 8}px`, top: `${x.top}px` });
      const name = document.createElement('span');
      name.className = 'gbh-name';
      name.textContent = x.g.name;
      const count = document.createElement('span');
      count.className = 'gbh-count';
      count.textContent = String(x.g.rows.length);
      head.append(name, count);
      if (x.more) {
        const more = document.createElement('button');
        more.className = 'gbh-more';
        more.type = 'button';
        const open = expanded.has(x.g.id);
        more.textContent = open ? 'Show less' : 'Show all';
        more.addEventListener('mousedown', (e) => e.preventDefault()); // keep Gmail's focus where it is
        more.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (open) expanded.delete(x.g.id);
          else expanded.add(x.g.id);
          syncHome();
        });
        head.append(more);
      }
      return head;
    }),
  );
}

/** The section search on its own, as a plain Gmail search. */
export function openSection(id: string) {
  const s = planFor().find((x) => x.id === id);
  if (s) go(searchHash(s.query));
}

/** Rows the user can reach, in the order they show. */
function reachable(): HTMLElement[] {
  return shown.filter((r) => r.isConnected && !r.classList.contains('gbh-cap'));
}

/**
 * Move Gmail's cursor `dir` rows down (1) or up (-1) in the order Home shows.
 * Gmail's own j/k step through its date order, so send as many as it takes.
 * Returns false when Home sections aren't on screen (Gmail keeps the key).
 */
export function homeStep(dir: 1 | -1): boolean {
  if (!homeActive() || (emailOpen() && !splitPane())) return false;
  const vis = reachable();
  if (!vis.length) return false;
  const domAll = [...(tbody?.children ?? [])].filter((r) => r.matches('tr.zA')) as HTMLElement[];
  const cur = domAll.find((r) => r.classList.contains('btb')) ?? vis[0]!;
  let i = vis.indexOf(cur);
  if (i < 0) i = dir > 0 ? -1 : vis.length;
  const next = vis[Math.max(0, Math.min(vis.length - 1, i + dir))]!;
  const delta = domAll.indexOf(next) - domAll.indexOf(cur);
  if (!delta) return true;
  dbg('home step', dir, 'sends', delta > 0 ? 'j' : 'k', Math.abs(delta));
  for (let k = 0; k < Math.abs(delta); k++) {
    if (delta > 0) sendPageKey('j', 'KeyJ', 74, false, 'body');
    else sendPageKey('k', 'KeyK', 75, false, 'body');
  }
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
  const cur = domAll.find((r) => r.classList.contains('btb'));
  if (!vis.length || (cur && cur !== domAll[0])) return; // the user moved it: keep it
  const delta = domAll.indexOf(vis[0]!) - (cur ? domAll.indexOf(cur) : 0);
  for (let k = 0; k < Math.abs(delta); k++) {
    if (delta > 0) sendPageKey('j', 'KeyJ', 74, false, 'body');
    else sendPageKey('k', 'KeyK', 75, false, 'body');
  }
}
