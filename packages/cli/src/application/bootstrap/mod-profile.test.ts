import { describe, expect, it } from 'vitest';
import { loadProfile } from './mod-profile.js';

describe('loadProfile', () => {
  it('loads an existing profile', () => {
    const profile = loadProfile('essential');
    expect(profile.id).toBe('essential');
    expect(profile.mods).toContain('evidence-gate');
  });

  it('throws for an unknown profile', () => {
    expect(() => loadProfile('does-not-exist')).toThrow();
  });
});
