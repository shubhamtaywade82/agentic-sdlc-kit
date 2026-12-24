// packages/contracts/src/config/global-config.test.ts
import { describe, expect, it } from 'vitest';
import { GlobalConfigSchema } from './global-config.js';

describe('GlobalConfigSchema', () => {
  it('accepts an empty configuration and an absolute stateDir', () => {
    expect(GlobalConfigSchema.safeParse({}).success).toBe(true);
    expect(GlobalConfigSchema.safeParse({ stateDir: '/var/kit-state' }).success).toBe(true);
  });

  it('rejects a relative stateDir, because it would resolve against the working directory', () => {
    const result = GlobalConfigSchema.safeParse({ stateDir: 'relative/dir' });
    expect(result.success).toBe(false);
  });

  it('rejects a non-string stateDir', () => {
    expect(GlobalConfigSchema.safeParse({ stateDir: 42 }).success).toBe(false);
  });

  it('rejects an unknown key rather than ignoring it, so a misspelt key cannot silently do nothing', () => {
    expect(GlobalConfigSchema.safeParse({ stateDir: '/x', stateDr: '/y' }).success).toBe(false);
  });

  // UEO-G1: trusted Kit config is where strictness comes from.
  it('accepts a strictness from the strictness vocabulary', () => {
    for (const strictness of ['advisory', 'enforced', 'lockdown']) {
      expect(GlobalConfigSchema.safeParse({ strictness }).success).toBe(true);
    }
  });

  it('rejects a strictness outside the vocabulary, so a typo cannot fall back to advisory', () => {
    expect(GlobalConfigSchema.safeParse({ strictness: 'relaxed' }).success).toBe(false);
    expect(GlobalConfigSchema.safeParse({ strictness: 1 }).success).toBe(false);
  });
});
