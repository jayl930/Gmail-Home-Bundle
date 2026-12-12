/** App state as Preact signals, shared by the panel and the keyboard layer. */
import { computed, signal } from '@preact/signals';
import { DEFAULT_SETTINGS, groupRows, homeBundle, type Bundle, type BundleSettings, type RowData } from './bundles/group';

export type Zone = 'panel' | 'list' | 'reader';

export interface UiPrefs {
  width: number;
  /** User collapsed the panel by hand. */
  collapsed: boolean;
  /** Collapse to a rail while the right split shows an email. */
  autoCollapse: boolean;
  /** After a bundle is emptied, go to the next bundle with mail. */
  autoAdvance: boolean;
  /** With right split, hide the reading pane while no email is open. */
  hideEmptyPane: boolean;
  /** Mark an email read as soon as it opens in the split pane (Gmail waits ~3s). */
  markReadOnOpen?: boolean;
  /** Shortcuts turned off on the options page (ids from lib/keys/catalog). */
  keysOff?: string[];
  /** Record manual label changes. Default true. */
  logOn?: boolean;
  /** Keep at most this many label changes. Default 3000. */
  logMax?: number;
}

export const DEFAULT_PREFS: UiPrefs = { width: 264, collapsed: false, autoCollapse: true, autoAdvance: true, hideEmptyPane: true };

export const settings = signal<BundleSettings>(DEFAULT_SETTINGS);
export const prefs = signal<UiPrefs>(DEFAULT_PREFS);

/** Last inbox rows we parsed (Gmail only renders the inbox when it is on screen). */
export const inboxRows = signal<RowData[]>([]);
/** When inboxRows was last read from the page. */
export const inboxSeenAt = signal(0);
/** Gmail's inbox total ("1–50 of 234"), and its page size; null until seen or when Gmail says "many". */
/** Gmail's own unread count for the inbox (its sidebar), when it can be read. */
export const inboxUnread = signal<number | null>(null);
/** The inbox scan is flipping through pages. */
export const scanning = signal(false);
export const inboxTotal = signal<{ total: number | null; pageSize: number } | null>(null);
/** Live counts for a bundle whose search is on screen now, keyed by bundle key. */
export const liveCounts = signal<Record<string, { total: number; unread: number }>>({});

export const activeKey = signal<string | null>(null);
/** A label bundle's View all search (archived mail too) is on screen: that bundle's key. */
export const allKey = signal<string | null>(null);
/**
 * While Refresh reads the inbox pages behind a frozen copy of the list, the
 * view the user was on: the panel highlight and the header stay on it
 * (Jay's pick A, 2026-12-12: the list stays put during a refresh).
 */
export const heldView = signal<{ key: string | null; all: string | null } | null>(null);
/** The bundle the user sees: the held one during a refresh, else Gmail's. */
export const shownKey = computed(() => {
  const h = heldView.value;
  return h ? (h.key ?? h.all) : (activeKey.value ?? allKey.value);
});
/** The view on screen is a View all. */
export const shownAll = computed(() => {
  const h = heldView.value;
  return h ? !h.key && !!h.all : !activeKey.value && !!allKey.value;
});
export const zone = signal<Zone>('list');
export const readerOpen = signal(false);
export const splitView = signal(false);
export const dark = signal(false);
/** The probe pauses our key layer so it can see Gmail's own behaviour. */
export const keyLayerPaused = signal(false);
/*
 * Ask the panel to take keyboard focus. Synchronous on purpose: the key
 * after ← must already land in the panel (a deferred effect let the next ↑
 * reach Gmail's list instead).
 */
let panelFocuser: (() => void) | null = null;
export function registerPanelFocus(fn: (() => void) | null) {
  panelFocuser = fn;
}
export function focusPanel() {
  panelFocuser?.();
}

export const bundles = computed<Bundle[]>(() => {
  const live = liveCounts.value;
  const list = groupRows(inboxRows.value, settings.value).map((b) => {
    const l = live[b.key];
    if (!l) return b;
    const left = settings.value.countMode === 'unread' ? l.unread : l.total;
    return { ...b, total: l.total, unread: l.unread, done: left === 0 };
  });
  return [homeBundle(settings.value, live.home), ...list];
});

/** A bundle just archived away: the panel shows it folding out for a moment. */
export const leaving = signal<{ bundle: Bundle; index: number; at: number } | null>(null);

/** The user expanded the panel while auto-collapse wanted a rail; cleared when the email closes. */
export const railOverride = signal(false);

export const autoRail = computed(() => prefs.value.autoCollapse && splitView.value && readerOpen.value);

export const railMode = computed(() => prefs.value.collapsed || (autoRail.value && !railOverride.value));

/** Expand or collapse, whichever the user sees as the opposite of now. */
export function togglePanel() {
  if (railMode.peek()) {
    if (prefs.peek().collapsed) prefs.value = { ...prefs.peek(), collapsed: false };
    if (autoRail.peek()) railOverride.value = true;
  } else if (autoRail.peek()) {
    railOverride.value = false;
  } else {
    prefs.value = { ...prefs.peek(), collapsed: true };
  }
}

/** Make sure the panel is expanded (e.g. when the user presses ← to reach it). */
export function expandPanel() {
  if (prefs.peek().collapsed) prefs.value = { ...prefs.peek(), collapsed: false };
  if (autoRail.peek()) railOverride.value = true;
}
