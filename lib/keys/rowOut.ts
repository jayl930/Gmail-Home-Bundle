/*
 * e and # on one row, as one motion (Jay, 2026-12-08: "selecting the mail
 * then doing action ... should be more as one"). Gmail's e needs the row
 * ticked, and Gmail keeps it ticked and blue for ~0.7s before it drops it.
 * So the row slides out at once, its tick and selection never show, the
 * rows below close up, and Gmail's own removal happens out of sight.
 */
import { dbg } from '../debug';

// Attributes, not classes: Gmail rewrites a row's className when it ticks it.
const OUT = 'data-gb-out';
const CLOSE_ATTR = 'data-gb-close';
const STYLE_ID = 'gmail-bundles-rowout-style';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const FADE = 170;
const CLOSE = 200;

function installStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  const R = `div[role="main"]:not(#gb-snap) tr.zA[${OUT}]`;
  st.textContent = `
${R} { opacity: 0 !important; transform: translateX(32px); pointer-events: none;
  transition: opacity 160ms ease, transform 240ms cubic-bezier(.3,0,.8,.15) !important; }
${R}, ${R} > td, ${R}::after { background: transparent !important; box-shadow: none !important; }
${R} [role="checkbox"][aria-checked="true"] { visibility: hidden !important; }
div[role="main"]:not(#gb-snap) tr.zA[${CLOSE_ATTR}] { transition: transform ${CLOSE}ms cubic-bezier(.2,0,0,1) !important; }
@media (prefers-reduced-motion: reduce) { ${R} { transition: none !important; transform: none; } }`;
  document.head.append(st);
}

const pending = new Set<HTMLElement>();

/** Put rows Gmail kept (Undo, or an action that didn't take) back as they were. */
export function restoreRows() {
  for (const r of pending) {
    r.removeAttribute(OUT);
    r.style.removeProperty('display');
  }
  pending.clear();
}

/**
 * Slide `row` out now; `act` sends Gmail's keys (x then e or #) in the same
 * tick, while the row still has focus. Then the rows below close the gap.
 */
export function rowOut(row: HTMLElement, act: () => void) {
  installStyle();
  row.setAttribute(OUT, '');
  pending.add(row);
  act();
  const tbody = row.parentElement;
  const close = () => {
    if (!row.isConnected) return pending.delete(row); // Gmail already took it out
    const top = row.getBoundingClientRect().top;
    const h = row.getBoundingClientRect().height;
    // Rows shown below it (Home orders rows with CSS, so go by position).
    const below = [...(tbody?.children ?? [])].filter(
      (r): r is HTMLElement => r !== row && r instanceof HTMLElement && r.matches('tr.zA') && r.getBoundingClientRect().top > top,
    );
    const done = () => {
      for (const r of below) {
        r.removeAttribute(CLOSE_ATTR);
        r.style.removeProperty('transform');
      }
      if (row.isConnected) row.style.setProperty('display', 'none');
    };
    if (reduced() || !below.length) return done();
    for (const r of below) {
      r.setAttribute(CLOSE_ATTR, '');
      r.style.setProperty('transform', `translateY(${-h}px)`);
    }
    setTimeout(done, CLOSE);
  };
  setTimeout(close, reduced() ? 0 : FADE);
  // Gmail drops the row within a second. If it is still there after 4s, the
  // action didn't happen: show it again.
  setTimeout(() => {
    if (row.isConnected && pending.has(row)) {
      dbg('row out: Gmail kept the row, showing it again');
      row.removeAttribute(OUT);
      row.style.removeProperty('display');
    }
    pending.delete(row);
  }, 4000);
}
