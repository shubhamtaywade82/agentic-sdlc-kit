// plugins/model-router/tests/register.test.ts
//
// Behavioral tests against the MockRuntime, which mirrors the REAL host
// contract: turn.step streams (its next is an async generator; delegation
// is `yield* next(e)`); agent.spawn rewrites via next({ ...e, model }) and
// skips resumed runs (e.resume).
import { describe, expect, it } from 'vitest';
import { MockRuntime, type RegisterFn } from '@agentic-sdlc-kit/mod-sdk';
import { register } from '../hooks/register';
import { DEFAULT_POLICY } from '../policies/default-policy';
import type { RoutingPolicy } from '../policies/types';

// The plugins' register() is typed against the OFFICIAL claude-code
// declarations (vendored in .claude-plugin/types); MockRuntime.load is typed
// against mod-sdk's mirror of them. The shapes match at runtime — the names
// don't, to tsc — so bridge the nominal gap once, here.
const load =
  (rt: MockRuntime) =>
  (fn: (on: never) => void): void =>
    rt.load(fn as RegisterFn);

const APPLY_POLICY: RoutingPolicy = {
  schemaVersion: 1,
  id: 'apply',
  version: '1.0.0',
  rules: [
    {
      id: 'R-routing',
      taskType: '*',
      complexity: 'medium',
      risk: 'low',
      model: 'sonnet',
      effort: 'medium',
      verification: 'tests',
      reason: 'routine engineering',
    },
  ],
  defaultModel: 'sonnet',
  defaultEffort: 'medium',
  suggestOnly: false,
};

// The shipped default rules, applied (suggestOnly off).
const DEFAULTS_APPLY = { ...DEFAULT_POLICY, suggestOnly: false };

