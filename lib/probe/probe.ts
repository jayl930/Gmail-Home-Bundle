/**
 * Milestone 1 probe: checks on the user's real Gmail that the plan depends on.
 * It reads markup and sends navigation keys only; it never archives, labels or
 * sends anything. The report holds counts, label names and Gmail class names,
 * never subjects, senders or addresses.
 */
import { SEL, whichMatched, visibleRows, q, isVisible } from '../gmail-dom/selectors';
import { readVisibleRows } from '../gmail-dom/rows';
import { findSlot, mainAncestry } from '../gmail-dom/layout';
import { accountIndex, bundleQuery, go, NO_LABEL_QUERY, searchHash, type LabelForm } from '../gmail-dom/nav';
import {
  describe,
  diffRowClasses,
  listSignature,
  rowClassSnapshot,
  scrollers,
  scrollSnapshot,
  sendIsolatedKey,
  sendPageKey,
  sleep,
  waitForList,
} from './observe';

export interface Finding {
  step: string;
  ok: boolean | null; // null = information only
  summary: string;
  data?: unknown;
}

export type Log = (f: Finding) => void;

const redact = (s: string) => (s.includes('@') ? '[address]' : s.slice(0, 60));

async function goAndWait(hash: string) {
  const prev = listSignature();
  go(hash);
  return waitForList(hash, prev);
}

/* ---------- automatic checks ---------- */

export function checkEnvironment(log: Log) {
  log({
    step: 'Environment',
    ok: null,
    summary: `Account u/${accountIndex()}, language ${document.documentElement.lang || '?'}, window ${innerWidth}×${innerHeight}`,
    data: {
      path: location.pathname,
      hash: location.hash.slice(0, 40),
      ua: navigator.userAgent.replace(/^.*(Chrome\/[\d.]+).*$/, '$1'),
      darkScheme: matchMedia('(prefers-color-scheme: dark)').matches,
      bodyBg: getComputedStyle(document.body).backgroundColor,
      panelSlotFound: !!findSlot(),
      mainAncestry: mainAncestry(),
      title: document.title.replace(/[^\s@]+@[^\s@]+/g, '[address]'),
    },
  });
}

export async function checkInboxRows(log: Log): Promise<string[]> {
  const nav = await goAndWait('#inbox');
  const matches = Object.fromEntries(
    (Object.keys(SEL) as (keyof typeof SEL)[]).map((k) => [k, whichMatched(k)]),
  );
  const rows = readVisibleRows();
  const labelCounts: Record<string, number> = {};
  for (const r of rows) for (const l of r.labels) labelCounts[l] = (labelCounts[l] ?? 0) + 1;
  const labeled = rows.find((r) => r.labels.length);
  const chipHints = labeled
    ? [...labeled.el.querySelectorAll('[title]')].slice(0, 12).map((e) => `${describe(e)} title="${redact(e.getAttribute('title') || '')}"`)
    : [];
  const ok = rows.length > 0 && rows.every((r) => r.id) && Object.keys(labelCounts).length > 0;
  log({
    step: 'Inbox rows',
    ok,
    summary: `${rows.length} rows on screen, ${rows.filter((r) => r.unread).length} unread, ${rows.filter((r) => r.important).length} important, ${rows.filter((r) => !r.labels.length).length} without a label, ${Object.keys(labelCounts).length} labels found. Inbox loaded in ${nav.ms} ms.`,
    data: {
      matches,
      withThreadId: rows.filter((r) => r.id).length,
      withSender: rows.filter((r) => r.senders.length).length,
      withSubject: rows.filter((r) => r.subject).length,
      labelCounts,
      chipHints,
      pageInfo: redact(document.querySelector('.Dj, [aria-label*="Show more messages"]')?.textContent?.trim() || ''),
    },
  });
  return Object.keys(labelCounts);
}

