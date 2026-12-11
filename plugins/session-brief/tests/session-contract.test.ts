// plugins/session-brief/tests/session-contract.test.ts
//
// The SessionStart-hook rules as pure functions: inject only a clean
// plain-text exit 0, cap it, refuse JSON, fail open everywhere.

import { describe, expect, it } from 'vitest';
import {
  KIT_CONTEXT_SESSION_ARGV,
  SESSION_HOOK_CHAR_CAP,
  sanitizeBrief,
  shouldInject,
} from '../policies/session-contract';

describe('shouldInject', () => {
  it('injects on exit 0 with non-empty stdout', () => {
    expect(shouldInject('kit session brief — x: …', 0)).toBe(true);
  });

  it('does not inject on empty stdout (honest nothing-to-say)', () => {
    expect(shouldInject('', 0)).toBe(false);
    expect(shouldInject('   \n', 0)).toBe(false);
  });

  it('fails open: any non-zero or missing exit means no brief', () => {
    expect(shouldInject('some text', 1)).toBe(false);
    expect(shouldInject('some text', 127)).toBe(false);
    expect(shouldInject('some text', null)).toBe(false);
  });
});

describe('sanitizeBrief', () => {
  it('passes plain text through trimmed', () => {
    expect(sanitizeBrief('kit session brief — hello\n')).toBe('kit session brief — hello');
  });

  it('refuses a JSON blob (wrong mode output must not become context)', () => {
    expect(sanitizeBrief('{"schemaVersion":1,"runs":[]}')).toBe('');
  });

  it('caps oversized output and says so', () => {
    const big = `${'x'.repeat(SESSION_HOOK_CHAR_CAP + 100)}`;
    const out = sanitizeBrief(big);
    expect(out.length).toBeLessThanOrEqual(SESSION_HOOK_CHAR_CAP + 60);
    expect(out).toContain('brief capped');
  });
});

describe('argv', () => {
  it('exposes the argv the hook must run', () => {
    expect(KIT_CONTEXT_SESSION_ARGV).toEqual(['context', '--session']);
  });
});
