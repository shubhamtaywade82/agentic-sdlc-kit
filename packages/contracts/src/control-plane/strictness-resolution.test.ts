// packages/contracts/src/control-plane/strictness-resolution.test.ts
//
// UEO-G1 (Q2, Nemesis, Dec 21: D5 extended to strictness). Trusted Kit config
// sets the strictness; with no valid Kit setting it is `enforced`, never
// `advisory`; a task or a repository may only tighten it; every request that
// was not honoured is returned so the caller can report it.

import { describe, expect, it } from 'vitest';
import { STRICTNESS_MODES } from './autonomy-vocabulary.js';
import { STRICTNESS_DEFAULT, resolveStrictness } from './strictness-resolution.js';

describe('resolveStrictness', () => {
  it('defaults to enforced, not advisory, when nothing is set', () => {
    expect(STRICTNESS_DEFAULT).toBe('enforced');
    expect(resolveStrictness({})).toEqual({ mode: 'enforced', source: 'default', ignored: [] });
  });

  it('takes any mode from trusted Kit config, advisory included', () => {
    for (const mode of STRICTNESS_MODES) {
      expect(resolveStrictness({ kit: mode })).toEqual({ mode, source: 'kit', ignored: [] });
    }
  });

  it('fails closed on an invalid Kit value', () => {
    expect(resolveStrictness({ kit: 'relaxed' })).toEqual({
      mode: 'enforced',
      source: 'default',
      ignored: [{ source: 'kit', requested: 'relaxed', why: 'invalid' }],
    });
  });

  it('ignores a repository asking to loosen the default to advisory', () => {
    expect(resolveStrictness({ repo: 'advisory' })).toEqual({
      mode: 'enforced',
      source: 'default',
      ignored: [{ source: 'repo', requested: 'advisory', why: 'cannot_loosen' }],
    });
  });

  it('ignores a repository asking to loosen a Kit lockdown', () => {
    expect(resolveStrictness({ kit: 'lockdown', repo: 'enforced' })).toEqual({
      mode: 'lockdown',
      source: 'kit',
      ignored: [{ source: 'repo', requested: 'enforced', why: 'cannot_loosen' }],
    });
  });

  it('lets a repository tighten', () => {
    expect(resolveStrictness({ repo: 'lockdown' })).toEqual({
      mode: 'lockdown',
      source: 'repo',
      ignored: [],
    });
    expect(resolveStrictness({ kit: 'advisory', repo: 'enforced' })).toEqual({
      mode: 'enforced',
      source: 'repo',
      ignored: [],
    });
  });

  it('lets a task tighten and ignores a task asking to loosen', () => {
    expect(resolveStrictness({ kit: 'advisory', task: 'lockdown' }).mode).toBe('lockdown');
    expect(resolveStrictness({ kit: 'enforced', task: 'advisory' })).toEqual({
      mode: 'enforced',
      source: 'kit',
      ignored: [{ source: 'task', requested: 'advisory', why: 'cannot_loosen' }],
    });
  });

  it('changes nothing and reports nothing when a layer repeats the current mode', () => {
    expect(resolveStrictness({ kit: 'enforced', repo: 'enforced' })).toEqual({
      mode: 'enforced',
      source: 'kit',
      ignored: [],
    });
  });

  it('ignores an invalid task or repository value without loosening', () => {
    expect(resolveStrictness({ kit: 'lockdown', repo: 42 })).toEqual({
      mode: 'lockdown',
      source: 'kit',
      ignored: [{ source: 'repo', requested: '42', why: 'invalid' }],
    });
  });

  it('cannot be loosened by a repository after a task tightened', () => {
    const r = resolveStrictness({ kit: 'advisory', task: 'lockdown', repo: 'advisory' });
    expect(r.mode).toBe('lockdown');
    expect(r.source).toBe('task');
    expect(r.ignored).toEqual([{ source: 'repo', requested: 'advisory', why: 'cannot_loosen' }]);
  });
});
