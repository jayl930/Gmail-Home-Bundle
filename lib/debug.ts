/** Debug trace, on when the page has localStorage['gb-debug'] = '1'. */
let on: boolean | undefined;
export function dbg(...args: unknown[]) {
  if (on === undefined) {
    try {
      on = localStorage.getItem('gb-debug') === '1';
    } catch {
      on = false;
    }
  }
  if (on) console.info('[gmail-bundles] dbg', Math.round(performance.now()), ...args);
}
