// plugins/sdlc-guard/tests/control-plane-register.test.ts
//
// The control-plane write rule through the registered hooks. The lock probe is a `test -e` run
// through $.process.run: exit 0 = locked, exit 1 = unlocked, anything else or a throw = locked
// (fail closed). $.ui.ask rejects when nobody answers, which must refuse the write.
import { describe, expect, it } from 'vitest';
import { MockRuntime, type RegisterFn } from '@agentic-sdlc-kit/mod-sdk';
import { register } from '../hooks/register';

const load =
  (rt: MockRuntime) =>
  (fn: (on: never) => void): void =>
    rt.load(fn as RegisterFn);

const LOCKED = { stdout: '', exitCode: 0 };
const UNLOCKED = { stdout: '', exitCode: 1 };

function runtimeWith(cwd = '/project'): MockRuntime {
  const runtime = new MockRuntime();
  runtime.setSession('session-test', cwd);
  load(runtime)(register);
  return runtime;
}

describe('sdlc-guard control-plane writes', () => {
  it('asks before an agent edits kit-owned state, and forwards on approval', async () => {
    const runtime = runtimeWith();
    runtime.queueAskAnswers('Allow once');
    const result = await runtime.fire('tool.call', {
      tool: 'Edit',
      tool_use_id: 't1',
      file_path: '/project/.ai-kit/state/review-runs/R1.json',
      old_string: 'a',
      new_string: 'b',
    });
    expect(result.forwarded).toBe(true);
    expect(runtime.getLogs().some((l) => l.includes('user approved the write'))).toBe(true);
  });

  it('refuses the write when nobody answers the question', async () => {
    const runtime = runtimeWith();
    const result = await runtime.fire('tool.call', {
      tool: 'Write',
      tool_use_id: 't2',
      file_path: '.ai-kit/project.yml',
      content: 'x',
    });
    expect(result.answered).toBe(true);
    const value = result.value as { deny?: string };
    expect(value.deny).toMatch(/sdlc-guard/);
    expect(result.forwarded).toBe(false);
  });

  it('denies kit-owned state writes outright when the session is non-interactive', async () => {
    const runtime = runtimeWith();
    runtime.setState({ plugin: 'sdlc-guard', key: 'context' }, { interactive: false });
    const result = await runtime.fire('tool.call', {
      tool: 'Write',
      tool_use_id: 't3',
      file_path: '/project/.ai-kit/state/x.json',
      content: 'x',
    });
    const value = result.value as { deny?: string };
    expect(value.deny).toMatch(/non-interactive|fail-closed/);
    expect(result.forwarded).toBe(false);
  });

  it('forwards a plan write made before the feature is locked, without asking', async () => {
    const runtime = runtimeWith();
    runtime.queueProcessResults(UNLOCKED);
    const result = await runtime.fire('tool.call', {
      tool: 'Write',
      tool_use_id: 't4',
      file_path: 'docs/plans/F-1/plan.json',
      content: '{}',
    });
    expect(result.forwarded).toBe(true);
    expect(result.answered).toBe(false);
    expect(runtime.getProcessCalls()[0]).toEqual(['test', '-e', '/project/docs/plans/F-1/criteria-lock.json']);
  });

  it('asks before a plan write once the feature is locked', async () => {
    const runtime = runtimeWith();
    runtime.queueProcessResults(LOCKED);
    runtime.queueAskAnswers('Deny');
    const result = await runtime.fire('tool.call', {
      tool: 'Edit',
      tool_use_id: 't5',
      file_path: 'docs/plans/F-1/plan.json',
      old_string: 'a',
      new_string: 'b',
    });
    expect(result.forwarded).toBe(false);
    const value = result.value as { deny?: string };
    expect(value.deny).toMatch(/after its criteria lock/);
  });

  it('treats a failed lock probe as locked: the write is governed, not waved through', async () => {
    const runtime = runtimeWith();
    runtime.queueProcessResults({ stdout: '', exitCode: 127 });
    const result = await runtime.fire('tool.call', {
      tool: 'Write',
      tool_use_id: 't6',
      file_path: 'docs/specifications/features/F-1/spec.json',
      content: '{}',
    });
    expect(result.forwarded).toBe(false);
    const value = result.value as { deny?: string };
    expect(value.deny).toMatch(/after its criteria lock/);
  });

  it('leaves ordinary source files alone and runs no lock probe for them', async () => {
    const runtime = runtimeWith();
    const result = await runtime.fire('tool.call', {
      tool: 'Write',
      tool_use_id: 't7',
      file_path: 'app/models/user.rb',
      content: 'class User; end',
    });
    expect(result.forwarded).toBe(true);
    expect(runtime.getProcessCalls()).toHaveLength(0);
  });

  it('refuses a write with no target path rather than guessing (fail closed)', async () => {
    const runtime = runtimeWith();
    const result = await runtime.fire('tool.call', {
      tool: 'Write',
      tool_use_id: 't8',
      content: 'x',
    } as never);
    const value = result.value as { deny?: string };
    expect(value.deny).toMatch(/target unknown/);
  });

  it('a notebook write to kit-owned state is governed through notebook_path', async () => {
    const runtime = runtimeWith();
    runtime.setState({ plugin: 'sdlc-guard', key: 'context' }, { interactive: false });
    const result = await runtime.fire('tool.call', {
      tool: 'NotebookEdit',
      tool_use_id: 't9',
      notebook_path: '/project/.ai-kit/notebook.ipynb',
      new_source: 'x',
    } as never);
    const value = result.value as { deny?: string };
    expect(value.deny).toMatch(/kit-owned state/);
  });

  it('a session started non-interactively denies governed writes without asking', async () => {
    const runtime = runtimeWith();
    await runtime.fire('session.start', { cwd: '/project', surface: null, isInteractive: false } as never);
    const result = await runtime.fire('tool.call', {
      tool: 'Write',
      tool_use_id: 't10',
      file_path: '.ai-kit/project.yml',
      content: 'x',
    });
    expect(runtime.getLogs().some((l) => l.includes('approval required'))).toBe(false);
    const value = result.value as { deny?: string };
    expect(value.deny).toMatch(/non-interactive|fail-closed/);
  });
});

