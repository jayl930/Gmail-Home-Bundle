/**
 * Where our panel goes in Gmail's page.
 *
 * Gmail lays out [left nav][main column] as a horizontal flex row. We insert
 * our panel as a sibling just before the main column, so Gmail's own flex
 * layout makes room for it: no overlap, no margins on Gmail's elements.
 * If no such row is found, the caller falls back to an overlay.
 */

export interface Slot {
  /** The element our host goes in front of (Gmail's main column). */
  column: HTMLElement;
  /** Its parent, the flex row. */
  row: HTMLElement;
}

export function findSlot(): Slot | null {
  const main = document.querySelector<HTMLElement>('div[role="main"]');
  if (!main) return null;
  // Gmail's left nav. Some pages carry their own navigation inside the main
  // area (Settings' tab bar is a role=navigation), which is not the sidebar:
  // counting it made every ancestor "contain the nav", so no slot was found
  // and the panel fell back to an overlay on top of Gmail's nav (2026-12-08).
  const isSideNav = (n: Element) => !main.contains(n);
  let el: HTMLElement | null = main;
  while (el && el.parentElement && el.parentElement !== document.body) {
    const parent: HTMLElement = el.parentElement;
    const cs = getComputedStyle(parent);
    const isRow = cs.display.includes('flex') && !cs.flexDirection.startsWith('column');
    const navs = [...parent.querySelectorAll('[role="navigation"]')].filter(isSideNav);
    const hasNav = navs.length > 0;
    const elHasNav = navs.some((n) => el!.contains(n));
    if (isRow && hasNav && !elHasNav) return { column: el, row: parent };
    el = parent;
  }
  return null;
}

/** Ancestor chain of Gmail's main area, for the probe report. */
export function mainAncestry(): { el: string; display: string; dir: string; left: number; width: number; hasNav: boolean }[] {
  const out = [];
  let el: HTMLElement | null = document.querySelector<HTMLElement>('div[role="main"]');
  while (el && el !== document.body && out.length < 14) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).slice(0, 4).join('.');
    out.push({
      el: el.tagName.toLowerCase() + (cls ? '.' + cls : '') + (el.getAttribute('role') ? `[role=${el.getAttribute('role')}]` : ''),
      display: cs.display,
      dir: cs.flexDirection,
      left: Math.round(r.left),
      width: Math.round(r.width),
      hasNav: !!el.querySelector('[role="navigation"]'),
    });
    el = el.parentElement;
  }
  return out;
}

/*
 * Gmail sizes its split panes in script, on window resize. When we change
 * the space it has (panel width, or showing the split pane we had hidden),
 * it keeps stale sizes: a just-opened email showed with height 0, blank
 * (verified 2026-12-07). Tell it to measure again, now and after our
 * 160ms width transition.
 */
let nudgeTimer: ReturnType<typeof setTimeout> | undefined;
export function nudgeGmailLayout() {
  requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  clearTimeout(nudgeTimer);
  nudgeTimer = setTimeout(() => window.dispatchEvent(new Event('resize')), 220);
}
