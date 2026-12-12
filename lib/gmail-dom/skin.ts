import { cssString, localName } from './system';
/**
 * Page styles that make Gmail's own list sit with our panel as one surface
 * (design picks, 2026-12-07). CSS only: nothing here runs per email.
 *
 * - Gmail's list card keeps its own rounding on both sides (Jay, 2026-12-07).
 * - In a bundle (body.gb-in-bundle): Gmail's search chips row (.G6) hides,
 *   the toolbar block (.G-atb, fixed at 100px for the chips) shrinks to fit,
 *   the label chips of the open bundle and of Inbox hide on every row, and attachment
 *   chips (.brd) turn into a small clip after the subject.
 * - Right split: Gmail's pane divider (.Nt) becomes a straight 1px light line.
 *
 * Verified on Jay's Gmail 2026-12-07: list card = `.bkK > .nH` (white, 16px
 * radius, 16px bottom margin); search chips = `.G6` inside `.G-atb`;
 * label chip = `div.ar.as > div.at[title="<label path>"]`; attachment chips =
 * `.brd` in the subject cell.
 */
const STYLE_ID = 'gmail-bundles-skin';
const DYN_ID = 'gmail-bundles-skin-label';
export const SKIN = 'gb-skin';
export const IN_BUNDLE = 'gb-in-bundle';
/** Set while our bundles panel has keyboard focus: Gmail's list must not look like it has a cursor. */
export const PANEL_FOCUS = 'gb-panel-focus';

const CLIP =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7'/%3E%3C/svg%3E\")";


/**
 * Row style in a bundle (Jay to pick, 2026-12-07): A = Gmail's own rows (same as the inbox),
 * B = soft rows (no borders, rounded inset pill cursor), C = Gmail's rows without the blue bar.
 */
export type RowStyle = 'A' | 'B' | 'C';
export const ROW_STYLE: RowStyle = 'B'; // Jay's pick, 2026-12-07
const M = `body.${IN_BUNDLE} div[role="main"]`;
const PF = `body.${IN_BUNDLE}.${PANEL_FOCUS} div[role="main"]`;
const ROWS: Record<RowStyle, string> = {
  A: '',
  // Gmail's rows are flex boxes (tr display:flex, cells 20px tall), so the pill goes on the row
  // itself: full 40px height, both ends rounded, inset 8px from the card (round 4 canvas, B).
  B: `
${M} .G-atb { padding-left: 24px !important; padding-right: 24px !important; }
${M} table.F.cf.zt { margin: 0 8px; width: calc(100% - 16px) !important; }
${M} tr.zA { background: transparent !important; box-shadow: none !important; border-radius: 12px; transition: background-color 100ms; }
${M} tr.zA > td { background: transparent !important; box-shadow: none !important; border: 0 !important; }
${M} tr.zA td.PF > *, ${M} tr.zA td.PF::before { visibility: hidden !important; }
${M} tr.zA:hover { background: #f3f4f6 !important; }
${M} tr.zA.btb { background: #eef2f7 !important; }
${M} tr.zA.x7 { background: #d3e3fd !important; }
/* Ticked rows next to each other join into one block; the cursor inside it is a shade deeper. */
${M} tr.zA.x7 + tr.zA.x7 { border-top-left-radius: 0; border-top-right-radius: 0; }
${M} tr.zA.x7:has(+ tr.zA.x7) { border-bottom-left-radius: 0; border-bottom-right-radius: 0; }
${M} tr.zA.x7.btb { background: #c3d7fb !important; }
/* Gmail keeps its cursor class on a row (often the first) after focus leaves the list. */
${PF} tr.zA.btb:not(:hover):not(.x7) { background: transparent !important; }
${PF} tr.zA.x7.btb { background: #d3e3fd !important; }
${M} tr.zA td.yX { position: relative; padding-left: 14px !important; }
${M} tr.zE td.yX::before {
  content: ""; position: absolute; left: 2px; top: 50%; width: 5px; height: 5px; margin-top: -2.5px;
  border-radius: 50%; background: currentColor;
}
${M} tr.zA .y2 { color: #80868b !important; }
`,
  C: `
${M} tr.zA.btb { box-shadow: none !important; }
${M} tr.zA td.PF::before { display: none !important; }
${M} tr.zA.btb > td { background: #eaf1fb !important; }
${PF} tr.zA.btb:not(.x7) > td { background: transparent !important; }
`,
};

