/*
 * Gmail always opens on its plain inbox, while our panel shows Home as the
 * place you are (Jay, 2026-12-09: "always start on Home"). So a fresh load
 * on the inbox moves on to Home's search.
 *
 * Only the bare inbox counts: a link to an open email, a search, a label, a
 * later inbox page or a compose window is where the user asked to be, and
 * stays.
 *
 * The inbox is read once first (that is where the bundle counts come from),
 * with Gmail's list hidden meanwhile so it doesn't flash before Home.
 */
import { HOME_KEY } from '../bundles/group';
import { activeKey, bundles, inboxSeenAt } from '../state';
import { dbg } from '../debug';
import { go, searchHash } from './nav';
import { setBodyClass } from './skin';

const BOOT = 'gb-boot';
const STYLE_ID = 'gmail-bundles-boot-style';
/** Longest we keep the inbox hidden waiting to read it. */
const READ_WAIT = 2500;

/** Gmail's bare inbox: no page, no thread, no compose. */
export function isBareInbox(h: string): boolean {
  return h === '' || h === '#' || h === '#inbox';
}

export function startOnHome(): void {
  if (!isBareInbox(location.hash)) return;
  const home = bundles.peek().find((b) => b.key === HOME_KEY);
  if (!home) return;
  const hash = searchHash(home.query);
  if (!document.getElementById(STYLE_ID)) {
    const st = document.createElement('style');
    st.id = STYLE_ID;
    // Hidden, not removed: the watcher still reads the rows (they keep their size).
    st.textContent = `body.${BOOT} div[role="main"] { visibility: hidden !important; }`;
    document.head.append(st);
  }
  setBodyClass(BOOT, true);
  const t0 = Date.now();
  const seen0 = inboxSeenAt.peek();
  let tries = 0;

  const done = (why: string) => {
    setBodyClass(BOOT, false);
    dbg('start on Home:', why, `${Date.now() - t0}ms`);
  };

  const leave = () => {
    // The user went somewhere else meanwhile (opened an email, searched): stay there.
    if (!isBareInbox(location.hash)) return done('user moved');
    go(hash);
    // Gmail can finish its own inbox load after ours and put #inbox back.
    const check = () => {
      if (activeKey.peek() === HOME_KEY) return done('on Home');
      if (isBareInbox(location.hash) && ++tries <= 3) {
        go(hash);
        return setTimeout(check, 700);
      }
      done(activeKey.peek() === null ? 'user moved' : 'gave up');
    };
    setTimeout(check, 700);
    // Home's search is loading now: show the list again (Gmail blanks it meanwhile).
    setTimeout(() => setBodyClass(BOOT, false), 100);
  };

  const wait = () => {
    if (!isBareInbox(location.hash)) return done('user moved');
    if (inboxSeenAt.peek() !== seen0 || Date.now() - t0 > READ_WAIT) return leave();
    setTimeout(wait, 50);
  };
  wait();
}
