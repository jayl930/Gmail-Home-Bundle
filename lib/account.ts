/** Which Gmail account a page belongs to. Pure, no DOM. */
export const EMAIL = /[^\s()<>]+@[^\s()<>]+\.[a-z]{2,}/gi;

/**
 * The address in Gmail's tab title: "Inbox (3) - me@x.com - Gmail". With
 * an email open the title starts with its subject, which can hold other
 * addresses, so take the last one (QA 2026-12-11).
 */
export function accountFromTitle(title: string): string | null {
  const all = title.match(EMAIL);
  return all?.length ? all[all.length - 1]!.toLowerCase() : null;
}
