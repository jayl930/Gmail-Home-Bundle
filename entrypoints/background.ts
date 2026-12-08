/**
 * Dev helper: lets the in-page probe card reload the extension after a new
 * build. Also opens the options page for the panel: Chrome's own
 * openOptionsPage reuses an open options tab, and the account and section to
 * show travel through storage (no tabs permission needed).
 */
export default defineBackground(() => {
  browser.runtime.onMessage.addListener((msg: unknown) => {
    const m = msg as { type?: string; account?: string; section?: string };
    if (m?.type === 'gb:reload') browser.runtime.reload();
    if (m?.type === 'gb:options') {
      void browser.storage.local
        .set({ optionsIntent: { account: m.account ?? null, section: m.section ?? null, at: Date.now() } })
        .then(() => browser.runtime.openOptionsPage());
    }
  });
});
