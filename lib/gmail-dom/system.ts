/**
 * Gmail's own folder names in the user's language (QA 2026-12-12: the
 * extension only knew the English "Inbox", "Starred"...). The sidebar links
 * (a.J-Ke, href ending #inbox, #starred..., verified 2026-12-12) carry the
 * name Gmail also writes on row chips, whatever the language.
 */
const HASH: Record<string, string> = { Inbox: 'inbox', Starred: 'starred', Important: 'imp', Sent: 'sent', Drafts: 'drafts', Spam: 'spam', Trash: 'trash' };
const found = new Map<string, string>();
// A folder the sidebar doesn't show (under "More"): look again now and then, not on every chip.
const missedAt = new Map<string, number>();

/** The sidebar link for one of Gmail's folders. */
export function navLink(en: keyof typeof HASH | string): HTMLAnchorElement | null {
  const h = HASH[en];
  if (!h) return null;
  return document.querySelector<HTMLAnchorElement>(`a.J-Ke[href$="#${h}"]`);
}

/** Gmail's name for `en` ("Inbox") in the page's language; the English name until the sidebar is read. */
export function localName(en: string): string {
  const known = found.get(en);
  if (known) return known;
  if (Date.now() - (missedAt.get(en) ?? -1e9) < 5000) return en;
  const t = navLink(en)?.textContent?.trim();
  if (t) found.set(en, t);
  else missedAt.set(en, Date.now());
  return t || en;
}

/** A chip that is one of Gmail's folders, not a user label, in English or the page's language. */
export function isSystemName(n: string): boolean {
  for (const en of Object.keys(HASH)) if (n === en || n === localName(en)) return true;
  return false;
}

export const isInboxName = (n: string) => n === 'Inbox' || n === localName('Inbox');

/** CSS attribute value, quoted. */
export const cssString = (s: string) => `"${s.replace(/["\\]/g, '\\$&')}"`;
