/**
 * Page styles that make Gmail's own list sit with our panel as one surface
 * (design picks, 2026-12-07). CSS only: nothing here runs per email.
 *
 * - The panel shares Gmail's white list card: the card loses its left
 *   rounding and our slot takes it (body.gb-skin).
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

const CLIP =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7'/%3E%3C/svg%3E\")";

export function installSkin() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = `
body.${SKIN} .bkK > .nH { border-top-left-radius: 0 !important; border-bottom-left-radius: 0 !important; }
body.${IN_BUNDLE} div[role="main"] .G-atb .G6 { display: none !important; }
body.${IN_BUNDLE} div[role="main"] .G-atb { height: auto !important; padding-top: 4px !important; padding-bottom: 8px !important; }
body.${IN_BUNDLE} div[role="main"] tr.zA div.ar.as:has(> .at[title="Inbox"]) { display: none !important; }
body.${IN_BUNDLE} div[role="main"] tr.zA .brd { display: none !important; }
body.${IN_BUNDLE} div[role="main"] tr.zA:has(.brd) .bog::after {
  content: ""; display: inline-block; width: 13px; height: 13px; margin-left: 6px; vertical-align: -2px;
  background: currentColor; opacity: 0.55; -webkit-mask: ${CLIP} center / contain no-repeat; mask: ${CLIP} center / contain no-repeat;
}
/* Soft rows (Jay's pick B, 2026-12-07): no borders, blue bar or raised shadow; a rounded soft
   highlight, a small dark dot on unread rows, a quieter preview. Classes stay, only looks change. */
body.${IN_BUNDLE} div[role="main"] table.F.cf.zt { margin: 0 8px; width: calc(100% - 16px) !important; }
body.${IN_BUNDLE} div[role="main"] tr.zA { background: transparent !important; box-shadow: none !important; }
body.${IN_BUNDLE} div[role="main"] tr.zA > td { background: transparent; box-shadow: none !important; border: 0 !important; transition: background 120ms; }
body.${IN_BUNDLE} div[role="main"] tr.zA:hover > td { background: #f4f5f7 !important; }
body.${IN_BUNDLE} div[role="main"] tr.zA.btb > td { background: #e9eef6 !important; }
body.${IN_BUNDLE} div[role="main"] tr.zA.x7 > td { background: #e8f0fe !important; }
body.${IN_BUNDLE} div[role="main"] tr.zA > td:first-child { border-radius: 10px 0 0 10px; }
body.${IN_BUNDLE} div[role="main"] tr.zA > td:last-child { border-radius: 0 10px 10px 0; }
body.${IN_BUNDLE} div[role="main"] tr.zA td.PF > * { visibility: hidden; }
body.${IN_BUNDLE} div[role="main"] tr.zA td.PF::before { display: none !important; }
body.${IN_BUNDLE} div[role="main"] tr.zA td.yX { position: relative; padding-left: 14px !important; }
body.${IN_BUNDLE} div[role="main"] tr.zE td.yX::before {
  content: ""; position: absolute; left: 2px; top: 50%; width: 5px; height: 5px; margin-top: -2.5px;
  border-radius: 50%; background: currentColor;
}
body.${IN_BUNDLE} div[role="main"] tr.zA .y2 { color: #80868b !important; }
body.${SKIN} div[role="main"] .Nr > .Nt { background: linear-gradient(#e3e6ea, #e3e6ea) center / 1px 100% no-repeat !important; border: 0 !important; box-shadow: none !important; }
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
  const css = label
    ? `body.${IN_BUNDLE} div[role="main"] tr.zA div.ar.as:has(> .at[title="${label.replace(/["\\]/g, '\\$&')}"]) { display: none !important; }`
    : '';
  if (st.textContent !== css) st.textContent = css;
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
  return bars.find((b) => b.offsetParent !== null) ?? null;
}
