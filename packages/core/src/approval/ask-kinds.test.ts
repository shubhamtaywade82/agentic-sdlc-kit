import { describe, expect, it } from 'vitest';
import { askKindOf } from './ask-kinds.js';

describe('askKindOf', () => {
  it.each([
    'accept-changes',
    'approve-red-exception',
    'review-waive',
    'elicit-exempt',
    'lesson:encode',
    'tune:apply',
    'tune:keep',
  ])('%s is a plain approval', (operation) => {
    expect(askKindOf(operation)).toBe('approval');
  });

  it('a clarification question is a choice the user makes', () => {
    expect(askKindOf('elicit')).toBe('choice');
  });

  it.each(['verdict-key-rotate', 'bootstrap', 'config-init', 'mod-profile', 'approvals-add'])(
    '%s stays with the owner of the account',
    (operation) => {
      expect(askKindOf(operation)).toBe('owner-only');
    },
  );

  it.each(['', 'deploy', 'something-new', '__proto__', 'toString', 'constructor'])(
    'fails toward asking for %j',
    (operation) => {
      expect(askKindOf(operation)).toBe('choice');
    },
  );
});
