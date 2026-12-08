import { describe, expect, it } from 'vitest';
import { bundleQuery, subjectTerm } from './nav';
import { respell } from './nav';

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

describe('respell (rerun a search Gmail widened to Trash and Spam)', () => {
  it('toggles one trailing +', () => {
    expect(respell('#search/is%3Astarred')).toBe('#search/is%3Astarred+');
    expect(respell('#search/is%3Astarred+')).toBe('#search/is%3Astarred');
  });
});
