/**
 * Runs before Gmail draws anything. Gmail showed its plain list full width
 * first, and ~0.4s later our panel arrived and pushed it 192px right: a jump
 * on every load (measured 2026-12-12). So Gmail's main area stays hidden until
 * the panel has its place (gmail.content sets data-gb-ready on <html>).
 *
 * If our script never gets there (an error, the extension being reloaded),
 * the CSS shows the area by itself after a few seconds: never a blank Gmail.
 */
const READY_ATTR = 'data-gb-ready';

export default defineContentScript({
  matches: ['https://mail.google.com/*'],
  runAt: 'document_start',
  main() {
    const st = document.createElement('style');
    st.id = 'gmail-bundles-first-load';
    st.textContent = `
@keyframes gb-first-load-show { to { visibility: visible; } }
html:not([${READY_ATTR}]) div[role="main"] { visibility: hidden; animation: gb-first-load-show 0s linear 2.5s forwards; }
`;
    (document.head ?? document.documentElement).append(st);
  },
});
