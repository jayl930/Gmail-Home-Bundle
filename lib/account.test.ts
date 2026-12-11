import { describe, expect, it } from 'vitest';
import { accountFromTitle } from './account';

describe('accountFromTitle', () => {
  it('reads the address from a list title', () => {
    expect(accountFromTitle('Inbox (3) - Me@Example.com - Gmail')).toBe('me@example.com');
  });
  it('skips addresses in an open email subject', () => {
    expect(accountFromTitle('Fwd: note from bob@other.org - me@example.com - Example Mail')).toBe('me@example.com');
  });
  it('has none before Gmail sets the title', () => {
    expect(accountFromTitle('Gmail')).toBeNull();
  });
});
