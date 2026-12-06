/**
 * Settings sync across the user's browsers, keyed per Gmail account; the
 * last-seen inbox snapshot stays on this machine so the panel paints at once.
 */
import { storage } from 'wxt/utils/storage';
import { effect } from '@preact/signals';
import { DEFAULT_SETTINGS, type BundleSettings, type RowData } from './bundles/group';
import { DEFAULT_PREFS, inboxRows, inboxSeenAt, prefs, settings, type UiPrefs } from './state';
import { accountIndex } from './gmail-dom/nav';

/** The signed-in address, from Gmail's tab title ("Inbox (3) - me@x.com - Gmail"). */
export function accountKey(): string {
  const m = document.title.match(/[^\s()<>]+@[^\s()<>]+\.[a-z]{2,}/i);
  return (m?.[0] ?? `u${accountIndex()}`).toLowerCase();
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
    void sItem.setValue(sv);
    void pItem.setValue(pv);
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  effect(() => {
    const rows = inboxRows.value;
    const at = inboxSeenAt.value;
    clearTimeout(timer);
    if (at) timer = setTimeout(() => void rItem.setValue({ at, rows }), 1000);
  });

  // Another tab or browser changed settings.
  sItem.watch((v) => v && (settings.value = { ...DEFAULT_SETTINGS, ...v }));
  pItem.watch((v) => v && (prefs.value = { ...DEFAULT_PREFS, ...v }));
}
