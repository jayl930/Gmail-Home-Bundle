/*
 * Fill in a label on a whole conversation (Jay chose this over the
 * subject:"…" search, 2026-12-07).
 *
 * Gmail's label search matches single emails. When some emails of a
 * conversation lack the label (often your own replies), label:X misses
 * the conversation even though the inbox shows it with X. Gmail's label
 * menu shows X as already checked for such a conversation, and labels
 * apply to every email of a conversation, so the only way to fill it in
 * is: take the label off, then put it back. Both steps show Gmail's own
 * toast. If putting it back fails, try again; if that fails too, say so
 * and keep the subject search instead.
 */
import type { IncludedThread } from '../bundles/group';
import { go, searchHash, subjectTerm } from '../gmail-dom/nav';
import { visibleRows } from '../gmail-dom/selectors';
import { listLoading } from '../gmail-dom/watch';
import { sendPageKey } from '../probe/observe';
import { scanning } from '../state';
import { rowsIn, rowsOut, setNoteText, showNote, until, wait } from './bundleArchive';
import { dbg } from '../debug';

const checkbox = (r: HTMLElement) => r.querySelector<HTMLElement>('[role="checkbox"]');
const rowId = (r: HTMLElement) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') ?? null;

function press(el: HTMLElement) {
  for (const type of ['mousedown', 'mouseup', 'click']) el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
}

const menuItem = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')].find((e) => e.offsetParent !== null && e.getAttribute('title') === label);
const menuOpen = () => [...document.querySelectorAll('[role="menuitemcheckbox"]')].some((e) => (e as HTMLElement).offsetParent !== null);

/** Open Gmail's label menu (l) on the ticked rows and find the label in it. */
async function openMenuItem(label: string): Promise<HTMLElement | null> {
  sendPageKey('l', 'KeyL', 76, false, 'body');
  if (!(await until(menuOpen, 2000))) return null;
  let item = menuItem(label);
  if (!item) {
    // A long label list: type the name into the menu's filter box.
    const input = document.activeElement;
    if (input instanceof HTMLInputElement) {
      input.value = label;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await until(() => !!menuItem(label), 1500);
      item = menuItem(label);
    }
  }
  return item ?? null;
}

async function closeMenu() {
  if (menuOpen()) sendPageKey('Escape', 'Escape', 27, false, 'body');
  await until(() => !menuOpen(), 1000);
}

/** Set the label on the ticked rows to on or off. Gmail applies a click at once. */
async function setLabel(label: string, on: boolean): Promise<boolean> {
  const item = await openMenuItem(label);
  if (!item) {
    await closeMenu();
    return false;
  }
  const isOn = item.getAttribute('aria-checked') === 'true';
  if (isOn !== on) press(item);
  await wait(250);
  await closeMenu();
  // Read it back from a fresh menu.
  const check = await openMenuItem(label);
  const ok = check?.getAttribute('aria-checked') === (on ? 'true' : 'false');
  await closeMenu();
  return ok;
}

export async function fillLabel(label: string, threads: IncludedThread[]): Promise<boolean> {
  if (!threads.length || scanning.peek()) return false;
  scanning.value = true;
  const back = location.hash;
  let ok = false;
  let removed = false;
  try {
    await rowsOut(visibleRows());
    showNote(`Fixing the ${label.split('/').pop()} label…`, '');
    const q = `in:inbox (${threads.map((t) => subjectTerm(t.subject)).join(' OR ')})`;
    go(searchHash(q));
    const ids = new Set(threads.map((t) => t.id));
    const targets = () => visibleRows().filter((r) => ids.has(rowId(r) ?? ''));
    if (!(await until(() => !listLoading() && targets().length > 0, 6000))) return false;
    // Tick exactly these conversations.
    for (const r of visibleRows()) {
      const c = checkbox(r);
      const want = ids.has(rowId(r) ?? '');
      if (c && (c.getAttribute('aria-checked') === 'true') !== want) press(c);
    }
    await wait(200);
    if (!(await setLabel(label, false))) return false;
    removed = true;
    setNoteText(`Fixing the ${label.split('/').pop()} label…`);
    ok = await setLabel(label, true);
    if (!ok) ok = await setLabel(label, true); // once more: never leave it off
    dbg('relabel', label, threads.length, ok);
    if (!ok) showNote(`Couldn't put the ${label.split('/').pop()} label back. Please check those emails.`, '!');
    for (const r of visibleRows()) {
      const c = checkbox(r);
      if (c?.getAttribute('aria-checked') === 'true') press(c);
    }
    return ok;
  } finally {
    if (location.hash !== back) go(back);
    await until(() => !listLoading() && visibleRows().length > 0, 5000);
    if (ok || !removed) rowsIn();
    else setTimeout(rowsIn, 4000); // leave the warning up a moment
    scanning.value = false;
  }
}
