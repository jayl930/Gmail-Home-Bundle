/**
 * Open Gmail's own New Message window.
 *
 * Our panel hides Gmail's left nav, but its Compose button stays in the page
 * (visibility hidden). Gmail acts on mousedown/mouseup, so send the full
 * click. Verified on real Gmail 2026-12-08: this opens the native compose
 * window and adds ?compose=new to the URL.
 */
import { SEL } from './selectors';

export function openCompose(): void {
  const btn = SEL.compose.map((s) => document.querySelector<HTMLElement>(s)).find(Boolean);
  if (btn) {
    for (const type of ['mousedown', 'mouseup', 'click'] as const) {
      btn.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
    }
    return;
  }
  // Fallback: Gmail opens a compose window for this URL on any view.
  const hash = location.hash.split('?')[0] || '#inbox';
  location.hash = `${hash}?compose=new`;
}