function pickLabels(labels: string[]): string[] {
  const picks = new Set<string>();
  const slash = labels.find((l) => l.includes('/'));
  const space = labels.find((l) => /\s/.test(l) && l !== slash);
  const odd = labels.find((l) => /[^\w\s/-]/.test(l) && l !== slash && l !== space);
  for (const l of [slash, space, odd, labels[0]]) if (l) picks.add(l);
  return [...picks].slice(0, 4);
}

export async function checkLabelSearches(log: Log, labels: string[]) {
  const picks = pickLabels(labels);
  if (!picks.length) {
    log({ step: 'Label searches', ok: false, summary: 'No labels found in the inbox to try.' });
    return;
  }
  const results: unknown[] = [];
  let allOk = true;
  for (const label of picks) {
    for (const form of ['quoted', 'hyphen'] as LabelForm[]) {
      const query = bundleQuery(label, form);
      const hash = searchHash(query);
      const nav = await goAndWait(hash);
      const rows = readVisibleRows();
      const matching = rows.filter((r) => r.labels.some((l) => l === label || l.endsWith('/' + label.split('/').pop()))).length;
      const ok = nav.settled && rows.length > 0;
      if (form === 'quoted' && !ok) allOk = false;
      results.push({ label, form, hash, ms: nav.ms, settled: nav.settled, rows: rows.length, rowsShowingLabel: matching, searchBox: (q('search') as HTMLInputElement | null)?.value });
    }
  }
  const nl = await goAndWait(searchHash(NO_LABEL_QUERY));
  results.push({ label: '(no label)', query: NO_LABEL_QUERY, ms: nl.ms, rows: visibleRows().length });
  await goAndWait('#inbox');
  log({
    step: 'Label searches',
    ok: allOk,
    summary: `Tried ${picks.length} labels in quoted and hyphen forms. ${allOk ? 'Quoted form worked for all.' : 'Quoted form failed for some, see data.'}`,
    data: results,
  });
}

export async function checkSyntheticKeys(log: Log) {
  await goAndWait('#inbox');
  (document.activeElement as HTMLElement | null)?.blur?.();
  const trial = async (name: string, send: () => void) => {
    const before = rowClassSnapshot();
    const sb = scrollers();
    const s0 = scrollSnapshot(sb);
    send();
    await sleep(350);
    const diff = diffRowClasses(before, rowClassSnapshot());
    const s1 = scrollSnapshot(sb);
    return { name, rowClassChanges: diff, scrolled: s0.some((v, i) => v !== s1[i]), hash: location.hash.slice(0, 30), active: describe(document.activeElement) };
  };
  const out = [
    await trial('isolated j', () => sendIsolatedKey('j', 'KeyJ')),
    await trial('page j (keyCode)', () => sendPageKey('j', 'KeyJ', 74)),
    await trial('page j again', () => sendPageKey('j', 'KeyJ', 74)),
    await trial('page k (keyCode)', () => sendPageKey('k', 'KeyK', 75)),
    await trial('page ArrowDown', () => sendPageKey('ArrowDown', 'ArrowDown', 40)),
  ];
  // Undo any cursor movement, then make sure we are still on the inbox.
  sendPageKey('k', 'KeyK', 75);
  await sleep(200);
  if (location.hash !== '#inbox') await goAndWait('#inbox');
  const pageMoves = out.slice(1, 4).some((r) => r.rowClassChanges.length > 0);
  log({
    step: 'Driving Gmail’s cursor',
    ok: pageMoves,
    summary: pageMoves
      ? 'Gmail’s list cursor moves when we send j/k from the page. We can drive Gmail’s own cursor with arrow keys.'
      : 'Sent j/k did not move Gmail’s cursor. Check that Gmail keyboard shortcuts are on (Settings › General).',
    data: out,
  });
}

/* ---------- interactive checks: the user presses real keys ---------- */

export interface KeyRecord {
  key: string;
  mods: string;
  reachedWindowBubble: boolean;
  defaultPrevented: boolean;
  target: string;
  activeAfter: string;
  rowClassChanges: ReturnType<typeof diffRowClasses>;
  scrolled: boolean;
  hashBefore: string;
  hashAfter: string;
}

