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
 * with Gmail's list hidden meanwhile so it doesn't flash before Home. It
 * stays hidden until Home's own rows are in and laid out (Gmail's first
 * search after a load takes seconds, and the inbox stays on screen till then),
 * with a skeleton of Home's cards in its place (lib/gmail-dom/skeleton).
 */
import { HOME_KEY } from '../bundles/group';
import { activeKey, bundles, inboxSeenAt } from '../state';
import { dbg } from '../debug';
import { go, searchHash } from './nav';
import { setBodyClass } from './skin';
import { listLoading, slowNextList } from './watch';
import { visibleRows } from './selectors';
import { homeActive, homeSectionsOn } from '../home/view';
import { hideSkeleton, showSkeleton } from './skeleton';

const BOOT = 'gb-boot';
const STYLE_ID = 'gmail-bundles-boot-style';
/** Longest we keep the inbox hidden waiting to read it. */
const READ_WAIT = 2500;
/** Longest Gmail's first Home search may take before we show whatever is there. */
const HOME_WAIT = 10000;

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
  // Home's place meanwhile: a skeleton of its cards (Jay's pick B, 2026-12-12).
  if (homeSectionsOn()) showSkeleton();
  const t0 = Date.now();
  const seen0 = inboxSeenAt.peek();
  let tries = 0;

  const done = (why: string) => {
    setBodyClass(BOOT, false);
    hideSkeleton();
    dbg('start on Home:', why, `${Date.now() - t0}ms`);
  };

  const leave = () => {
    // The user went somewhere else meanwhile (opened an email, searched): stay there.
    if (!isBareInbox(location.hash)) return done('user moved');
    slowNextList(HOME_WAIT);
    go(hash);
    // Gmail can finish its own inbox load after ours and put #inbox back.
    const check = () => {
      if (activeKey.peek() === HOME_KEY) return dbg('start on Home: on Home', `${Date.now() - t0}ms`);
      if (isBareInbox(location.hash) && ++tries <= 3) {
        slowNextList(HOME_WAIT);
        go(hash);
        return setTimeout(check, 700);
      }
      done(activeKey.peek() === null ? 'user moved' : 'gave up');
    };
    setTimeout(check, 700);
    // Keep the list hidden until Home's own rows are in and laid out: on a
    // fresh load Gmail keeps the inbox on screen for seconds meanwhile.
    const t1 = Date.now();
    const reveal = () => {
      if (!document.body.classList.contains(BOOT)) return;
      const onHome = activeKey.peek() === HOME_KEY;
      const rows = visibleRows().length > 0;
      const shown = homeSectionsOn() ? homeActive() : rows;
      const ready = onHome && !listLoading() && (shown || (!rows && noResults()));
      // Gmail's own hash for Home's search can lag a moment behind ours.
      if (!onHome && !isBareInbox(location.hash) && Date.now() - t1 > 1000) return done('user moved');
      if (ready || Date.now() - t1 > HOME_WAIT) {
        setBodyClass(BOOT, false);
        hideSkeleton();
        dbg('start on Home: shown', `${Date.now() - t0}ms`);
        return;
      }
      setTimeout(reveal, 30);
    };
    reveal();
  };

  const wait = () => {
    if (!isBareInbox(location.hash)) return done('user moved');
    if (inboxSeenAt.peek() !== seen0 || Date.now() - t0 > READ_WAIT) return leave();
    setTimeout(wait, 50);
  };
  wait();
}

/** Gmail's "No messages matched your search." cell (td.TC). */
function noResults(): boolean {
  return [...document.querySelectorAll<HTMLElement>('div[role="main"] td.TC')].some((td) => td.offsetParent !== null && !!td.textContent?.trim());
}
