/*
 * Label corrections log (Jay, 2026-12-07). Whenever the user changes a
 * conversation's labels in Gmail (label menu, Move to, chips on an open
 * email), record the mail, its labels before and after. Later this is the
 * material for improving the labelling rules with AI, so Jay never has to
 * write it down by hand.
 *
 * How: Gmail redraws a row's label chips (and an open email's header
 * chips) the moment labels change, and Undo puts them back. So compare the
 * chips we see with what we last saw for that conversation. Changes to the
 * same conversation within a few minutes merge into one entry (remove A,
 * add B = one "A → B"); one that ends where it started (Undo) is dropped.
 * The extension's own label fix (take off, put back) is not logged.
 */
import { signal } from '@preact/signals';
import { quiet } from './persist';
import { storage } from 'wxt/utils/storage';
import { inboxRows, prefs, scanning } from './state';
import { accountIndex } from './gmail-dom/nav';

export interface LabelChange {
  /** When the change was first seen (ISO). */
  at: string;
  /** When the last part of it was seen (ISO). */
  updated: string;
  thread: string;
  subject: string;
  from: string;
  before: string[];
  after: string[];
  added: string[];
  removed: string[];
  link: string;
  /** live: changed while on screen here; later: found changed since the last visit (phone, filter, other tab). */
  seen: 'live' | 'later';
}

export const labelLog = signal<LabelChange[]>([]);

const MERGE_MS = 5 * 60 * 1000;
/** Default cap on entries; the options page can change it (prefs.logMax). */
export const LOG_MAX = 3000;
const known = new Map<string, string[]>();
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const sorted = (l: string[]) => [...new Set(l)].sort();

/*
 * Two places show a conversation's labels: its list row and, when it is
 * open, the email's header. They do not always show the same chips, and in
 * split view both are on screen at once. Comparing one with the other made
 * an entry appear and vanish on every redraw (the log flipped 10, 11, 10…,
 * 2026-12-09). So each place is only compared with itself, and while the
 * email is open its header speaks for it: the row just keeps its baseline.
 */
export type LabelSource = 'row' | 'open';
const keyOf = (src: LabelSource, id: string) => `${src}:${id}`;

/** What this place last showed of the conversation's labels (rows fall back to the inbox snapshot). */
function baseline(src: LabelSource, id: string): string[] | null {
  const k = known.get(keyOf(src, id));
  if (k) return k;
  if (src === 'open') return null;
  const r = inboxRows.peek().find((x) => x.id === id);
  return r ? sorted(r.labels) : null;
}

export interface SeenThread {
  id: string;
  labels: string[];
  subject: string;
  from: string;
  legacyId: string | null;
}

/**
 * Call with every conversation whose labels are on screen, saying where
 * they were read. quiet: only note them as the baseline (the row of the
 * email that is open).
 */
export function sawLabels(t: SeenThread, src: LabelSource = 'row', quiet = false) {
  const now = sorted(t.labels);
  const live = known.has(keyOf(src, t.id));
  const before = baseline(src, t.id);
  known.set(keyOf(src, t.id), now);
  if (quiet || !before || same(before, now) || scanning.peek() || prefs.peek().logOn === false) return;
  record(t, before, now, live ? 'live' : 'later');
}

function record(t: SeenThread, before: string[], after: string[], seen: LabelChange['seen']) {
  const log = labelLog.peek();
  const nowMs = Date.now();
  const i = log.findIndex((e) => e.thread === t.id && nowMs - Date.parse(e.updated) < MERGE_MS);
  const orig = i >= 0 ? log[i]!.before : before;
  const rest = i >= 0 ? log.filter((_, j) => j !== i) : log;
  if (same(orig, after)) {
    labelLog.value = rest; // back where it started (Undo)
    return;
  }
  const entry: LabelChange = {
    at: i >= 0 ? log[i]!.at : new Date(nowMs).toISOString(),
    updated: new Date(nowMs).toISOString(),
    thread: t.id,
    subject: t.subject || (i >= 0 ? log[i]!.subject : ''),
    from: t.from || (i >= 0 ? log[i]!.from : ''),
    before: orig,
    after,
    added: after.filter((l) => !orig.includes(l)),
    removed: orig.filter((l) => !after.includes(l)),
    seen: i >= 0 && log[i]!.seen === 'live' ? 'live' : seen,
    link: t.legacyId ? `https://mail.google.com/mail/u/${accountIndex()}/#all/${t.legacyId}` : '',
  };
  labelLog.value = [entry, ...rest].slice(0, prefs.peek().logMax ?? LOG_MAX);
}

export function clearLabelLog() {
  labelLog.value = [];
}

export async function persistLabelLog(account: string) {
  const item = storage.defineItem<LabelChange[]>(`local:labellog:${account}`, { fallback: [] });
  labelLog.value = await item.getValue();
  let first = true;
  labelLog.subscribe((v) => {
    if (first) return void (first = false);
    quiet(item.setValue(v));
  });
  item.watch((v) => {
    if (v && JSON.stringify(v) !== JSON.stringify(labelLog.peek())) labelLog.value = v;
  });
}

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function labelLogCsv(log = labelLog.peek()): string {
  const head = ['date', 'from', 'subject', 'before', 'after', 'added', 'removed', 'seen', 'link'];
  const rows = log.map((e) => [e.at, e.from, e.subject, e.before.join('; '), e.after.join('; '), e.added.join('; '), e.removed.join('; '), e.seen, e.link]);
  return '﻿' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
}

export function labelLogJson(log = labelLog.peek()): string {
  return JSON.stringify(log, null, 2);
}

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
