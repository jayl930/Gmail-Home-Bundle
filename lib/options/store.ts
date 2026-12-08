/**
 * The options page's view of what the Gmail tabs store: settings are per
 * Gmail account (sync), the label log per account (local), UI prefs shared.
 * Writes go straight to storage; open Gmail tabs pick them up through their
 * storage watchers (lib/persist.ts, lib/labelLog.ts).
 */
import { signal } from '@preact/signals';
import { storage } from 'wxt/utils/storage';
import { DEFAULT_SETTINGS, type BundleSettings } from '../bundles/group';
import { DEFAULT_PREFS, type UiPrefs } from '../state';
import type { LabelChange } from '../labelLog';

export const accounts = signal<string[]>([]);
export const account = signal<string | null>(null);
export const settings = signal<BundleSettings>(DEFAULT_SETTINGS);
export const prefs = signal<UiPrefs>(DEFAULT_PREFS);
export const log = signal<LabelChange[]>([]);

const sKey = (a: string) => `sync:settings:${a}` as const;
const lKey = (a: string) => `local:labellog:${a}` as const;

/** Accounts that have settings or a log on this browser. */
export async function listAccounts(): Promise<string[]> {
  const [sync, local] = await Promise.all([browser.storage.sync.get(null), browser.storage.local.get(null)]);
  const found = new Set<string>();
  for (const k of Object.keys(sync)) if (k.startsWith('settings:')) found.add(k.slice(9));
  for (const k of Object.keys(local)) if (k.startsWith('labellog:') || k.startsWith('inbox:')) found.add(k.slice(k.indexOf(':') + 1));
  return [...found].sort();
}

let unwatch: Array<() => void> = [];

export async function selectAccount(a: string) {
  unwatch.forEach((u) => u());
  account.value = a;
  const [s, p, l] = await Promise.all([
    storage.getItem<BundleSettings>(sKey(a)),
    storage.getItem<UiPrefs>('sync:prefs'),
    storage.getItem<LabelChange[]>(lKey(a)),
  ]);
  settings.value = { ...DEFAULT_SETTINGS, ...s };
  prefs.value = { ...DEFAULT_PREFS, ...p };
  log.value = l ?? [];
  unwatch = [
    storage.watch<BundleSettings>(sKey(a), (v) => (settings.value = { ...DEFAULT_SETTINGS, ...v })),
    storage.watch<UiPrefs>('sync:prefs', (v) => (prefs.value = { ...DEFAULT_PREFS, ...v })),
    storage.watch<LabelChange[]>(lKey(a), (v) => (log.value = v ?? [])),
  ];
}

export async function init(prefer?: string | null) {
  accounts.value = await listAccounts();
  const pick = prefer && accounts.value.includes(prefer) ? prefer : accounts.value[0];
  if (pick) await selectAccount(pick);
}

export function setSettings(patch: Partial<BundleSettings>) {
  const a = account.peek();
  if (!a) return;
  settings.value = { ...settings.peek(), ...patch };
  void storage.setItem(sKey(a), settings.peek());
}

export function setPrefs(patch: Partial<UiPrefs>) {
  prefs.value = { ...prefs.peek(), ...patch };
  void storage.setItem('sync:prefs', prefs.peek());
}

export function clearLog() {
  const a = account.peek();
  if (!a) return;
  log.value = [];
  void storage.setItem(lKey(a), []);
}

export interface OptionsIntent {
  account: string | null;
  section: string | null;
  at: number;
}

/** What the panel asked to show (account, section), now and whenever it asks again. */
export function onIntent(cb: (i: OptionsIntent) => void) {
  void storage.getItem<OptionsIntent>('local:optionsIntent').then((i) => i && cb(i));
  return storage.watch<OptionsIntent>('local:optionsIntent', (i) => i && cb(i));
}
