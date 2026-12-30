// plugins/sdlc-guard/tests/control-plane-bash-register.test.ts
//
// The Bash control-plane rule through the registered tool.call hook. A governed command asks the
// user (the approval answer decides it) and is refused when nobody answers or the session is
// headless. A plan or spec write probes the feature's lock: exit 1 = unlocked, anything else = locked.
import { describe, expect, it } from 'vitest';
import { MockRuntime, type RegisterFn } from '@agentic-sdlc-kit/mod-sdk';
import { register } from '../hooks/register';

const LOCKED = { stdout: '', exitCode: 0 };
const UNLOCKED = { stdout: '', exitCode: 1 };

function runtimeWith(): MockRuntime {
  const runtime = new MockRuntime();
  runtime.setSession('session-test', '/project');
  runtime.load(register as RegisterFn);
  return runtime;
}

describe('sdlc-guard Bash control-plane writes', () => {
  it('asks before a shell write into kit-owned state, and refuses on "Deny"', async () => {
    const runtime = runtimeWith();
    runtime.queueAskAnswers('Deny');
    const result = await runtime.fire('tool.call', {
      tool: 'Bash',
      command: "echo '{}' > .ai-kit/state/x.json",
    } as never);
    expect(result.forwarded).toBe(false);
    const value = result.value as { deny?: string };
    expect(value.deny).toMatch(/kit-owned state/);
  });

  it('forwards the same write once the user answers "Allow once"', async () => {
    const runtime = runtimeWith();
    runtime.queueAskAnswers('Allow once');
    const result = await runtime.fire('tool.call', {
      tool: 'Bash',
      command: "echo '{}' > .ai-kit/state/x.json",
    } as never);
    expect(result.forwarded).toBe(true);
    expect(runtime.getLogs()).toEqual([]);
  });

  it('refuses the shell write when nobody answers the question', async () => {
    const runtime = runtimeWith();
    const result = await runtime.fire('tool.call', {
      tool: 'Bash',
      command: 'tee .ai-kit/project.yml',
    } as never);
    expect(result.forwarded).toBe(false);
    const value = result.value as { deny?: string };
    expect(value.deny).toMatch(/sdlc-guard/);
  });

  it('denies a shell write into kit-owned state without asking when the session is headless', async () => {
    const runtime = runtimeWith();
    runtime.setState({ plugin: 'sdlc-guard', key: 'context' }, { interactive: false });
    const result = await runtime.fire('tool.call', {
      tool: 'Bash',
      command: 'cp /tmp/a .ai-kit/a',
    } as never);
    expect(runtime.getLogs()).toHaveLength(1);
    expect(runtime.getLogs()[0]).toMatch(/^denied — /);
    expect(runtime.getLogs()[0]).not.toMatch(/sdlc-guard:/);
    const value = result.value as { deny?: string };
    expect(value.deny).toMatch(/fail-closed/);
    expect(result.forwarded).toBe(false);
  });

  it('forwards a read of kit-owned state without asking or probing a lock', async () => {
    const runtime = runtimeWith();
    const result = await runtime.fire('tool.call', {
      tool: 'Bash',
      command: 'cat .ai-kit/state/review-runs/R1.json',
    } as never);
    expect(result.forwarded).toBe(true);
    expect(result.answered).toBe(false);
    expect(runtime.getProcessCalls()).toHaveLength(0);
  });

  it('forwards a shell write to a plan made before its feature is locked, after one lock probe', async () => {
    const runtime = runtimeWith();
    runtime.queueProcessResults(UNLOCKED);
    const result = await runtime.fire('tool.call', {
      tool: 'Bash',
      command: 'echo x > docs/plans/F-1/plan.json',
    } as never);
    expect(result.forwarded).toBe(true);
    expect(result.answered).toBe(false);
    expect(runtime.getProcessCalls()[0]).toEqual(['test', '-e', '/project/docs/plans/F-1/criteria-lock.json']);
  });

  it('asks before a shell write to a plan once its feature is locked', async () => {
    const runtime = runtimeWith();
    runtime.queueProcessResults(LOCKED);
    runtime.queueAskAnswers('Deny');
    const result = await runtime.fire('tool.call', {
      tool: 'Bash',
      command: 'echo x > docs/plans/F-1/plan.json',
    } as never);
    expect(result.forwarded).toBe(false);
    const value = result.value as { deny?: string };
    expect(value.deny).toMatch(/after its criteria lock/);
  });

  it('refuses a plan write whose lock probe fails: an unknown state is locked', async () => {
    const runtime = runtimeWith();
    runtime.queueProcessResults({ stdout: '', exitCode: 127 });
    const result = await runtime.fire('tool.call', {
      tool: 'Bash',
      command: 'cp x docs/specifications/features/F-2/spec.json',
    } as never);
    expect(result.forwarded).toBe(false);
  });

  it('a destructive command naming kit-owned state gets one refusal from both rules', async () => {
    const runtime = runtimeWith();
    runtime.queueAskAnswers('Deny');
    const result = await runtime.fire('tool.call', {
      tool: 'Bash',
      command: 'rm -rf .ai-kit/state',
    } as never);
    expect(result.forwarded).toBe(false);
    expect(result.answered).toBe(true);
  });
});
