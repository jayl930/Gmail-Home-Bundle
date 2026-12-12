/**
 * Settings sync across the user's browsers, keyed per Gmail account; the
 * last-seen inbox snapshot stays on this machine so the panel paints at once.
 */
import { storage } from 'wxt/utils/storage';
import { effect } from '@preact/signals';
import { DEFAULT_SETTINGS, type BundleSettings, type RowData } from './bundles/group';
import { DEFAULT_PREFS, inboxRows, inboxSeenAt, prefs, settings, type UiPrefs } from './state';
import { accountIndex } from './gmail-dom/nav';
import { EMAIL, accountFromTitle } from './account';

/** The signed-in address: Gmail's account button, else the tab title. */
export function accountKey(): string {
  // Its label is "Google Account: Name (address)" in English; other languages still hold the address.
  const btn = (document.querySelector('a[aria-label^="Google Account"]') ?? document.querySelector('header a[aria-label*="@"], a.gb_C[aria-label*="@"]'))?.getAttribute('aria-label') ?? '';
  const fromBtn = btn.match(EMAIL);
  return (fromBtn?.[fromBtn.length - 1]?.toLowerCase() ?? accountFromTitle(document.title) ?? `u${accountIndex()}`).toLowerCase();
}

/**
 * Reloading the extension leaves Gmail tabs that were already open running
 * the old script, whose storage calls then throw "Extension context
 * invalidated" (Jay saw these in the extension's error list, 2026-12-09).
 * Nothing can be saved from there any more, so drop the error quietly.
 */
export function quiet(p: Promise<unknown>): void {
  p.catch(() => {});
}

export async function loadAndPersist(account: string) {
  const sItem = storage.defineItem<BundleSettings>(`sync:settings:${account}`, { fallback: DEFAULT_SETTINGS });
  const pItem = storage.defineItem<UiPrefs>('sync:prefs', { fallback: DEFAULT_PREFS });
  const rItem = storage.defineItem<{ at: number; rows: RowData[] } | null>(`local:inbox:${account}`, { fallback: null });

  const [s, p, r] = await Promise.all([sItem.getValue(), pItem.getValue(), rItem.getValue()]);
  settings.value = { ...DEFAULT_SETTINGS, ...s };
  prefs.value = { ...DEFAULT_PREFS, ...p };
  if (r && !inboxRows.value.length) {
    inboxRows.value = r.rows;
    inboxSeenAt.value = r.at;
  }

  let first = true;
  effect(() => {
    const sv = settings.value;
    const pv = prefs.value;
    if (first) return void (first = false);
    quiet(sItem.setValue(sv));
    quiet(pItem.setValue(pv));
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  effect(() => {
    const rows = inboxRows.value;
    const at = inboxSeenAt.value;
    clearTimeout(timer);
    if (at) timer = setTimeout(() => quiet(rItem.setValue({ at, rows })), 1000);
  });

  // Another tab or browser changed settings.
  sItem.watch((v) => v && (settings.value = { ...DEFAULT_SETTINGS, ...v }));
  pItem.watch((v) => v && (prefs.value = { ...DEFAULT_PREFS, ...v }));
}