export function installSkin() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = `
/* Refresh reads the inbox under a frozen list: Gmail's refresh icon spins (Jay's pick R1, 2026-12-12). */
body.gb-refreshing div[act="20"] { position: relative; }
body.gb-refreshing div[act="20"] .asf { opacity: 0 !important; }
body.gb-refreshing div[act="20"]::before { content: ""; position: absolute; inset: -6px; border-radius: 50%; background: #e9eef6; }
body.gb-refreshing div[act="20"]::after {
  content: ""; position: absolute; inset: 2px; box-sizing: border-box; border-radius: 50%;
  border: 2px solid #d3e3fd; border-top-color: #0b57d0; animation: gb-refresh-spin 800ms linear infinite;
}
@keyframes gb-refresh-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { body.gb-refreshing div[act="20"]::after { animation-duration: 2400ms; } }
body.${IN_BUNDLE} div[role="main"] .G-atb .G6 { display: none !important; }
body.${IN_BUNDLE} div[role="main"] .G-atb { height: auto !important; padding-top: 2px !important; padding-bottom: 16px !important; } /* air between the pager pill and the first row (Jay, 2026-12-08) */
body.${IN_BUNDLE} div[role="main"] tr.zA div.ar.as:has(> .at[title="Inbox"]) { display: none !important; }
body.${IN_BUNDLE} div[role="main"] tr.zA .brd { display: none !important; }
/* Gmail's "Some messages in Trash or Spam match your search. View messages": not in our views (Jay, 2026-12-08).
   Hidden but still laid out: the watcher reads this cell as "search finished, nothing in the inbox". */
body.${IN_BUNDLE} div[role="main"] tr.TD:has(td.TC .ahf) { visibility: hidden !important; }
body.${IN_BUNDLE} div[role="main"] td.TC:has(.ahf) { padding: 0 !important; height: 0 !important; line-height: 0 !important; font-size: 0 !important; }
body.${IN_BUNDLE} div[role="main"] td.TC:has(.ahf) > * { display: none !important; }
body.${IN_BUNDLE} div[role="main"] tr.zA:has(.brd) .bog::after {
  content: ""; display: inline-block; width: 13px; height: 13px; margin-left: 6px; vertical-align: -2px;
  background: currentColor; opacity: 0.55; -webkit-mask: ${CLIP} center / contain no-repeat; mask: ${CLIP} center / contain no-repeat;
}
/* Gmail's toast (bottom left, .bAp while it shows) sat over the panel's footer and its ··· menu (QA 2026-12-12): start it at the list, as Gmail does without the panel. */
body.${SKIN} .bAp .vh { translate: var(--gb-panel-w, 0px) 0; }
body.${SKIN} div[role="main"] .Nr > .Nt { background: linear-gradient(#e3e6ea, #e3e6ea) center / 1px 100% no-repeat !important; border: 0 !important; box-shadow: none !important; }
/* We focus the open email's scroller so arrows scroll it; no browser focus ring on it. */
div.Tm.aeJ:focus, div.Nu.S3:focus { outline: none !important; }
${ROWS[ROW_STYLE]}
`;
  document.head.append(st);
}

/** Hide the open bundle's own label chip on every row (it says nothing there). */
export function setBundleLabel(label: string | null) {
  let st = document.getElementById(DYN_ID) as HTMLStyleElement | null;
  if (!st) {
    st = document.createElement('style');
    st.id = DYN_ID;
    document.head.append(st);
  }
  // The bundle's own chip, and the Inbox chip in the page's language (English is in the fixed skin).
  const hide = [label, localName('Inbox') !== 'Inbox' ? localName('Inbox') : null].filter((x): x is string => !!x);
  const css = label ? hide.map((n) => `body.${IN_BUNDLE} div[role="main"] tr.zA div.ar.as:has(> .at[title=${cssString(n)}]) { display: none !important; }`).join('\n') : '';
  if (st.textContent !== css) st.textContent = css;
}

/**
 * Bundles turned off: take every class we put on Gmail's page off again
 * (body states, row marks, the hidden split pane, Home's cards). Our style
 * sheets stay: every rule in them hangs on one of these classes.
 */
export function clearPageMarks() {
  // First load's skeleton of Home (lib/gmail-dom/skeleton), if bundles go off while it is up.
  for (const el of document.querySelectorAll('#gb-skel, #gb-skel-out')) el.remove();
  document.documentElement.style.removeProperty('--gb-panel-w');
  const ours = (c: string) => c.startsWith('gb-') || c.startsWith('gbh-');
  for (const el of [document.body, ...document.querySelectorAll<HTMLElement>('[class*="gb-"], [class*="gbh-"]')]) {
    const drop = [...el.classList].filter(ours);
    if (drop.length) el.classList.remove(...drop);
  }
}

export function setBodyClass(cls: string, on: boolean) {
  if (document.body.classList.contains(cls) !== on) document.body.classList.toggle(cls, on);
}

/** Gmail's list card, whose colour and margin our slot copies. */
export function listCard(): HTMLElement | null {
  const main = document.querySelector('div[role="main"]');
  return (main?.closest('.bkK > .nH') as HTMLElement | null) ?? document.querySelector<HTMLElement>('.bkK > .nH');
}

/** Where the bundle header goes: Gmail's visible toolbar block in the main area. */
export function toolbarAnchor(): HTMLElement | null {
  const bars = [...document.querySelectorAll<HTMLElement>('div[role="main"] .G-atb')];
  return bars.find((b) => b.offsetParent !== null && !b.closest('#gb-snap-tb')) ?? null;
}
