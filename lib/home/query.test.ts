import { describe, expect, it } from 'vitest';
import { planSections, queryPred, sectionOf, type RowFacts } from './query';

const row = (p: Partial<RowFacts> = {}): RowFacts => ({ starred: false, important: false, unread: false, inbox: false, attachment: false, labels: [], ...p });

describe('queryPred', () => {
  it('reads row-checkable terms', () => {
    expect(queryPred('is:starred')!(row({ starred: true }))).toBe(true);
    expect(queryPred('is:starred')!(row())).toBe(false);
    expect(queryPred('is:important in:inbox')!(row({ important: true, inbox: true }))).toBe(true);
    expect(queryPred('is:important in:inbox')!(row({ important: true }))).toBe(false);
    expect(queryPred('-is:read')!(row({ unread: true }))).toBe(true);
  });
  it('matches labels in Gmail spellings', () => {
    const r = row({ labels: ['Projects/To reply'] });
    expect(queryPred('label:projects-to-reply')!(r)).toBe(true);
    expect(queryPred('label:"Projects/To reply"')!(r)).toBe(true);
    expect(queryPred('label:projects')!(r)).toBe(false);
  });
  it('handles OR, groups and braces', () => {
    const p = queryPred('(is:starred) OR (is:important in:inbox)')!;
    expect(p(row({ starred: true }))).toBe(true);
    expect(p(row({ important: true, inbox: true }))).toBe(true);
    expect(p(row({ important: true }))).toBe(false);
    const b = queryPred('{label:a label:b} is:unread')!;
    expect(b(row({ labels: ['b'], unread: true }))).toBe(true);
    expect(b(row({ labels: ['b'] }))).toBe(false);
  });
  it('gives up on what a row cannot show', () => {
    expect(queryPred('from:boss@example.com')).toBeNull();
    expect(queryPred('older_than:3d is:starred')).toBeNull();
    expect(queryPred('invoice')).toBeNull();
    expect(queryPred('')).toBeNull();
  });
});

describe('sectionOf', () => {
  const plan = planSections([
    { id: 'a', name: 'To reply', query: 'label:to-reply' },
    { id: 'b', name: 'Starred', query: 'is:starred' },
    { id: 'c', name: 'Boss', query: 'from:boss' },
  ]);
  it('puts a row in the first section it matches', () => {
    expect(sectionOf(plan, row({ labels: ['To reply'], starred: true }))).toBe(0);
    expect(sectionOf(plan, row({ starred: true }))).toBe(1);
  });
  it('sends rows no section can claim to Other', () => {
    expect(sectionOf(plan, row())).toBe(-1);
    expect(plan[2]!.pred).toBeNull();
  });
});

describe('superstars', () => {
  it('tells the stars apart', () => {
    const plan = planSections([
      { id: 'a', name: 'Starred', query: 'has:red-bang' },
      { id: 'b', name: 'To do', query: 'has:yellow-bang' },
      { id: 'c', name: 'Invites', query: 'label:invites' },
    ]);
    expect(sectionOf(plan, row({ starred: true, star: 'yellow-bang' }))).toBe(1);
    expect(sectionOf(plan, row({ starred: true, star: 'red-bang' }))).toBe(0);
    expect(sectionOf(plan, row({ starred: true }))).toBe(-1);
    expect(queryPred('has:yellow-star')!(row({ starred: true }))).toBe(true);
    expect(queryPred('is:starred')!(row({ starred: true, star: 'green-check' }))).toBe(true);
  });
});
