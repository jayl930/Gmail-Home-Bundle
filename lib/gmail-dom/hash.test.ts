import { describe, expect, it } from 'vitest';
import { listHash, threadInHash } from './hash';

const LIST = '#search/in%3Ainbox+has%3Anouserlabels';
const T = 'FMfcgzQfBGdKvhwXqLrTzWkPsJbNcMmD';

describe('listHash', () => {
  it('drops an open thread', () => {
    expect(listHash(`${LIST}/${T}`)).toBe(LIST);
  });
  it('drops an attachment preview on an open thread', () => {
    expect(listHash(`${LIST}/${T}?projector=1&messagePartId=0.1`)).toBe(LIST);
    expect(threadInHash(`${LIST}/${T}?projector=1&messagePartId=0.1`)).toBe(true);
  });
  it('drops a compose window', () => {
    expect(listHash(`${LIST}?compose=new`)).toBe(LIST);
    expect(threadInHash(`${LIST}?compose=new`)).toBe(false);
    expect(listHash('#inbox?compose=new')).toBe('#inbox');
  });
  it('keeps a list as it is', () => {
    expect(listHash(LIST)).toBe(LIST);
    expect(listHash('#inbox/p2')).toBe('#inbox/p2');
    expect(threadInHash(LIST)).toBe(false);
  });
});
