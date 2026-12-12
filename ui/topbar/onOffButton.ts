/**
 * The bundles on/off button in Gmail's top bar, left of Support (?):
 * Jay's pick C, 2026-12-12. A round icon button like Gmail's own there:
 * filled and tinted while bundles are on, an outline while they are off.
 * It stays when bundles are off: it is how they come back.
 *
 * Plain DOM, not Preact: it sits among Gmail's own buttons, so Gmail's
 * tooltip (data-tooltip) and hover look apply to it as to theirs.
 */
import { effect } from '@preact/signals';
import { bundlesOn, setBundlesOn } from '../../lib/onoff';
import { gmailIsDark } from '../../lib/gmail-dom/theme';
import { isTypingTarget } from '../../lib/keys/controller';

const STYLE_ID = 'gmail-bundles-onoff-style';
const NS = 'http://www.w3.org/2000/svg';
/** Shift+\ flips bundles on and off (\ alone collapses the panel). */
export const ONOFF_KEY = '|';

// Three stacked sheets: Gmail's 20px icon size.
const FILLED = 'M12 3 2 8.5l10 5.5 10-5.5zm-7.9 9.3L2 13.5 12 19l10-5.5-2.1-1.2L12 16.7zm0 4L2 17.5 12 23l10-5.5-2.1-1.2L12 20.7z';
const OUTLINE = 'M12 3.5 3.5 8.2 12 13l8.5-4.8zM3.5 12.5 12 17.2l8.5-4.7M3.5 16.8 12 21.5l8.5-4.7';

function installStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = `
.gbt-onoff { flex: none; align-self: center; display: flex; align-items: center; justify-content: center; width: 40px; height: 40px; margin: 0 4px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: #444746; cursor: pointer; outline: none; transition: background-color 150ms cubic-bezier(.2,0,0,1); -webkit-tap-highlight-color: transparent; }
.gbt-onoff:hover { background: rgba(68,71,70,.08); }
.gbt-onoff:focus-visible { box-shadow: 0 0 0 2px #0b57d0; }
.gbt-onoff.gbt-on { background: #d3e3fd; color: #041e49; }
.gbt-onoff.gbt-on:hover { background: #c2d7f8; }
.gbt-onoff.gbt-dark { color: #c4c7c5; }
.gbt-onoff.gbt-dark:hover { background: rgba(227,227,227,.08); }
.gbt-onoff.gbt-dark.gbt-on { background: #004a77; color: #c2e7ff; }
.gbt-onoff.gbt-dark.gbt-on:hover { background: #0b5a8c; }
.gbt-onoff svg { display: block; width: 20px; height: 20px; pointer-events: none; }
`;
  document.head.append(st);
}

/** Gmail's Support (?) button block in the top bar: ours goes just before it. */
function anchor(): HTMLElement | null {
  const sup = document.querySelector<HTMLElement>('header [aria-label="Support"], [aria-label="Support"][role="button"]');
  // Other languages: the Support block's own class (.gb_v.bGJ, verified 2026-12-12).
  return (sup?.closest('.gb_v') as HTMLElement | null) ?? sup?.parentElement?.parentElement ?? document.querySelector<HTMLElement>('.gb_v.bGJ');
}

export function installOnOffButton(): () => void {
  installStyle();
  const btn = document.createElement('div');
  btn.className = 'gbt-onoff';
  btn.setAttribute('role', 'button');
  btn.tabIndex = 0;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  btn.append(svg);

  const flip = () => setBundlesOn(!bundlesOn.peek());
  btn.addEventListener('click', flip);
  btn.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    flip();
  });

  const paint = () => {
    const on = bundlesOn.value;
    btn.classList.toggle('gbt-on', on);
    btn.classList.toggle('gbt-dark', gmailIsDark());
    const label = on ? 'Turn off bundles' : 'Turn on bundles';
    btn.setAttribute('aria-label', label);
    btn.setAttribute('aria-pressed', String(on));
    btn.dataset.tooltip = `${label} (⇧\\)`;
    path.setAttribute('d', on ? FILLED : OUTLINE);
    path.setAttribute('fill', on ? 'currentColor' : 'none');
    path.setAttribute('stroke', on ? 'none' : 'currentColor');
    path.setAttribute('stroke-width', on ? '0' : '1.9');
  };
  const stopPaint = effect(paint);

  // Gmail builds its top bar late and may rebuild it: keep the button in place.
  const place = () => {
    const a = anchor();
    if (a && btn.nextElementSibling !== a) a.parentElement?.insertBefore(btn, a);
  };
  place();
  const poll = setInterval(() => {
    place();
    btn.classList.toggle('gbt-dark', gmailIsDark());
  }, 1500);

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== ONOFF_KEY || !e.isTrusted || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTypingTarget(e)) return;
    // Our panel's own keys (the panel is a shadow host) count too.
    e.preventDefault();
    e.stopPropagation();
    flip();
  };
  window.addEventListener('keydown', onKey, true);

  return () => {
    stopPaint();
    clearInterval(poll);
    window.removeEventListener('keydown', onKey, true);
    btn.remove();
  };
}
