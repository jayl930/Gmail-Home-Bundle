/**
 * Turns inbox rows into bundles. Pure functions, no DOM: easy to test.
 */
import { bundleQuery, NO_LABEL_QUERY, type LabelForm } from '../gmail-dom/nav';

export interface RowData {
  id: string | null;
  unread: boolean;
  important: boolean;
  senders: string[];
  labels: string[];
  labelColors: Record<string, string>;
  subject?: string;
}

export interface IncludedThread {
  id: string;
  subject: string;
}

export type BundleKind = 'home' | 'label' | 'nolabel';

export interface Bundle {
  key: string;
  kind: BundleKind;
  /** Full label path, for label bundles. */
  label?: string;
  /** Last path segment, shown large. */
  name: string;
  /** Parent path, shown small, for nested labels. */
  parent?: string;
  query: string;
  total: number;
  unread: number;
  important: number;
  senders: string[];
  color: string;
  pinned: boolean;
  /** Nothing left (per settings.countMode). Only pinned bundles are kept when done. */
  done: boolean;
}

export interface HomeSection {
  id: string;
  name: string;
  /** A Gmail search term, such as is:starred or label:"To reply". */
  query: string;
}

export interface BundleSettings {
  /** Label paths, in the order the user pinned them. */
  pinned: string[];
  /** Label paths never shown as bundles. */
  hidden: string[];
  /** What "nothing left" means. */
  countMode: 'all' | 'unread';
  showNoLabel: boolean;
  home: HomeSection[];
  /** Unused since 0.2.11 (the hyphen form is Gmail's own); kept so old saved settings load. */
  labelForms?: Record<string, LabelForm>;
  /**
   * Inbox conversations a label search misses: Gmail matches labels per
   * email, so a conversation whose newest (inbox) email lacks the label is
   * not found by in:inbox label:X. Each is added to its bundle by subject.
   */
  include?: Record<string, IncludedThread[]>;
}

export const DEFAULT_SETTINGS: BundleSettings = {
  pinned: [],
  hidden: [],
  countMode: 'all',
  showNoLabel: true,
  home: [
    { id: 'starred', name: 'Starred', query: 'is:starred' },
    { id: 'important', name: 'Important', query: 'is:important in:inbox' },
  ],
};

export const HOME_KEY = 'home';
export const NO_LABEL_KEY = 'nolabel';

/** One Gmail search that covers every Home section. */
export function homeQuery(sections: HomeSection[]): string {
  const qs = sections.map((s) => s.query.trim()).filter(Boolean);
  if (!qs.length) return 'is:starred';
  if (qs.length === 1) return qs[0]!;
  return qs.map((q) => `(${q})`).join(' OR ');
}

export function splitPath(label: string): { name: string; parent?: string } {
  const i = label.lastIndexOf('/');
  return i < 0 ? { name: label } : { name: label.slice(i + 1), parent: label.slice(0, i) };
}

function topSenders(rows: RowData[], n = 3): string[] {
  const counts = new Map<string, number>();
  for (const r of rows) for (const s of r.senders) counts.set(s, (counts.get(s) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([s]) => s);
}

function makeBundle(kind: BundleKind, key: string, rows: RowData[], s: BundleSettings, extra: Partial<Bundle>): Bundle {
  const unread = rows.filter((r) => r.unread).length;
  const left = s.countMode === 'unread' ? unread : rows.length;
  return {
    key,
    kind,
    name: key,
    query: '',
    total: rows.length,
    unread,
    important: rows.filter((r) => r.important && r.unread).length,
    senders: topSenders(rows),
    color: '',
    pinned: false,
    done: left === 0,
    ...extra,
  };
}

/**
 * Groups rows into: pinned bundles (settings order), then other label bundles
 * by most unread, then "No label". A thread with two labels counts in both.
 * Bundles with nothing left are dropped unless pinned.
 */
export function groupRows(rows: RowData[], s: BundleSettings): Bundle[] {
  const byLabel = new Map<string, RowData[]>();
  const colors = new Map<string, string>();
  const noLabel: RowData[] = [];
  for (const r of rows) {
    const labels = r.labels.filter((l) => !s.hidden.includes(l));
    if (!labels.length) noLabel.push(r);
    for (const l of labels) {
      if (!byLabel.has(l)) byLabel.set(l, []);
      byLabel.get(l)!.push(r);
      if (r.labelColors[l] && !colors.has(l)) colors.set(l, r.labelColors[l]!);
    }
  }
  for (const p of s.pinned) if (!byLabel.has(p) && !s.hidden.includes(p)) byLabel.set(p, []);

  const label = (l: string) =>
    makeBundle('label', 'label:' + l, byLabel.get(l)!, s, {
      label: l,
      ...splitPath(l),
      query: bundleQuery(l, 'hyphen', (s.include?.[l] ?? []).map((t) => t.subject)),
      color: colors.get(l) ?? '',
      pinned: s.pinned.includes(l),
    });

  const pinned = s.pinned.filter((p) => byLabel.has(p)).map(label);
  const others = [...byLabel.keys()]
    .filter((l) => !s.pinned.includes(l))
    .map(label)
    .filter((b) => !b.done)
    .sort((a, b) => b.unread - a.unread || b.total - a.total || a.name.localeCompare(b.name));

  const out = [...pinned, ...others];
  if (s.showNoLabel) {
    const nb = makeBundle('nolabel', NO_LABEL_KEY, noLabel, s, { name: 'No label', query: NO_LABEL_QUERY });
    if (!nb.done) out.push(nb);
  }
  return out;
}

export function homeBundle(s: BundleSettings, last?: { total: number; unread: number }): Bundle {
  return {
    key: HOME_KEY,
    kind: 'home',
    name: 'Home',
    query: homeQuery(s.home),
    total: last?.total ?? 0,
    unread: last?.unread ?? 0,
    important: 0,
    senders: s.home.map((h) => h.name),
    color: '',
    pinned: true,
    done: false,
  };
}

/** The next bundle after `key` that still has mail, for auto-advance. */
export function nextWithMail(list: Bundle[], key: string): Bundle | undefined {
  const i = list.findIndex((b) => b.key === key);
  const rest = [...list.slice(i + 1), ...list.slice(0, Math.max(i, 0))];
  return rest.find((b) => b.kind !== 'home' && !b.done);
}
