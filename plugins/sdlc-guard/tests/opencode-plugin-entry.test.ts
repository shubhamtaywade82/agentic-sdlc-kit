// plugins/sdlc-guard/tests/opencode-plugin-entry.test.ts
//
// One default export loads the guard into both OpenCode majors: 1.x calls `server(ctx)`, 2.x calls
// `setup(api)`. Both must refuse the same calls, judge every root a session can have, and declare the
// kit host for the shells the agent starts.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import guard, { KitGuard } from '../opencode/guard';

type Api = Parameters<typeof guard.setup>[0];
type BeforeHook = Parameters<NonNullable<Api['tool']>['hook']>[1];
type ShellHook = Parameters<NonNullable<Api['shell']>['hook']>[1];

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-oc-entry-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function install(location: Api['location']): { before: BeforeHook; shell: ShellHook } {
  let before: BeforeHook | undefined;
  let shell: ShellHook | undefined;
  guard.setup({
    location,
    tool: {
      hook: (_name, fn) => {
        before = fn;
      },
    },
    shell: {
      hook: (_name, fn) => {
        shell = fn;
      },
    },
  });
  if (before === undefined || shell === undefined) throw new Error('setup registered no hooks');
  return { before, shell };
}

describe('default export', () => {
  it('serves OpenCode 1.x through server and 2.x through setup', () => {
    expect(guard.id).toBe('kit-guard');
    expect(guard.server).toBe(KitGuard);
    expect(typeof guard.setup).toBe('function');
  });

  it('leaves setup a no-op on an api without hooks, which is what 1.x passes', () => {
    expect(() => guard.setup({ location: { directory: root } })).not.toThrow();
  });
});

describe('OpenCode 2.x setup', () => {
  it('throws the structured denial and records the call ids', () => {
    const { before } = install({ directory: root });
    const call = {
      tool: 'shell',
      sessionID: 's1',
      id: 'c1',
      input: { command: 'kit accept-changes X-001' },
    };
    expect(() => before(call)).toThrow(/^sdlc-guard \(opencode\): denied — /);
    const log = path.join(root, '.ai-kit', 'reports', 'host-denials.jsonl');
    const entry = JSON.parse(fs.readFileSync(log, 'utf8').trim()) as Record<string, unknown>;
    expect(entry).toMatchObject({ host: 'opencode', tool: 'shell', sessionID: 's1', callID: 'c1' });
  });

  it('lets an allowed call through', () => {
    const { before } = install({ directory: root });
    expect(() =>
      before({ tool: 'write', input: { path: 'src/a.ts', content: 'x' } }),
    ).not.toThrow();
  });

  it('refuses a write into kit state from a session started in a subdirectory', () => {
    const { before } = install({ directory: path.join(root, 'pkg'), project: { directory: root } });
    const write = { tool: 'write', input: { path: path.join(root, '.ai-kit', 'state', 'x.json') } };
    expect(() => before(write)).toThrow(/kit-owned state/);
  });

  it('refuses a relative write that climbs from a subdirectory into kit state', () => {
    const cwd = path.join(root, 'packages', 'deep', 'dir');
    const { before } = install({ directory: cwd, project: { directory: root } });
    const write = { tool: 'write', input: { path: '../../../.ai-kit/state/x.json' } };
    expect(() => before(write)).toThrow(/kit-owned state/);
  });

  it('declares the kit host for the shells the agent starts', () => {
    const { shell } = install({ directory: root });
    const event = { env: {} as Record<string, string> };
    shell(event);
    expect(event.env.KIT_HOST).toBe('opencode');
  });

  it('still guards tool calls when the api has no shell hook', () => {
    let before: BeforeHook | undefined;
    guard.setup({
      location: { directory: root },
      tool: {
        hook: (_name, fn) => {
          before = fn;
        },
      },
    });
    const call = { tool: 'shell', input: { command: 'kit accept-changes X-001' } };
    expect(() => before?.(call)).toThrow(/denied/);
  });

  it('refuses a write into the main checkout from a linked worktree', () => {
    const worktree = path.join(os.tmpdir(), 'kit-oc-linked-worktree');
    const { before } = install({
      directory: worktree,
      project: { directory: worktree, canonical: root },
    });
    const write = { tool: 'edit', input: { path: path.join(root, '.ai-kit', 'state', 'x.json') } };
    expect(() => before(write)).toThrow(/kit-owned state/);
  });
});

describe('OpenCode 1.x server', () => {
  it('judges the working directory when the worktree is "/" outside git', async () => {
    const hooks = await KitGuard({ directory: root, worktree: '/' });
    const write = { args: { filePath: path.join(root, '.ai-kit', 'state', 'x.json') } };
    await expect(hooks['tool.execute.before']({ tool: 'write' }, write)).rejects.toThrow(
      /kit-owned state/,
    );
  });

  it('declares the kit host for the shells the agent starts', async () => {
    const hooks = await KitGuard({ directory: root });
    const output = { env: {} as Record<string, string> };
    await hooks['shell.env']({}, output);
    expect(output.env.KIT_HOST).toBe('opencode');
  });

  it('resolves a relative path from the session directory, not from the worktree', async () => {
    const cwd = path.join(root, 'packages', 'deep', 'dir');
    const hooks = await KitGuard({ directory: cwd, worktree: root });
    const write = { args: { filePath: '../../../.ai-kit/state/x.json' } };
    await expect(hooks['tool.execute.before']({ tool: 'write' }, write)).rejects.toThrow(
      /kit-owned state/,
    );
  });
});
