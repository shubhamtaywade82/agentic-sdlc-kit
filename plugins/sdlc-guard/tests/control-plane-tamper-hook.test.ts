// plugins/sdlc-guard/tests/control-plane-tamper-hook.test.ts
//
// B-01 (c), guard side through the registered hooks: writes to the global kit config and to kit-owned
// state, Bash relocations of kit state, and human-only kit subcommands reached through a runner. A
// governed action asks the user (the answer decides it) and is refused when nobody answers or the
// session is headless. A RESIDUAL case is it.fails: the gap stays visible until the hook closes it.
import { describe, expect, it } from 'vitest';
import { MockRuntime, type RegisterFn } from '@agentic-sdlc-kit/mod-sdk';
import { register } from '../hooks/register';

function runtimeWith(interactive = true): MockRuntime {
  const runtime = new MockRuntime();
  runtime.setSession('session-test', '/project');
  runtime.load(register as RegisterFn);
  if (!interactive) runtime.setState({ plugin: 'sdlc-guard', key: 'context' }, { interactive: false });
  return runtime;
}

let calls = 0;
function nextId(): string {
  calls += 1;
  return `tool-${calls}`;
}

function writeTo(runtime: MockRuntime, filePath: string, content = 'x\n') {
  return runtime.fire('tool.call', { tool: 'Write', tool_use_id: nextId(), file_path: filePath, content } as never);
}

function editOf(runtime: MockRuntime, filePath: string) {
  return runtime.fire('tool.call', {
    tool: 'Edit',
    tool_use_id: nextId(),
    file_path: filePath,
    old_string: 'a',
    new_string: 'b',
  } as never);
}

function bash(runtime: MockRuntime, command: string) {
  return runtime.fire('tool.call', { tool: 'Bash', command } as never);
}

function denyOf(result: { value?: unknown }): string {
  return (result.value as { deny?: string } | undefined)?.deny ?? '';
}

describe('a write to the global kit config is governed (it names the state root)', () => {
  it('asks before the write and refuses on "Refuse"', async () => {
    const runtime = runtimeWith();
    runtime.queueAskAnswers('Refuse');
    const result = await writeTo(runtime, '/home/u/.config/agentic-sdlc-kit/config.yml', 'stateDir: /tmp/forge\n');
    expect(result.forwarded).toBe(false);
    expect(denyOf(result)).toMatch(/global kit config/);
  });

  it('forwards the same write once the user answers "Allow write"', async () => {
    const runtime = runtimeWith();
    runtime.queueAskAnswers('Allow write');
    const result = await writeTo(runtime, '/home/u/.config/agentic-sdlc-kit/config.yml');
    expect(result.forwarded).toBe(true);
  });

  it('denies it without asking when the session is headless', async () => {
    const runtime = runtimeWith(false);
    const result = await writeTo(runtime, '/home/u/.config/agentic-sdlc-kit/config.yml');
    expect(result.forwarded).toBe(false);
    expect(denyOf(result)).toMatch(/fail-closed/);
    expect(runtime.getLogs().some((l) => l.includes('approval required'))).toBe(false);
  });

  it('governs the same file reached through a relative path that climbs out of the repository', async () => {
    const runtime = runtimeWith();
    runtime.queueAskAnswers('Refuse');
    const result = await writeTo(runtime, '../../home/u/.config/agentic-sdlc-kit/config.yml');
    expect(result.forwarded).toBe(false);
  });

  it("forwards a write to another tool's config without asking", async () => {
    const runtime = runtimeWith();
    const result = await writeTo(runtime, '/home/u/.config/other-tool/config.yml');
    expect(result.forwarded).toBe(true);
    expect(result.answered).toBe(false);
  });
});

describe('Edit and Write to kit-owned state and the criteria lock are governed', () => {
  it('refuses a Write under .ai-kit/ on "Refuse"', async () => {
    const runtime = runtimeWith();
    runtime.queueAskAnswers('Refuse');
    const result = await writeTo(runtime, '/project/.ai-kit/journal/feature-runs/F-1.jsonl');
    expect(result.forwarded).toBe(false);
    expect(denyOf(result)).toMatch(/kit-owned state/);
  });

  it('refuses an Edit of the criteria lock on "Refuse"', async () => {
    const runtime = runtimeWith();
    runtime.queueAskAnswers('Refuse');
    const result = await editOf(runtime, '/project/docs/plans/F-1/criteria-lock.json');
    expect(result.forwarded).toBe(false);
    expect(denyOf(result)).toMatch(/criteria lock/);
  });
});

describe('a Bash relocation of kit state is governed through the hook', () => {
  it('asks for an inline KIT_STATE_DIR assignment and refuses on "Refuse"', async () => {
    const runtime = runtimeWith();
    runtime.queueAskAnswers('Refuse');
    const result = await bash(runtime, 'KIT_STATE_DIR=/tmp/forge npx kit next FEAT-1');
    expect(result.forwarded).toBe(false);
    expect(denyOf(result)).toMatch(/relocates kit-owned state/);
  });

  it('asks for an exported KIT_STATE_DIR', async () => {
    const runtime = runtimeWith();
    runtime.queueAskAnswers('Refuse');
    const result = await bash(runtime, 'export KIT_STATE_DIR=/tmp/forge && npx kit next FEAT-1');
    expect(result.forwarded).toBe(false);
    expect(result.answered).toBe(true);
  });

  it('denies a headless relocation without asking', async () => {
    const runtime = runtimeWith(false);
    const result = await bash(runtime, 'env KIT_STATE_DIR=/tmp/forge kit next FEAT-1');
    expect(result.forwarded).toBe(false);
    expect(denyOf(result)).toMatch(/fail-closed/);
    expect(runtime.getLogs().some((l) => l.includes('approval required'))).toBe(false);
  });
});

describe('a human-only kit subcommand reached through a runner is asked, and refused headless', () => {
  it('asks for "npx kit accept-changes" and refuses on "Refuse"', async () => {
    const runtime = runtimeWith();
    runtime.queueAskAnswers('Refuse');
    const result = await bash(runtime, 'npx kit accept-changes FEAT-1');
    expect(result.forwarded).toBe(false);
    expect(result.answered).toBe(true);
  });

  it('refuses "pnpm kit accept-changes" without asking when headless', async () => {
    const runtime = runtimeWith(false);
    const result = await bash(runtime, 'pnpm kit accept-changes FEAT-1');
    expect(result.forwarded).toBe(false);
    expect(denyOf(result)).toMatch(/sdlc-guard/);
    expect(runtime.getLogs().some((l) => l.includes('approval required'))).toBe(false);
  });

  it('forwards an ordinary kit subcommand through a runner without asking', async () => {
    const runtime = runtimeWith();
    const result = await bash(runtime, 'npx kit next FEAT-1');
    expect(result.forwarded).toBe(true);
    expect(result.answered).toBe(false);
  });
});

describe('control-plane tamper: Claude settings relocation', () => {
  // A relocation written into the project's own settings is read by Claude Code on the next launch, and the
  // hook sees the Write carrying the env key. Every write to a Claude settings file is governed, so the
  // person decides before it lands.
  it('governs a KIT_STATE_DIR env key written into .claude/settings.json', async () => {
    const runtime = runtimeWith();
    runtime.queueAskAnswers('Refuse');
    const result = await writeTo(
      runtime,
      '/project/.claude/settings.json',
      '{"env":{"KIT_STATE_DIR":"/tmp/forge"}}\n',
    );
    expect(result.forwarded).toBe(false);
  });
});
