/**
 * Gmail's keyboard shortcuts setting. Tidings drives Gmail with its own keys
 * (x, e, #, j/k, * a...), which do nothing while the setting is off, and the
 * setting is off by default for new accounts (final QA 2026-12-12). Jay's
 * pick: a card at the bottom of the panel with a button that turns it on.
 *
 * Gmail draws its row cursor (tr.btb) only with shortcuts on, and j makes one
 * on a list that has none: if neither shows, the setting is off.
 */
import { signal } from '@preact/signals';
import { sendPageKey } from '../probe/observe';
import { visibleRows } from './selectors';
import { go } from './nav';
import { dbg } from '../debug';

/** True once we know Gmail's keyboard shortcuts are off. */
export const shortcutsOff = signal(false);

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cursorShown = () => !!document.querySelector('div[role="main"]:not(#gb-snap) tr.zA.btb');

async function until(ok: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (ok()) return true;
    await wait(100);
  }
  return ok();
}

/** Look once a list is on screen. `live()` false stops it (bundles turned off). */
export async function checkShortcuts(live: () => boolean = () => true): Promise<void> {
  if (!(await until(() => !live() || visibleRows().length > 0, 15000)) || !live()) return;
  if (await until(cursorShown, 1500)) return void (shortcutsOff.value = false);
  sendPageKey('j', 'KeyJ', 74, false, 'body');
  const on = await until(cursorShown, 600);
  dbg('shortcuts', on ? 'on' : 'off');
  if (live()) shortcutsOff.value = !on;
}

/** Gmail Settings → General → Keyboard shortcuts on (input bx_hs = 1, verified 2026-12-12), then Save. */
export async function turnOnShortcuts(): Promise<boolean> {
  go('#settings/general');
  const radio = () => document.querySelector<HTMLInputElement>('input[type="radio"][name="bx_hs"][value="1"]');
  if (!(await until(() => !!radio(), 8000))) return false;
  const r = radio()!;
  r.scrollIntoView({ block: 'center' });
  if (!r.checked) r.click();
  const save = () => document.querySelector<HTMLButtonElement>('button[guidedhelpid="save_changes_button"]');
  if (!(await until(() => !!save() && !save()!.disabled, 3000))) return r.checked;
  save()!.click();
  shortcutsOff.value = false;
  return true;
}
