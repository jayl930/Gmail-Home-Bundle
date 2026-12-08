/** Gmail navigation by URL hash. Each /mail/u/N tab is its own account. */

export function accountIndex(loc: Location = location): number {
  const m = loc.pathname.match(/\/mail\/u\/(\d+)/);
  return m ? Number(m[1]) : 0;
}

/** Label name as Gmail's search operator spells it: lowercase, separators as hyphens. */
export function hyphenLabel(name: string): string {
  return name
    .toLowerCase()
    .replace(/[\s/&()"'{}[\]<>,;:!?#$%^*+=|\\~`@]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export type LabelForm = 'quoted' | 'hyphen';

export function labelTerm(name: string, form: LabelForm = 'hyphen'): string {
  return form === 'quoted' ? `label:"${name.replace(/"/g, '')}"` : `label:${hyphenLabel(name)}`;
}

/** Hash for a Gmail search, encoded the way Gmail writes it (spaces as +). */
export function searchHash(query: string): string {
  return '#search/' + encodeURIComponent(query).replace(/%20/g, '+');
}

/**
 * Hyphen form is how Gmail itself writes label searches; the quoted form
 * returned nothing for nested labels with spaces on real Gmail (2026-12-06).
 */
export function bundleQuery(label: string, form: LabelForm = 'hyphen', subjects: string[] = []): string {
  const term = labelTerm(label, form);
  if (!subjects.length) return `in:inbox ${term}`;
  return `in:inbox (${[term, ...subjects.map(subjectTerm)].join(' OR ')})`;
}

/** subject:"…" for a conversation subject; quotes inside are dropped. */
export function subjectTerm(subject: string): string {
  return `subject:"${subject.replace(/"/g, ' ').replace(/\s+/g, ' ').trim()}"`;
}

/** Inbox mail with no user label. Gmail has has:nouserlabels. */
export const NO_LABEL_QUERY = 'in:inbox has:nouserlabels';

let beforeGo: ((hash: string) => void) | null = null;
/** Lets the watcher note what is on screen before we navigate away from it. */
export function setBeforeGo(fn: ((hash: string) => void) | null) {
  beforeGo = fn;
}

/*
 * Gmail's "Some messages in Trash or Spam match your search. View messages"
 * (td.TC span.ahf, verified 2026-12-08) reruns the search WITH Trash and
 * Spam but leaves the URL hash as it was. Going to the same hash then does
 * nothing, and Gmail's own Refresh keeps the widened results, so the view
 * looked stuck. Remember which list was widened; it ends at the next hash
 * change.
 */
let widenedList: string | null = null;

/** The list on screen is Gmail's Trash-and-Spam rerun of its search. */
export function listWidened(h: string = location.hash): boolean {
  return widenedList !== null && widenedList === h.replace(/\+$/, '');
}

export function noteWidened(h: string = location.hash): void {
  widenedList = h.replace(/\+$/, '');
}

export function clearWidened(): void {
  widenedList = null;
}

/**
 * The same search, spelled differently (a trailing space, '+'). Gmail treats
 * it as a new search and runs it normally, without Trash and Spam
 * (verified live 2026-12-08).
 */
export function respell(hash: string): string {
  return hash.endsWith('+') ? hash.replace(/\++$/, '') : hash + '+';
}

export function go(hash: string): void {
  if (location.hash === hash || location.hash === respell(hash)) {
    if (!listWidened()) return;
    hash = respell(location.hash);
  }
  widenedList = null;
  beforeGo?.(hash);
  location.hash = hash;
}
