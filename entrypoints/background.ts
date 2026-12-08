/** Dev helper: lets the in-page probe card reload the extension after a new build. */
export default defineBackground(() => {
  browser.runtime.onMessage.addListener((msg: unknown) => {
    if ((msg as { type?: string })?.type === 'gb:reload') browser.runtime.reload();
  });
});
