import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, groupRows, homeQuery, nextWithMail, splitPath, type RowData } from './group';
import { bundleQuery, hyphenLabel, searchHash } from '../gmail-dom/nav';

const row = (labels: string[], o: Partial<RowData> = {}): RowData => ({
  id: Math.random().toString(36),
  unread: false,
  important: false,
  senders: ['A'],
  labels,
  labelColors: {},
  ...o,
});

describe('groupRows', () => {
  it('parent mode: one bundle per top-level label, searching all its labels, a thread counted once', () => {
    const s = { ...DEFAULT_SETTINGS, nested: 'parent' as const, showNoLabel: false };
    const b = groupRows([row(['P/a']), row(['P/a', 'P/b']), row(['Q'])], s);
    expect(b.map((x) => [x.name, x.total])).toEqual([
      ['P', 2],
      ['Q', 1],
    ]);
    expect(b[0]!.query).toBe(`in:inbox (label:p OR label:p-a OR label:p-b)`);
    expect(b[1]!.query).toBe(bundleQuery('Q'));
  });

  it('View all searches the label without in:inbox, all labels in parent mode', () => {
    const leaf = groupRows([row(['3.Projects/1. On-prem'])], { ...DEFAULT_SETTINGS, showNoLabel: false });
    expect(leaf[0]!.allQuery).toBe('label:3.projects-1.-on-prem');
    const s = { ...DEFAULT_SETTINGS, nested: 'parent' as const, showNoLabel: false };
    const parent = groupRows([row(['P/a']), row(['P/b'])], s);
    expect(parent[0]!.allQuery).toBe('(label:p OR label:p-a OR label:p-b)');
  });

  it('hideDone off keeps bundles with nothing left', () => {
    const s = { ...DEFAULT_SETTINGS, countMode: 'unread' as const, hideDone: false, showNoLabel: false };
    expect(groupRows([row(['A'])], s).map((x) => x.name)).toEqual(['A']);
    expect(groupRows([row(['A'])], { ...s, hideDone: true })).toEqual([]);
  });

  it('makes one bundle per label and counts a thread in each of its labels', () => {
    const b = groupRows([row(['Work']), row(['Work', 'GitHub']), row([])], DEFAULT_SETTINGS);
    expect(b.map((x) => [x.name, x.total])).toEqual([
      ['Work', 2],
      ['GitHub', 1],
      ['No label', 1],
    ]);
  });

  it('sorts unpinned bundles by unread, then total', () => {
    const b = groupRows(
      [row(['A']), row(['A']), row(['B'], { unread: true })],
      { ...DEFAULT_SETTINGS, showNoLabel: false },
    );
    expect(b.map((x) => x.name)).toEqual(['B', 'A']);
  });

  it('keeps pinned bundles first, in pin order, even when empty', () => {
    const s = { ...DEFAULT_SETTINGS, pinned: ['Social', 'Work'], showNoLabel: false };
    const b = groupRows([row(['Work']), row(['News'], { unread: true })], s);
    expect(b.map((x) => [x.name, x.pinned, x.done])).toEqual([
      ['Social', true, true],
      ['Work', true, false],
      ['News', false, false],
    ]);
  });

  it('hides non-pinned bundles with nothing unread in unread mode', () => {
    const s = { ...DEFAULT_SETTINGS, countMode: 'unread' as const, showNoLabel: false };
    const b = groupRows([row(['Read']), row(['New'], { unread: true })], s);
    expect(b.map((x) => x.name)).toEqual(['New']);
  });

  it('splits nested label paths and builds a quoted query', () => {
    const b = groupRows([row(['3.Clients/1. Active/Acme'])], { ...DEFAULT_SETTINGS, showNoLabel: false });
    expect(b[0]).toMatchObject({ name: 'Acme', parent: '3.Clients/1. Active', query: 'in:inbox label:3.clients-1.-active-acme' });
  });

  it('counts important only when unread, and ranks top senders', () => {
    const b = groupRows(
      [
        row(['X'], { important: true, unread: true, senders: ['Ann'] }),
        row(['X'], { important: true, senders: ['Bo'] }),
        row(['X'], { senders: ['Bo'] }),
      ],
      { ...DEFAULT_SETTINGS, showNoLabel: false },
    );
    expect(b[0]).toMatchObject({ important: 1, senders: ['Bo', 'Ann'] });
  });
});

describe('queries', () => {
  it('joins Home sections with OR', () => {
    expect(homeQuery([{ id: 'a', name: 'A', query: 'is:starred' }, { id: 'b', name: 'B', query: 'label:"To reply"' }])).toBe(
      '(is:starred) OR (label:"To reply")',
    );
  });
  it('encodes search hashes like Gmail', () => {
    expect(searchHash(bundleQuery('My Work', 'quoted'))).toBe('#search/in%3Ainbox+label%3A%22My+Work%22');
    expect(searchHash(bundleQuery('My Work'))).toBe('#search/in%3Ainbox+label%3Amy-work');
  });
  it('hyphenates label names', () => {
    expect(hyphenLabel('3.Clients/1. Active')).toBe('3.clients-1.-active');
  });
  it('splits paths', () => {
    expect(splitPath('A/B/C')).toEqual({ name: 'C', parent: 'A/B' });
  });
});

describe('nextWithMail', () => {
  it('skips done bundles and wraps around', () => {
    const b = groupRows([row(['A']), row(['B']), row(['C'])], { ...DEFAULT_SETTINGS, pinned: ['Z'], showNoLabel: false });
    // order: Z (done, pinned), A, B, C
    expect(nextWithMail(b, 'label:C')?.name).toBe('A');
    expect(nextWithMail(b, 'label:A')?.name).toBe('B');
  });
});
