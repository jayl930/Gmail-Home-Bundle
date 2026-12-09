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
 * Spam but leaves the URL hash as it was. Gmail then keeps showing the
 * widened results for that hash until the page reloads: going to it again,
 * Gmail's own Refresh, or leaving and coming back all show Trash and Spam.
 * So remember each widened hash, and reach that search by another spelling
 * (trailing '+', a space), which Gmail runs as a new, normal search.
 */
const widened = new Set<string>();

/** The list at this hash is Gmail's Trash-and-Spam rerun of its search. */
export function listWidened(h: string = location.hash): boolean {
  return widened.has(h);
}

export function noteWidened(h: string = location.hash): void {
  widened.add(h);
}

/** The first spelling of this search that Gmail has not widened. */
export function cleanHash(hash: string): string {
  if (!widened.size || !hash.startsWith('#search/')) return hash;
  const base = hash.replace(/\++$/, '');
  for (let n = 0; n < 8; n++) {
    const h = base + '+'.repeat(n);
    if (!widened.has(h)) return h;
  }
  return hash;
}

export function go(hash: string): void {
  hash = cleanHash(hash);
  if (location.hash === hash) return;
  beforeGo?.(hash);
  location.hash = hash;
}
