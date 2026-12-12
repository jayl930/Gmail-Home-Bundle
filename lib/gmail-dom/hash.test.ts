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

describe('inTrashOrSpam', () => {
  it('knows the Trash and Spam folders, with an open email or a page', async () => {
    const { inTrashOrSpam } = await import('./hash');
    expect(inTrashOrSpam('#trash')).toBe(true);
    expect(inTrashOrSpam(`#spam/${T}`)).toBe(true);
    expect(inTrashOrSpam('#trash/p2')).toBe(true);
    expect(inTrashOrSpam('#search/in%3Atrash+from%3Ax')).toBe(true);
    expect(inTrashOrSpam('#search/in:spam')).toBe(true);
  });
  it('leaves other lists alone', async () => {
    const { inTrashOrSpam } = await import('./hash');
    expect(inTrashOrSpam('#inbox')).toBe(false);
    expect(inTrashOrSpam(LIST)).toBe(false);
    expect(inTrashOrSpam('#label/trashcan')).toBe(false);
    expect(inTrashOrSpam('#search/subject%3Atrash')).toBe(false);
  });
});
