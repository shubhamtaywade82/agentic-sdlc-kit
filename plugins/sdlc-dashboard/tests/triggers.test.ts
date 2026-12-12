// tests/triggers.test.ts — only a Bash command that runs the kit as a command
// word refreshes the pane. A lookalike such as `kitchen` or a file path does not.

import { describe, expect, it } from 'vitest';
import { isKitCommand } from '../src/services/triggers';

describe('isKitCommand', () => {
  it.each([
    'kit dashboard snapshot --json',
    'kit feature FEATURE-001 next',
    'cd repo && kit feature FEATURE-001 status',
    'make test; kit verify',
    '(kit next)',
  ])('recognises %j as a kit run', (command: string) => {
    expect(isKitCommand(command)).toBe(true);
  });

  it.each(['kitchen sink', 'cat kit.md', 'ls src/kit', 'echo kitten', 'npm test'])('does not treat %j as a kit run', (command: string) => {
    expect(isKitCommand(command)).toBe(false);
  });

  it('is false for a command that is not a string', () => {
    expect(isKitCommand(undefined)).toBe(false);
    expect(isKitCommand({ command: 'kit next' })).toBe(false);
  });
});
