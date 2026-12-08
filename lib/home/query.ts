/**
 * Home sections from rows (2026-12-08). Home stays one Gmail search; each
 * row Gmail shows is put in the first section whose search it matches,
 * checked here against what the row itself shows (stars, label chips,
 * importance, unread). Pure functions, no DOM: easy to test.
 *
 * Only searches a row can answer are understood: label:, is:starred,
 * is:important, is:unread / is:read, in:inbox, has:attachment,
 * has:userlabels / has:nouserlabels, with -negation, OR, AND, ( ) and { }.
 * Anything else (from:, older_than:, plain words...) makes the section
 * "unknown": its rows can't be told apart, so they fall in "Other".
 */
import { hyphenLabel } from '../gmail-dom/nav';
import type { HomeSection } from '../bundles/group';

export interface RowFacts {
  starred: boolean;
  /**
   * Which star (Gmail's superstar name, as has: spells it: yellow-star,
   * red-bang, green-check...), from the star's label 'Starred with "red-bang"'.
   * Null when the row only says "Starred" (one star type in use: yellow).
   */
  star?: string | null;
  important: boolean;
  unread: boolean;
  /** Gmail shows its Inbox chip on the row (search results only). */
  inbox: boolean;
  attachment: boolean;
  /** User label paths, as on the row's chips. */
  labels: string[];
}

export type Pred = (r: RowFacts) => boolean;

type Tok = { t: '(' | ')' | 'OR' | 'AND' } | { t: 'term'; neg: boolean; v: string };

function tokenize(q: string): Tok[] | null {
  const out: Tok[] = [];
  let i = 0;
  const s = q.trim();
  while (i < s.length) {
    const c = s[i]!;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '(' || c === '{') {
      out.push({ t: '(' });
      // { a b } in Gmail means a OR b: mark it so the parser joins with OR.
      if (c === '{') out.push({ t: 'term', neg: false, v: '\u0000or' });
      i++;
      continue;
    }
    if (c === ')' || c === '}') {
      out.push({ t: ')' });
      i++;
      continue;
    }
    let neg = false;
    if (c === '-') {
      neg = true;
      i++;
    }
    let v = '';
    while (i < s.length && !/[\s(){}]/.test(s[i]!)) {
      if (s[i] === '"') {
        const end = s.indexOf('"', i + 1);
        if (end < 0) return null;
        v += s.slice(i, end + 1);
        i = end + 1;
      } else v += s[i++];
    }
    if (!v) {
      // "-(" : negated group. Not needed for Home; treat as unknown.
      return null;
    }
    if (!neg && (v === 'OR' || v === '|')) out.push({ t: 'OR' });
    else if (!neg && v === 'AND') out.push({ t: 'AND' });
    else out.push({ t: 'term', neg, v });
  }
  return out;
}

const unquote = (v: string) => v.replace(/^"(.*)"$/, '$1');

/** A single search term as a test on a row, or null when a row can't tell. */
export function termPred(raw: string): Pred | null {
  const m = raw.match(/^([a-z_]+):(.+)$/i);
  if (!m) return null; // a plain word: searches mail text
  const op = m[1]!.toLowerCase();
  const val = unquote(m[2]!).toLowerCase();
  switch (op) {
    case 'is':
      if (val === 'starred') return (r) => r.starred;
      if (val === 'unstarred') return (r) => !r.starred;
      if (val === 'important') return (r) => r.important;
      if (val === 'unread') return (r) => r.unread;
      if (val === 'read') return (r) => !r.unread;
      return null;
    case 'has':
      // A superstar: only rows showing that star (Jay's Home, 2026-12-08: red-bang
      // and yellow-bang are separate sections).
      if (/-star$|-bang$|-guillemet$|-check$|-info$|-question$/.test(val)) return (r) => r.starred && (r.star ?? 'yellow-star') === val;
      if (val === 'attachment') return (r) => r.attachment;
      if (val === 'userlabels') return (r) => r.labels.length > 0;
      if (val === 'nouserlabels') return (r) => r.labels.length === 0;
      return null;
    case 'in':
      if (val === 'inbox') return (r) => r.inbox;
      if (val === 'anywhere' || val === 'all') return () => true;
      return null;
    case 'label': {
      if (val === 'inbox') return (r) => r.inbox;
      if (val === 'starred') return (r) => r.starred;
      if (val === 'important') return (r) => r.important;
      if (val === 'unread') return (r) => r.unread;
      const want = hyphenLabel(val);
      // Gmail's label: also matches sublabels? No: only that label. Match by Gmail's own spelling.
      return (r) => r.labels.some((l) => hyphenLabel(l) === want);
    }
    default:
      return null;
  }
}

/**
 * A Gmail search as a test on a row. Null when any part needs more than the
 * row shows. Precedence as Gmail: OR binds tighter than the implicit AND.
 */
export function queryPred(q: string): Pred | null {
  const toks = tokenize(q);
  if (!toks || !toks.length) return null;
  let i = 0;
  let unknown = false;

  // and := or+ ; or := atom ('OR' atom)* ; atom := term | '(' and ')'
  const parseAnd = (): Pred => {
    const parts: Pred[] = [];
    let groupOr = false;
    while (i < toks.length && toks[i]!.t !== ')') {
      const tk = toks[i]!;
      if (tk.t === 'term' && tk.v === '\u0000or') {
        groupOr = true;
        i++;
        continue;
      }
      if (tk.t === 'AND') {
        i++;
        continue;
      }
      parts.push(parseOr());
    }
    if (groupOr) return (r) => parts.some((p) => p(r));
    return (r) => parts.every((p) => p(r));
  };
  const parseOr = (): Pred => {
    const alts = [parseAtom()];
    while (i < toks.length && toks[i]!.t === 'OR') {
      i++;
      alts.push(parseAtom());
    }
    return alts.length === 1 ? alts[0]! : (r) => alts.some((p) => p(r));
  };
  const parseAtom = (): Pred => {
    const tk = toks[i];
    if (!tk) {
      unknown = true;
      return () => false;
    }
    if (tk.t === '(') {
      i++;
      const p = parseAnd();
      if (toks[i]?.t === ')') i++;
      else unknown = true;
      return p;
    }
    if (tk.t === 'term') {
      i++;
      const p = termPred(tk.v);
      if (!p) {
        unknown = true;
        return () => false;
      }
      return tk.neg ? (r) => !p(r) : p;
    }
    // A stray OR / ) : not a search we understand.
    i++;
    unknown = true;
    return () => false;
  };

  const p = parseAnd();
  if (i < toks.length) unknown = true;
  return unknown ? null : p;
}

export interface SectionPlan {
  id: string;
  name: string;
  query: string;
  /** Null: this search needs more than a row shows. */
  pred: Pred | null;
}

export const OTHER_ID = '__other';

export function planSections(sections: HomeSection[]): SectionPlan[] {
  return sections.filter((s) => s.query.trim()).map((s) => ({ id: s.id, name: s.name, query: s.query, pred: queryPred(s.query) }));
}

/** Index of the first section a row belongs to; -1 for "Other". */
export function sectionOf(plan: SectionPlan[], r: RowFacts): number {
  for (let i = 0; i < plan.length; i++) if (plan[i]!.pred?.(r)) return i;
  return -1;
}
