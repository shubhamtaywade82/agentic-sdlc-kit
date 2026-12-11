// plugins/stop-gate/tests/stop-contract.test.ts
//
// The Stop-hook JSON rules as pure functions: block only on the exact
// documented shape, let everything else through (fail open).

import { describe, expect, it } from 'vitest';
import { LET_IT_STOP, KIT_STOP_GATE_ARGV, parseStopHookOutput } from '../policies/stop-contract';

describe('parseStopHookOutput', () => {
  it('blocks on the documented decision shape', () => {
    const d = parseStopHookOutput('{"decision":"block","reason":"tests failing"}\n', 0);
    expect(d).toEqual({ block: true, reason: 'tests failing' });
  });

  it('lets it stop on empty output (passed, skipped, or nothing configured)', () => {
    expect(parseStopHookOutput('', 0)).toEqual(LET_IT_STOP);
  });

  it('lets it stop on any non-zero exit (kit missing, engine error)', () => {
    expect(parseStopHookOutput('{"decision":"block","reason":"x"}', 1)).toEqual(LET_IT_STOP);
    expect(parseStopHookOutput('boom', 127)).toEqual(LET_IT_STOP);
    expect(parseStopHookOutput('{"decision":"block"}', null)).toEqual(LET_IT_STOP);
  });

  it('ignores prose stdout on Stop (contract: plain text is not read)', () => {
    expect(parseStopHookOutput('kit stop-gate: PASSED', 0)).toEqual(LET_IT_STOP);
  });

  it('never blocks on a non-"block" decision value', () => {
    expect(parseStopHookOutput('{"decision":"approve"}', 0)).toEqual(LET_IT_STOP);
    expect(parseStopHookOutput('{"decision":1}', 0)).toEqual(LET_IT_STOP);
  });

  it('substitutes an honest reason when block carries none', () => {
    const d = parseStopHookOutput('{"decision":"block"}', 0);
    expect(d.block).toBe(true);
    expect(d.reason.length).toBeGreaterThan(0);
  });

  it('exposes the argv the hook must run', () => {
    expect(KIT_STOP_GATE_ARGV).toEqual(['stop-gate', '--stop-hook']);
  });
});
