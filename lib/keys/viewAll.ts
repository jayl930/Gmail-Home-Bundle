/**
 * View all (Jay, 2026-12-12): a pinned bundle can show every conversation
 * with its label, archived ones too, as Gmail's own paged search without
 * in:inbox. The same button (or ⇧V) goes back to the inbox view.
 */
import { go, searchHash } from '../gmail-dom/nav';
import { activeKey, allKey, bundles } from '../state';
import type { Bundle } from '../bundles/group';

/** The pinned label bundle on screen (its inbox view or its View all), and which view. */
export function viewAllTarget(): { b: Bundle; all: boolean } | null {
  const all = allKey.peek();
  const key = activeKey.peek() ?? all;
  const b = key ? bundles.peek().find((x) => x.key === key) : undefined;
  if (!b || b.kind !== 'label' || !b.pinned || !b.allQuery) return null;
  return { b, all: !!all && !activeKey.peek() };
}

/** Switch the bundle on screen between its inbox view and View all. False if there is none. */
export function toggleViewAll(): boolean {
  const t = viewAllTarget();
  if (!t) return false;
  go(searchHash(t.all ? t.b.query : t.b.allQuery!));
  return true;
}
