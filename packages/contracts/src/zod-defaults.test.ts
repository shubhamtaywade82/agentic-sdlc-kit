// Pins how defaults behave under zod 4. zod 3 parsed a .default(value) through its schema; zod 4
// returns the default as-is. The two objects whose defaults depend on that behaviour are converted to
// .prefault(), which parses the default. These tests fail if a conversion is undone.
import { describe, expect, it } from 'vitest';
import { ImprovementConfigSchema } from './improvement/config.js';
import { ClassifiedActionSchema } from './runtime-guard/action-classification.js';

// A valid action without its scope, so the scope default is what gets exercised.
const ACTION = { category: 'file.read', impact: 'none' };

describe('zod 4 defaults that must still apply inner defaults', () => {
  it('improvement config: an absent kitFeedback block parses to capture off', () => {
    const parsed = ImprovementConfigSchema.parse({ version: 1 });
    expect(parsed.kitFeedback).toEqual({ capture: false });
  });

  it('classified action: an absent scope parses to empty paths, not undefined', () => {
    const parsed = ClassifiedActionSchema.parse(ACTION);
    expect(parsed.scope).toEqual({ paths: [] });
  });

  it('each parse gets its own default, so a caller that mutates one cannot affect the next', () => {
    const first = ClassifiedActionSchema.parse(ACTION);
    first.scope.paths.push('leaked');
    const second = ClassifiedActionSchema.parse(ACTION);
    expect(second.scope.paths).toEqual([]);
  });
});
