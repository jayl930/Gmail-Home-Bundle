/** Reading Gmail's hash: which list it shows, whether it opens a conversation. Pure, no DOM. */
const THREAD_ID = /^[A-Za-z0-9]{16,}$/;

/*
 * Gmail adds its own state after a '?': an attachment preview
 * (?projector=1&messagePartId=0.1), a compose window (?compose=new). Neither
 * changes the list. Taking them for a new list made closing an attachment
 * preview look like a navigation back to the bundle, and the bundle's row
 * snapshot was drawn over the open email (Jay, 2026-12-09).
 */
const GMAIL_STATE = /\?[A-Za-z]+=[^/]*$/;

/** Gmail's hash without its '?key=value' state (attachment preview, compose). */
export function viewHash(h = location.hash): string {
  return h.replace(GMAIL_STATE, '');
}

/** The list part of the hash, without an open thread id at the end. */
export function listHash(h = location.hash): string {
  const parts = viewHash(h).split('/');
  if (parts.length > 1 && THREAD_ID.test(parts[parts.length - 1]!)) parts.pop();
  return parts.join('/');
}

/** The hash opens a conversation (full view or the split pane). */
export function threadInHash(h = location.hash): boolean {
  return listHash(h) !== viewHash(h);
}
