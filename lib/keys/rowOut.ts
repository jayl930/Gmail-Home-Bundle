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
  document.querySelectorAll('tr[data-gb-ghost]').forEach((g) => g.remove());
}

/**
 * Slide `row` out now; `act` sends Gmail's keys (x then e or #) in the same
 * tick, while the row still has focus. Then the rows below close the gap.
 */
export function rowOut(row: HTMLElement, act: () => void) {
  installStyle();
  row.setAttribute(OUT, '');
  pending.add(row);
  const tbody = row.parentElement;
  // Gmail takes a deleted row out at once (~50ms), before our fade is done,
  // and the rows below would jump. So if it goes early, a copy stands in its
  // place (same frame: observers run before paint) and finishes the motion.
  let el: HTMLElement = row;
  let finished = false;
  const t0 = performance.now();
  const mo = new MutationObserver((recs) => {
    if (finished || row.isConnected || el !== row) return;
    const rec = recs.find((r) => [...r.removedNodes].includes(row));
    if (!rec || !tbody) return;
    const ghost = row.cloneNode(true) as HTMLElement;
    ghost.removeAttribute('id');
    ghost.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    ghost.setAttribute('data-gb-ghost', '');
    ghost.setAttribute('aria-hidden', 'true');
    const next = rec.nextSibling && rec.nextSibling.parentNode === tbody ? rec.nextSibling : null;
    // Pick the fade up where the row left it, then let it run on.
    const k = Math.min(1, (performance.now() - t0) / FADE);
    ghost.style.setProperty('opacity', String(1 - k), 'important');
    ghost.style.setProperty('transform', `translateX(${Math.round(32 * k * k)}px)`, 'important');
    ghost.style.setProperty('transition', 'none', 'important');
    tbody.insertBefore(ghost, next);
    el = ghost;
    void ghost.offsetWidth;
    ghost.style.removeProperty('transition');
    ghost.style.removeProperty('opacity');
    ghost.style.removeProperty('transform');
  });
  if (tbody) mo.observe(tbody, { childList: true });
  act();
  const close = () => {
    if (!el.isConnected) {
      finished = true;
      mo.disconnect();
      return pending.delete(row); // gone, nothing left to animate
    }
    const top = el.getBoundingClientRect().top;
    const h = el.getBoundingClientRect().height;
    // Rows shown below it (Home orders rows with CSS, so go by position).
    const below = [...(tbody?.children ?? [])].filter(
      (r): r is HTMLElement => r !== el && r instanceof HTMLElement && r.matches('tr.zA') && r.getBoundingClientRect().top > top,
    );
    const done = () => {
      finished = true;
      mo.disconnect();
      for (const r of below) {
        r.removeAttribute(CLOSE_ATTR);
        r.style.removeProperty('transform');
      }
      if (el !== row) el.remove();
      else if (row.isConnected) row.style.setProperty('display', 'none');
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
