import { describe, expect, it } from 'vitest';
import { bundleQuery, subjectTerm } from './nav';
import { cleanHash, noteWidened } from './nav';

describe('bundleQuery', () => {
  it('uses Gmail hyphen form', () => {
    expect(bundleQuery('3.Projects/z. Archives/City')).toBe('in:inbox label:3.projects-z.-archives-city');
  });
  it('adds missed conversations by subject', () => {
    expect(bundleQuery('City', 'hyphen', ['[서울지점] 12월 "점검"'])).toBe('in:inbox (label:city OR subject:"[서울지점] 12월 점검")');
  });
  it('quotes subjects safely', () => {
    expect(subjectTerm('  a  "b"  ')).toBe('subject:"a b"');
  });
});

describe('cleanHash (reach a search Gmail widened to Trash and Spam)', () => {
  it('keeps the hash until Gmail widens it, then spells it another way', () => {
    expect(cleanHash('#search/is%3Astarred')).toBe('#search/is%3Astarred');
    noteWidened('#search/is%3Astarred');
    expect(cleanHash('#search/is%3Astarred')).toBe('#search/is%3Astarred+');
    noteWidened('#search/is%3Astarred+');
    expect(cleanHash('#search/is%3Astarred')).toBe('#search/is%3Astarred++');
    expect(cleanHash('#inbox')).toBe('#inbox');
  });
});
