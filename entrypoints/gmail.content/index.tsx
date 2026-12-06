import { render } from 'preact';
import { ProbeCard } from '../../ui/probe/ProbeCard';
import { gmailIsDark } from '../../lib/gmail-dom/theme';
import '../../ui/probe/probe.css';

export default defineContentScript({
  matches: ['https://mail.google.com/*'],
  cssInjectionMode: 'ui',
  runAt: 'document_idle',

  async main(ctx) {
    // Gmail builds its UI after load; wait for the main area before mounting.
    await waitFor(() => document.querySelector('div[role="main"]'), 30000);

    const probe = await createShadowRootUi(ctx, {
      name: 'gmail-bundles-probe',
      position: 'inline',
      anchor: 'body',
      append: 'last',
      onMount(container, _shadow, host) {
        host.dataset.theme = gmailIsDark() ? 'dark' : 'light';
        render(<ProbeCard />, container);
        return container;
      },
      onRemove(container) {
        if (container) render(null, container);
      },
    });
    probe.mount();
  },
});

function waitFor<T>(fn: () => T | null, timeout: number): Promise<T | null> {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const tick = () => {
      const v = fn();
      if (v || Date.now() - t0 > timeout) return resolve(v);
      setTimeout(tick, 250);
    };
    tick();
  });
}
