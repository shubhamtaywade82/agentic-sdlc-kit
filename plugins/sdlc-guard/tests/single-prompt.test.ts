// plugins/sdlc-guard/tests/single-prompt.test.ts
// #406 — one destructive command gets one approval prompt. tool.check defers an `ask` decision to
// tool.call, which owns the approval (it still runs when the host skips tool.check, as in bypass mode).
import { describe, expect, it } from 'vitest';
import { MockRuntime, type RegisterFn } from '@agentic-sdlc-kit/mod-sdk';
import { register } from '../hooks/register';

const load =
  (rt: MockRuntime) =>
  (fn: (on: never) => void): void =>
    rt.load(fn as RegisterFn);

describe('sdlc-guard single approval prompt (#406)', () => {
  it('asks once for a recursive delete: tool.check does not consume the approval tool.call needs', async () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    // One queued answer. If both hooks asked, the first would consume it and the second would be refused.
    runtime.queueAskAnswers('Allow once');
    const command = 'rm -rf /tmp/sdlc-guard-single-prompt';

    const check = await runtime.fire('tool.check', { tool: 'Bash', input: { command } });
    expect((check.value as { decision?: string } | undefined)?.decision).toBe('allow');

    const call = await runtime.fire('tool.call', { tool: 'Bash', command });
    expect(call.forwarded).toBe(true);
    expect(runtime.getLogs().some((l) => l.includes('user approved'))).toBe(true);
  });

  it('still refuses a recursive delete when nobody answers the single prompt', async () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    const command = 'rm -rf /tmp/sdlc-guard-single-prompt';
    await runtime.fire('tool.check', { tool: 'Bash', input: { command } });
    const call = await runtime.fire('tool.call', { tool: 'Bash', command });
    const value = call.value as { deny?: string };
    expect(value.deny).toMatch(/sdlc-guard/);
  });
});

describe('sdlc-guard approval dialog', () => {
  const command = 'rm -rf /tmp/sdlc-guard-dialog';

  it('shows labelled lines with the target, and the host-style Allow once / Deny buttons', async () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    runtime.queueAskAnswers('Allow once');
    await runtime.fire('tool.call', { tool: 'Bash', command });

    const [ask] = runtime.getAsks();
    expect(ask?.options).toEqual(['Allow once', 'Deny']);
    expect(ask?.question.split('\n')).toEqual([
      'Allow this destructive command? (sdlc-guard)',
      '',
      'Why: Deletes files (file.delete)',
      'Target: /tmp/sdlc-guard-dialog',
      '',
      'Command:',
      `    ${command}`,
    ]);
  });

  it('does not treat the retired "Run it" label, or free text, as approval', async () => {
    for (const answer of ['Run it', 'yes please']) {
      const runtime = new MockRuntime();
      load(runtime)(register);
      runtime.queueAskAnswers(answer);
      const call = await runtime.fire('tool.call', { tool: 'Bash', command });
      expect(call.forwarded).toBe(false);
    }
  });

  it('words a protected-state write the same way', async () => {
    const runtime = new MockRuntime();
    runtime.setSession('session-test', '/project');
    load(runtime)(register);
    runtime.queueAskAnswers('Deny');
    const result = await runtime.fire('tool.call', {
      tool: 'Write',
      tool_use_id: 'tool-dialog',
      file_path: '/project/.ai-kit/journal/F-1.jsonl',
      content: 'x\n',
    } as never);

    expect(result.forwarded).toBe(false);
    const lines = runtime.getAsks()[0]?.question.split('\n');
    expect(lines?.[0]).toBe('Allow this write to protected state? (sdlc-guard)');
    expect(lines).toContain('Target: /project/.ai-kit/journal/F-1.jsonl');
  });
});
