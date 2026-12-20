// packages/contracts/src/control-plane/completion-gate-mode.test.ts
//
// D5 (Nemesis, Dec 20): the completion gate's enforce/warn mode comes from
// trusted Kit config; a task may only tighten it; a repo's own config can
// never loosen it; a Kit-bound completion with Kit unreachable is refused
// in every mode. Warn never lets a refusal through: it refuses exactly what
// enforce refuses and only changes how the refusal is reported (Dec 20).

import { describe, expect, it } from 'vitest';
import { applyCompletionGateMode, resolveCompletionGateMode } from './completion-gate-mode.js';
import { COMPLETION_VERDICT_REFUSALS, type CompletionVerdictCheck } from './completion-verdict-verify.js';

describe('resolveCompletionGateMode', () => {
  it('defaults to enforce when Kit config sets nothing', () => {
    expect(resolveCompletionGateMode({})).toEqual({ mode: 'enforce', source: 'default', ignored: [] });
  });

  it('takes the mode from trusted Kit config', () => {
    expect(resolveCompletionGateMode({ kit: 'warn' })).toEqual({ mode: 'warn', source: 'kit', ignored: [] });
    expect(resolveCompletionGateMode({ kit: 'enforce' })).toEqual({ mode: 'enforce', source: 'kit', ignored: [] });
  });

  it('fails closed on an invalid Kit config value', () => {
    const r = resolveCompletionGateMode({ kit: 'off' });
    expect(r.mode).toBe('enforce');
    expect(r.source).toBe('default');
    expect(r.ignored).toEqual([{ source: 'kit', requested: 'off', why: 'invalid' }]);
  });

  it('lets a task tighten warn to enforce', () => {
    expect(resolveCompletionGateMode({ kit: 'warn', task: 'enforce' })).toEqual({
      mode: 'enforce',
      source: 'task',
      ignored: [],
    });
  });

  it('ignores a task asking to loosen enforce to warn', () => {
    expect(resolveCompletionGateMode({ kit: 'enforce', task: 'warn' })).toEqual({
      mode: 'enforce',
      source: 'kit',
      ignored: [{ source: 'task', requested: 'warn', why: 'cannot_loosen' }],
    });
  });

  it('ignores repo config asking for warn, with or without Kit config', () => {
    expect(resolveCompletionGateMode({ repo: 'warn' })).toEqual({
      mode: 'enforce',
      source: 'default',
      ignored: [{ source: 'repo', requested: 'warn', why: 'cannot_loosen' }],
    });
    expect(resolveCompletionGateMode({ kit: 'enforce', repo: 'warn' }).mode).toBe('enforce');
  });

  it('lets repo config tighten but never loosen', () => {
    expect(resolveCompletionGateMode({ kit: 'warn', repo: 'enforce' }).mode).toBe('enforce');
  });

  it('records an invalid task or repo value and keeps the stricter mode', () => {
    const r = resolveCompletionGateMode({ kit: 'warn', task: 42, repo: '' });
    expect(r.mode).toBe('warn');
    expect(r.ignored).toEqual([
      { source: 'task', requested: '42', why: 'invalid' },
      { source: 'repo', requested: '', why: 'invalid' },
    ]);
  });
});

const refused = (reason: string): CompletionVerdictCheck =>
  ({ ok: false, reason, detail: 'x' }) as CompletionVerdictCheck;

describe('applyCompletionGateMode', () => {
  it('allows a verified verdict in both modes', () => {
    const okCheck = { ok: true, claims: {} } as unknown as CompletionVerdictCheck;
    expect(applyCompletionGateMode(okCheck, 'enforce')).toEqual({ allowed: true, warned: false, reason: 'ok' });
    expect(applyCompletionGateMode(okCheck, 'warn')).toEqual({ allowed: true, warned: false, reason: 'ok' });
  });

  it('refuses any failed check in enforce mode', () => {
    expect(applyCompletionGateMode(refused('bad_signature'), 'enforce')).toEqual({
      allowed: false,
      warned: false,
      reason: 'bad_signature',
    });
  });

  // B1 (review of #380) and Nemesis's choice, Dec 20: warn refuses everything enforce refuses;
  // it only marks the refusal as reported under warn. Failed or stale verification never passes.
  for (const reason of ['stale_code_state', 'bad_signature', 'kit_rejected_completion', 'kit_unreachable']) {
    it(`refuses ${reason} in warn mode`, () => {
      expect(applyCompletionGateMode(refused(reason), 'warn')).toEqual({ allowed: false, warned: true, reason });
    });
  }

  it('refuses every verdict refusal in warn mode, exactly as enforce does', () => {
    for (const reason of COMPLETION_VERDICT_REFUSALS) {
      expect(applyCompletionGateMode(refused(reason), 'warn').allowed).toBe(false);
      expect(applyCompletionGateMode(refused(reason), 'enforce').allowed).toBe(false);
    }
  });

  it('treats an unknown mode value as enforce', () => {
    expect(applyCompletionGateMode(refused('stale_code_state'), 'loose' as never).allowed).toBe(false);
  });
});