describe('model-router register', () => {
  it('registers handlers for turn.step and agent.spawn', () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    expect(runtime.registrationCount('turn.step')).toBe(1);
    expect(runtime.registrationCount('agent.spawn')).toBe(1);
  });

  it('forwards the stream unchanged in suggest-only mode (default)', async () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    runtime.setHostResult({ usage: { input_tokens: 10, output_tokens: 5 }, model: 'sonnet' });
    runtime.setHostChunks(['chunk-a', 'chunk-b']);
    const result = await runtime.fire('turn.step', { model: 'sonnet', effort: 'medium' });
    // The stream went through: chunks forwarded, result preserved.
    expect(result.forwarded).toBe(true);
    expect(result.value).toEqual({ usage: { input_tokens: 10, output_tokens: 5 }, model: 'sonnet' });
    expect(result.chunks).toEqual(['chunk-a', 'chunk-b']);
    // The event reached the host unmodified.
    expect(result.terminalEvent).toEqual({ model: 'sonnet', effort: 'medium' });
    expect(runtime.getLogs().some((l) => l.startsWith('suggest model='))).toBe(true);
    expect(runtime.getLogs().some((l) => l.startsWith('model-router:'))).toBe(false);
  });

  it('rewrites the model via yield* next({ ...e, model }) in apply mode', async () => {
    const runtime = new MockRuntime();
    runtime.setState({ plugin: 'model-router', key: 'policy' }, APPLY_POLICY);
    load(runtime)(register);
    runtime.setHostResult({ model: 'sonnet' });
    const result = await runtime.fire('turn.step', { model: 'haiku', effort: 'low' });
    expect(result.forwarded).toBe(true);
    expect(result.terminalEvent).toMatchObject({ model: 'sonnet', effort: 'medium' });
    expect(runtime.getLogs().some((l) => l.startsWith('apply model='))).toBe(true);
    expect(runtime.getLogs().some((l) => l.startsWith('model-router:'))).toBe(false);
  });

  it('logs an unchanged turn.step fallback suggestion only once across repeated steps', async () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    await runtime.fire('turn.step', { model: 'sonnet', effort: 'medium' });
    await runtime.fire('turn.step', { model: 'sonnet', effort: 'medium' });
    await runtime.fire('turn.step', { model: 'sonnet', effort: 'medium' });
    expect(runtime.getLogs().filter((l) => l.startsWith('suggest model='))).toHaveLength(1);
    expect(runtime.getLogs().some((l) => l.startsWith('model-router:'))).toBe(false);
  });

  it('logs again when the turn.step decision changes', async () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    await runtime.fire('turn.step', { model: 'sonnet', effort: 'medium' });
    runtime.setState({ plugin: 'model-router', key: 'policy' }, APPLY_POLICY);
    await runtime.fire('turn.step', { model: 'haiku', effort: 'low' });
    await runtime.fire('turn.step', { model: 'haiku', effort: 'low' });
    expect(runtime.getLogs()).toHaveLength(2);
    expect(runtime.getLogs()[0]).toMatch(/^suggest model=/);
    expect(runtime.getLogs()[1]).toMatch(/^apply model=/);
  });

  it('preserves an explicit subagent model', async () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    await runtime.fire('agent.spawn', { name: 'researcher', model: 'haiku' });
    expect(runtime.getLogs().some((l) => l.includes('keeps explicit model haiku'))).toBe(true);
  });

  it('skips resumed subagent runs (changes are ignored by the host)', async () => {
    const runtime = new MockRuntime();
    runtime.setState({ plugin: 'model-router', key: 'policy' }, APPLY_POLICY);
    load(runtime)(register);
    const result = await runtime.fire('agent.spawn', { name: 'researcher', resume: true });
    expect(result.forwarded).toBe(true);
    expect(result.terminalEvent).toEqual({ name: 'researcher', resume: true });
    expect(runtime.getLogs()).toEqual([]);
  });

  it('suggests (not applies) for a subagent without a model by default', async () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    const result = await runtime.fire('agent.spawn', { name: 'code-reviewer' });
    expect(result.forwarded).toBe(true);
    expect(result.terminalEvent).toEqual({ name: 'code-reviewer' });
    expect(runtime.getLogs().some((l) => l.startsWith('suggest subagent'))).toBe(true);
    expect(runtime.getLogs().some((l) => l.startsWith('model-router:'))).toBe(false);
  });

  it('applies a model to a fresh subagent spawn in apply mode', async () => {
    const runtime = new MockRuntime();
    runtime.setState({ plugin: 'model-router', key: 'policy' }, APPLY_POLICY);
    load(runtime)(register);
    const result = await runtime.fire('agent.spawn', { name: 'code-reviewer' });
    expect(result.forwarded).toBe(true);
    expect(result.terminalEvent).toMatchObject({ name: 'code-reviewer', model: 'sonnet' });
  });

  describe('real subagent context from the spawn event', () => {
    const logs = (rt: MockRuntime): string => rt.getLogs().join('\n');

    it('routes a trivial task to the lightweight model (apply mode, default rules)', async () => {
      const runtime = new MockRuntime();
      runtime.setState({ plugin: 'model-router', key: 'policy' }, { ...DEFAULTS_APPLY });
      load(runtime)(register);
      const r = await runtime.fire('agent.spawn', { name: 'editor', description: 'fix a typo in the README' });
      expect(r.terminalEvent).toMatchObject({ model: 'haiku' });
    });

    it('routes a critical-risk task to the strongest model and explains why', async () => {
      const runtime = new MockRuntime();
      runtime.setState({ plugin: 'model-router', key: 'policy' }, { ...DEFAULTS_APPLY });
      load(runtime)(register);
      const r = await runtime.fire('agent.spawn', {
        name: 'dba',
        description: 'drop the users table in production',
      });
      expect(r.terminalEvent).toMatchObject({ model: 'opus' });
      expect(logs(runtime)).toMatch(/because:.*drop/);
    });

    it('keeps the baseline (default model) when the text has no recognised signal', async () => {
      const runtime = new MockRuntime();
      runtime.setState({ plugin: 'model-router', key: 'policy' }, { ...DEFAULTS_APPLY });
      load(runtime)(register);
      const r = await runtime.fire('agent.spawn', { name: 'code-reviewer' });
      expect(r.terminalEvent).toMatchObject({ model: 'sonnet' });
    });

    it('still preserves an explicit model even when the text says trivial', async () => {
      const runtime = new MockRuntime();
      runtime.setState({ plugin: 'model-router', key: 'policy' }, { ...DEFAULTS_APPLY });
      load(runtime)(register);
      const r = await runtime.fire('agent.spawn', { description: 'fix a typo', model: 'opus' });
      expect(r.terminalEvent).toEqual({ description: 'fix a typo', model: 'opus' });
    });

    it('suggest-only (default) never changes the event, even with strong signals', async () => {
      const runtime = new MockRuntime();
      load(runtime)(register);
      const ev = { name: 'dba', description: 'drop the users table in production' };
      const r = await runtime.fire('agent.spawn', ev);
      expect(r.terminalEvent).toEqual(ev);
      expect(logs(runtime)).toMatch(/suggest subagent dba model=opus/);
    });
  });
});
