/**
 * First load (Jay's pick B, 2026-12-12): while Gmail runs Home's first
 * search (3s and more after a fresh load) Home's place shows a skeleton of
 * its section cards: the "Home" heading, each card with its real name and
 * soft grey bars where the rows go, pulsing gently. When Home's rows are in
 * and laid out, the list shows under it and the skeleton fades out.
 *
 * Geometry is the sectioned Home's (lib/home/view: cards inset 16px, 44px
 * heading, 40px rows, 8px under the last row, 16px between cards), and the
 * cards are those Home showed last time (section names and row counts only,
 * kept in the page's localStorage), so nothing moves when the real rows come.
 */
import { planSections } from '../home/query';
import { settings } from '../state';

const ID = 'gb-skel';
const SHAPE_KEY = 'gb-home-shape';
const FADE_MS = 200;
const TOP = 98; // header 60 + Gmail's toolbar 38, from the top of Gmail's main area
const MAX_ROWS = 6;

interface Shape {
  n: string;
  c: number;
}

/** Called when Home's sections change: their names and row counts, for the next load. */
export function rememberHomeShape(groups: { name: string; count: number }[]) {
  try {
    localStorage.setItem(SHAPE_KEY, JSON.stringify(groups.map((g) => ({ n: g.name, c: g.count }))));
  } catch {
    /* storage full or blocked: the next load uses the section list */
  }
}

function shape(): Shape[] {
  try {
    const v = JSON.parse(localStorage.getItem(SHAPE_KEY) ?? 'null');
    if (Array.isArray(v) && v.length && v.every((s) => typeof s?.n === 'string' && typeof s?.c === 'number')) return v;
  } catch {
    /* fall through */
  }
  const plan = planSections(settings.peek().home);
  return plan.length ? plan.map((s) => ({ n: s.name, c: 2 })) : [{ n: '', c: 3 }];
}

const CSS = `
.gb-skel { position: fixed; z-index: 3; pointer-events: none; overflow: hidden; transition: opacity ${FADE_MS}ms ease-out; }
.gb-skel .s-h { position: absolute; left: 26px; top: 16px; display: flex; align-items: center; gap: 12px; color: #1f1f1f;
  font: 600 20px/24px 'Google Sans Text', 'Google Sans', Roboto, Arial, sans-serif; -webkit-font-smoothing: antialiased; }
.gb-skel .s-h svg { color: #444746; }
.gb-skel .s-cards { position: absolute; left: 16px; right: 16px; top: ${TOP}px; display: flex; flex-direction: column; gap: 16px; }
.gb-skel .s-card { background: #f6f8fc; border-radius: 16px; padding-bottom: 8px; }
.gb-skel .s-name { height: 44px; line-height: 44px; padding-left: 11px; color: #1f1f1f;
  font: 500 16px/44px 'Google Sans', Roboto, Arial, sans-serif; letter-spacing: .1px; -webkit-font-smoothing: antialiased; }
.gb-skel .s-row { height: 40px; display: flex; align-items: center; gap: 24px; padding: 0 24px 0 20px; }
.gb-skel .s-bar { height: 10px; border-radius: 5px; background: #e1e5ea; animation: gb-skel-pulse 1.4s ease-in-out infinite; }
.gb-skel .s-row:nth-child(even) .s-bar { animation-delay: .15s; }
@keyframes gb-skel-pulse { 0%, 100% { opacity: .55; } 50% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .gb-skel .s-bar { animation: none; } .gb-skel { transition: none; } }
`;

const SUBJECT_W = ['46%', '38%', '52%', '34%', '44%', '40%'];

function place(el: HTMLElement) {
  const main = [...document.querySelectorAll<HTMLElement>('div[role="main"]')].find((m) => m.id !== 'gb-snap');
  if (!main) return false;
  const r = main.getBoundingClientRect();
  if (!r.width) return false;
  Object.assign(el.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${Math.max(0, innerHeight - r.top)}px` });
  return true;
}

let onResize: (() => void) | null = null;

export function showSkeleton(): void {
  if (document.getElementById(ID)) return;
  if (!document.getElementById(`${ID}-style`)) {
    const st = document.createElement('style');
    st.id = `${ID}-style`;
    st.textContent = CSS;
    document.head.append(st);
  }
  const el = document.createElement('div');
  el.id = ID;
  el.className = 'gb-skel';
  el.setAttribute('aria-hidden', 'true');
  if (!place(el)) return;
  const head = document.createElement('div');
  head.className = 's-h';
  head.innerHTML =
    '<svg viewBox="0 0 16 16" width="17" height="17"><path d="M2.5 7.2 8 2.8l5.5 4.4V13a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5z" fill="currentColor"/></svg>';
  const title = document.createElement('span');
  title.textContent = 'Home';
  head.append(title);
  const cards = document.createElement('div');
  cards.className = 's-cards';
  let k = 0;
  for (const s of shape()) {
    const card = document.createElement('div');
    card.className = 's-card';
    const name = document.createElement('div');
    name.className = 's-name';
    name.textContent = s.n;
    card.append(name);
    for (let i = 0; i < Math.max(1, Math.min(MAX_ROWS, s.c)); i++, k++) {
      const row = document.createElement('div');
      row.className = 's-row';
      for (const [w, grow] of [['18px', ''], ['150px', ''], [SUBJECT_W[k % SUBJECT_W.length]!, ''], ['', '1'], ['40px', '']] as const) {
        const b = document.createElement('div');
        if (grow) b.style.flex = '1';
        else {
          b.className = 's-bar';
          b.style.width = w;
          b.style.flex = 'none';
          if (w === '18px') Object.assign(b.style, { width: '14px', height: '14px', borderRadius: '3px' });
        }
        row.append(b);
      }
      card.append(row);
    }
    cards.append(card);
  }
  el.append(head, cards);
  document.body.append(el);
  onResize = () => place(el);
  window.addEventListener('resize', onResize);
}

/** Fade the skeleton out over the list that is now showing (or at once). */
export function hideSkeleton(fade = true): void {
  const el = document.getElementById(ID);
  if (onResize) window.removeEventListener('resize', onResize);
  onResize = null;
  if (!el) return;
  el.id = `${ID}-out`;
  if (!fade || matchMedia('(prefers-reduced-motion: reduce)').matches) return el.remove();
  el.style.transition = `opacity ${FADE_MS}ms ease-out`;
  requestAnimationFrame(() => {
    el.style.opacity = '0';
    setTimeout(() => el.remove(), FADE_MS + 50);
  });
}
