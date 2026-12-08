/**
 * The options page's view of what the Gmail tabs store: settings are per
 * Gmail account (sync), the label log per account (local), UI prefs shared.
 * Writes go straight to storage; open Gmail tabs pick them up through their
 * storage watchers (lib/persist.ts, lib/labelLog.ts).
 */
import { signal } from '@preact/signals';
import { storage } from 'wxt/utils/storage';
import { DEFAULT_SETTINGS, type BundleSettings, type RowData } from '../bundles/group';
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
  void storage.setItem('local:optionsAccount', a);
  void loadKnownLabels(a);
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

/** Labels this account has shown in its inbox, with Gmail's colour for each. */
export const knownLabels = signal<Map<string, string>>(new Map());

export async function loadKnownLabels(a: string) {
  const snap = await storage.getItem<{ rows: RowData[] }>(`local:inbox:${a}`);
  const m = new Map<string, string>();
  for (const r of snap?.rows ?? []) for (const l of r.labels) if (!m.has(l) || (!m.get(l) && r.labelColors[l])) m.set(l, r.labelColors[l] ?? '');
  knownLabels.value = m;
}

/**
 * Show the account the panel opened us from (or the URL names); else the one
 * last shown here; else any we know.
 */
export async function init(prefer?: string | null) {
  accounts.value = await listAccounts();
  const intent = await storage.getItem<OptionsIntent>('local:optionsIntent');
  const last = await storage.getItem<string>('local:optionsAccount');
  const pick = [prefer, intent?.account, last, accounts.value[0]].find((a) => a && accounts.value.includes(a));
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

/** Everything a person set, as one file: this account's settings and the shared prefs. */
export function exportSettings(): string {
  const { include: _missed, labelForms: _old, ...s } = settings.peek();
  return JSON.stringify({ kind: 'gmail-bundles-settings', version: 1, settings: s, prefs: prefs.peek() }, null, 2);
}

export function importSettings(text: string): string | null {
  let data: { kind?: string; settings?: Partial<BundleSettings>; prefs?: Partial<UiPrefs> };
  try {
    data = JSON.parse(text);
  } catch {
    return 'That file is not a settings file.';
  }
  if (data?.kind !== 'gmail-bundles-settings' || typeof data.settings !== 'object') return 'That file is not a settings file.';
  const s = data.settings;
  const strs = (x: unknown) => Array.isArray(x) && x.every((y) => typeof y === 'string');
  if ((s.pinned && !strs(s.pinned)) || (s.hidden && !strs(s.hidden))) return 'That settings file is damaged.';
  setSettings({ ...DEFAULT_SETTINGS, ...s, include: settings.peek().include });
  if (data.prefs && typeof data.prefs === 'object') setPrefs({ ...DEFAULT_PREFS, ...data.prefs });
  return null;
}

export function resetSettings() {
  setSettings({ ...DEFAULT_SETTINGS, include: settings.peek().include });
  setPrefs({ ...DEFAULT_PREFS, width: prefs.peek().width, collapsed: prefs.peek().collapsed });
}
