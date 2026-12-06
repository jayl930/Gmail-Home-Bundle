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
export function bundleQuery(label: string, form: LabelForm = 'hyphen'): string {
  return `in:inbox ${labelTerm(label, form)}`;
}

/** Inbox mail with no user label. Gmail has has:nouserlabels. */
export const NO_LABEL_QUERY = 'in:inbox has:nouserlabels';

export function go(hash: string): void {
  if (location.hash !== hash) location.hash = hash;
}