/**
 * Records the next `max` real key presses: whether Gmail handled them
 * (defaultPrevented, or stopped them before the window bubble phase), and
 * what changed on screen.
 */
export function watchKeys(opts: { max: number; timeout: number; onKey?: (r: KeyRecord, n: number) => void }): Promise<KeyRecord[]> {
  return new Promise((resolve) => {
    const records: KeyRecord[] = [];
    const pending = new WeakMap<Event, { bubble: boolean; prevented: boolean }>();
    const onCapture = (e: KeyboardEvent) => {
      if (!e.isTrusted || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      const state = { bubble: false, prevented: false };
      pending.set(e, state);
      const before = rowClassSnapshot();
      const sb = scrollers();
      const s0 = scrollSnapshot(sb);
      const hashBefore = location.hash.slice(0, 40);
      const target = describe(e.composedPath()[0] as Element);
      const mods = [e.ctrlKey && 'Ctrl', e.metaKey && 'Cmd', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean).join('+');
      setTimeout(() => {
        const s1 = scrollSnapshot(sb);
        const rec: KeyRecord = {
          key: e.key,
          mods,
          reachedWindowBubble: state.bubble,
          defaultPrevented: state.prevented || e.defaultPrevented,
          target,
          activeAfter: describe(document.activeElement),
          rowClassChanges: diffRowClasses(before, rowClassSnapshot()),
          scrolled: s0.some((v, i) => v !== s1[i]),
          hashBefore,
          hashAfter: location.hash.slice(0, 40),
        };
        records.push(rec);
        opts.onKey?.(rec, records.length);
        if (records.length >= opts.max) done();
      }, 300);
    };
    const onBubble = (e: KeyboardEvent) => {
      const s = pending.get(e);
      if (s) {
        s.bubble = true;
        s.prevented = e.defaultPrevented;
      }
    };
    const timer = setTimeout(() => done(), opts.timeout);
    function done() {
      clearTimeout(timer);
      window.removeEventListener('keydown', onCapture, true);
      window.removeEventListener('keydown', onBubble, false);
      resolve(records);
    }
    window.addEventListener('keydown', onCapture, true);
    window.addEventListener('keydown', onBubble, false);
  });
}

export function readerState() {
  const reader = q('reader');
  const readerOpen = !!reader && isVisible(reader);
  const rowsVisible = visibleRows().length > 0;
  return { readerOpen, split: readerOpen && rowsVisible, hash: location.hash.slice(0, 40) };
}

/** Can we put keyboard focus into the open email, and back on the list? */
export async function checkReaderFocus(log: Log) {
  const st = readerState();
  if (!st.readerOpen) {
    log({ step: 'Focus into the email', ok: null, summary: 'No email open, skipped.' });
    return;
  }
  const body = q('messageBody');
  const scroller = (body && scrollers().find((s) => s.contains(body))) || scrollers().find((s) => s.contains(q('reader')!));
  const result: Record<string, unknown> = { split: st.split, scroller: describe(scroller) };
  if (scroller) {
    const had = scroller.getAttribute('tabindex');
    if (had === null) scroller.setAttribute('tabindex', '-1');
    scroller.focus({ preventScroll: true });
    result.focusedReader = document.activeElement === scroller;
    const y0 = scroller.scrollTop;
    sendPageKey('ArrowDown', 'ArrowDown', 40);
    await sleep(250);
    result.syntheticArrowScrolled = scroller.scrollTop !== y0;
    scroller.scrollTop = y0;
    if (had === null) scroller.removeAttribute('tabindex');
  }
  log({
    step: 'Focus into the email',
    ok: !!result.focusedReader,
    summary: result.focusedReader
      ? `We can move focus into the open email${st.split ? ' in the right pane' : ''}.`
      : 'Could not focus the email’s scroll area.',
    data: result,
  });
}
