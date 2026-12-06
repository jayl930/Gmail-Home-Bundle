/**
 * Runs in Gmail's own page world. Its only job is to send a keypress to Gmail
 * that looks like a real one (keyCode and which set), because events built in
 * the extension's isolated world cannot carry those fields across.
 *
 * The isolated content script asks for a key with a CustomEvent whose detail
 * is a JSON string: { key, code, keyCode, shift?, target?: 'active' | 'body' }.
 */
export default defineContentScript({
  matches: ['https://mail.google.com/*'],
  world: 'MAIN',
  runAt: 'document_idle',
  main() {
    window.addEventListener('gmail-bundles:key', (e) => {
      let req: { key: string; code: string; keyCode: number; shift?: boolean; target?: string };
      try {
        req = JSON.parse(String((e as CustomEvent).detail));
      } catch {
        return;
      }
      const target =
        req.target === 'body' ? document.body : ((document.activeElement as HTMLElement | null) ?? document.body);
      for (const type of ['keydown', 'keypress', 'keyup'] as const) {
        if (type === 'keypress' && req.key.length !== 1) continue;
        const ev = new KeyboardEvent(type, {
          key: req.key,
          code: req.code,
          shiftKey: !!req.shift,
          bubbles: true,
          cancelable: true,
          composed: true,
        });
        const kc = type === 'keypress' ? req.key.charCodeAt(0) : req.keyCode;
        Object.defineProperty(ev, 'keyCode', { get: () => kc });
        Object.defineProperty(ev, 'which', { get: () => kc });
        Object.defineProperty(ev, 'charCode', { get: () => (type === 'keypress' ? kc : 0) });
        target.dispatchEvent(ev);
      }
    });
  },
});