// The guard takes the session directory as the repository root. A session started in a subdirectory,
// a `..` climb or a `~` path puts the repository's kit state outside that root, so the path has to
// name it.
describe('sdlc-guard control-plane writes outside the session directory', () => {
  const SUBDIR = '/project/packages/deep/dir';

  async function headlessWrite(cwd: string, filePath: string): Promise<{ forwarded: boolean; deny?: string }> {
    const runtime = runtimeWith(cwd);
    runtime.setState({ plugin: 'sdlc-guard', key: 'context' }, { interactive: false });
    const result = await runtime.fire('tool.call', {
      tool: 'Write',
      tool_use_id: 'o1',
      file_path: filePath,
      content: 'x',
    });
    return { forwarded: result.forwarded, deny: (result.value as { deny?: string } | undefined)?.deny };
  }

  it.each([
    ['a relative climb out of a subdirectory session', SUBDIR, '../../../.ai-kit/state/x.json'],
    ['an absolute path to the repository state from a subdirectory session', SUBDIR, '/project/.ai-kit/state/x.json'],
    ['a ~ path that lands in the repository state', '/project', '~/../project/.ai-kit/state/x.json'],
    ['a criteria lock outside the session directory', SUBDIR, '/project/docs/plans/F-1/criteria-lock.json'],
    ['the user settings file outside the repository', '/project', '/home/u/.claude/settings.json'],
    ['the global kit config reached through ~', '/project', '~/.config/agentic-sdlc-kit/config.yml'],
  ])('denies %s', async (_name, cwd, filePath) => {
    const result = await headlessWrite(cwd, filePath);
    expect(result.forwarded).toBe(false);
    expect(result.deny).toMatch(/sdlc-guard/);
  });

  it('forwards an ordinary file outside the session directory', async () => {
    expect((await headlessWrite(SUBDIR, '/project/packages/other/x.ts')).forwarded).toBe(true);
    expect((await headlessWrite('/project', '/tmp/scratch.txt')).forwarded).toBe(true);
  });
});
