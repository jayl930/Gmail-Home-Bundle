/**
 * Every shortcut the extension adds, for the ? sheet and the options page.
 * Keys with an id can be turned off there (prefs.keysOff); the arrow keys
 * are how the panel works at all, so they stay.
 */
import { prefs } from '../state';

export type KeyId = 'collapse' | 'archiveBundle' | 'trashBundle' | 'archiveRow' | 'deleteRow' | 'pin' | 'refresh' | 'scan';

export interface KeyInfo {
  id?: KeyId;
  keys: string[];
  what: string;
  /** Longer note for the options page. */
  note?: string;
}

export const KEYS: KeyInfo[] = [
  { keys: ['←'], what: 'Bundles panel', note: 'From Gmail’s list, or back from an open email' },
  { keys: ['↑', '↓'], what: 'Next, previous' },
  { keys: ['→'], what: 'Open', note: 'A bundle, then the email under the cursor' },
  { id: 'collapse', keys: ['\\'], what: 'Collapse panel' },
  { id: 'archiveBundle', keys: ['⇧E'], what: 'Archive bundle', note: 'Every conversation in the open bundle, with Undo' },
  { id: 'trashBundle', keys: ['⇧D'], what: 'Trash bundle', note: 'Every conversation in the open bundle, with Undo' },
  { id: 'archiveRow', keys: ['e'], what: 'Archive the row under the cursor', note: 'Gmail’s e needs a ticked row; this one doesn’t' },
  { id: 'deleteRow', keys: ['#'], what: 'Delete the row under the cursor', note: 'Same, for Gmail’s #' },
  { id: 'pin', keys: ['p'], what: 'Pin', note: 'In the panel' },
  { id: 'refresh', keys: ['r'], what: 'Refresh', note: 'In the panel' },
  { id: 'scan', keys: ['⇧S'], what: 'Read whole inbox', note: 'In the panel' },
];

export function keyOn(id: KeyId): boolean {
  return !prefs.peek().keysOff?.includes(id);
}
