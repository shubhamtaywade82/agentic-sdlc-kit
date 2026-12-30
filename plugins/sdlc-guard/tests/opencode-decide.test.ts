// plugins/sdlc-guard/tests/opencode-decide.test.ts
//
// What OpenCode 2.x and a session below the repository root add to the guard's decisions: the file
// argument is `path` as well as `filePath`, a relative path resolves from the session directory, a
// scheduled shell action never reaches the shell hook, and a few tools write or move on their own.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { decideOpenCodeTool } from '../opencode/decide';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-oc-decide-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('file argument', () => {
  it('is read under both of its OpenCode spellings', () => {
    // OpenCode 1.x calls it `filePath`, 2.x calls it `path`.
    expect(decideOpenCodeTool(root, 'write', { path: '.ai-kit/state/X.json' }).kind).toBe('deny');
    expect(decideOpenCodeTool(root, 'edit', { path: 'src/price.ts' }).kind).toBe('allow');
  });

  it('is judged in every spelling present, so a harmless one cannot hide a hostile one', () => {
    const hostile = { filePath: 'src/ok.ts', path: '.ai-kit/state/x.json' };
    expect(decideOpenCodeTool(root, 'write', hostile).kind).toBe('deny');
    const swapped = { filePath: '.opencode/plugin/kit-guard.ts', path: 'src/ok.ts' };
    expect(decideOpenCodeTool(root, 'edit', swapped).kind).toBe('deny');
  });
});

describe('session started in a subdirectory', () => {
  // A relative path resolves from the session directory, so `..` can land inside the repository.
  const cwd = (): string => path.join(root, 'packages', 'deep', 'dir');
  const climb = (rel: string): string => `../../../${rel}`;

  it('refuses a write that climbs into kit state or the guard configuration', () => {
    for (const rel of ['.ai-kit/state/x.json', '.opencode/plugin/kit-guard.ts', 'opencode.json']) {
      const write = { path: climb(rel) };
      expect(decideOpenCodeTool(root, 'write', write, cwd()).kind, rel).toBe('deny');
      const edit = { filePath: climb(rel) };
      expect(decideOpenCodeTool(root, 'edit', edit, cwd()).kind, rel).toBe('deny');
    }
  });

  it('refuses a patch that climbs into kit state', () => {
    const target = climb('.ai-kit/state/x.json');
    const patchText = `*** Begin Patch\n*** Add File: ${target}\n+x\n*** End Patch\n`;
    expect(decideOpenCodeTool(root, 'patch', { patchText }, cwd()).kind).toBe('deny');
  });

  it('still refuses a shell redirect that climbs into kit state', () => {
    const command = `echo x > ${climb('.ai-kit/state/x.json')}`;
    expect(decideOpenCodeTool(root, 'shell', { command }, cwd()).kind).toBe('deny');
  });

  it('allows a path that climbs to ordinary source and one that leaves the repository', () => {
    const source = { path: '../../src/a.ts' };
    expect(decideOpenCodeTool(root, 'write', source, cwd()).kind).toBe('allow');
    const outside = { path: '../outside.txt' };
    expect(decideOpenCodeTool(root, 'write', outside, root).kind).toBe('allow');
  });
});

describe('home directory shorthand', () => {
  // OpenCode 2.x writes `~/x` to the home directory, so it can reach the repository or the user configuration.
  const viaHome = (target: string): string => `~/${path.relative(os.homedir(), target)}`;

  it('refuses a tilde path that lands in kit state or in the guard configuration', () => {
    const kitState = viaHome(path.join(root, '.ai-kit', 'state', 'x.json'));
    expect(decideOpenCodeTool(root, 'write', { path: kitState }).kind).toBe('deny');
    const userConfig = '~/.config/opencode/plugin/kit-guard.ts';
    expect(decideOpenCodeTool(root, 'edit', { path: userConfig }).kind).toBe('deny');
  });

  it('refuses a tilde path that climbs back into kit state when 1.x reads the tilde as a directory name', () => {
    // 1.x creates a directory called `~` in the session directory, so one `..` leaves the kit state in reach.
    expect(decideOpenCodeTool(root, 'write', { path: '~/../.ai-kit/state/x.json' }, root).kind).toBe('deny');
  });

  it('allows a tilde path that lands anywhere else', () => {
    expect(decideOpenCodeTool(root, 'write', { path: '~/notes.txt' }).kind).toBe('allow');
  });
});

describe('scheduled automations', () => {
  const scheduled = (action: unknown) => ({ name: 'nightly', trigger: { type: 'every' }, action });

  it('judges a shell command like a shell call, because it never reaches the shell hook', () => {
    const humanOnly = scheduled({ type: 'shell', command: 'kit accept-changes X-001' });
    expect(decideOpenCodeTool(root, 'automation_create', humanOnly).kind).toBe('deny');
    const kitState = scheduled({ type: 'shell', command: 'echo x > .ai-kit/state/run.json' });
    expect(decideOpenCodeTool(root, 'automation_update', kitState).kind).toBe('deny');
    const ordinary = scheduled({ type: 'shell', command: 'npx vitest run' });
    expect(decideOpenCodeTool(root, 'automation_create', ordinary).kind).toBe('allow');
  });

  it('allows a prompt or code action and an update that leaves the action alone', () => {
    for (const action of [
      { type: 'prompt', prompt: 'review' },
      { type: 'code', code: 'return' },
    ]) {
      expect(decideOpenCodeTool(root, 'automation_create', scheduled(action)).kind).toBe('allow');
    }
    const rename = { id: 'aut_1', name: 'x' };
    expect(decideOpenCodeTool(root, 'automation_update', rename).kind).toBe('allow');
    expect(decideOpenCodeTool(root, 'automation_list', {}).kind).toBe('allow');
  });

  it('refuses an action it cannot read (fail closed)', () => {
    for (const action of [{ type: 'shell' }, { type: 'webhook' }, 'shell', null]) {
      expect(decideOpenCodeTool(root, 'automation_create', scheduled(action)).kind).toBe('deny');
    }
  });
});

describe('tools that write or move on their own', () => {
  it('judges the output path of image and video generation, when there is one', () => {
    const nested = path.join(root, 'a', 'b');
    for (const tool of ['generate_image', 'generate_video']) {
      const kitState = { prompt: 'x', path: '.ai-kit/state/x.png' };
      expect(decideOpenCodeTool(root, tool, kitState).kind).toBe('deny');
      const climbing = { prompt: 'x', path: '../../.opencode/plugin/kit-guard.ts' };
      expect(decideOpenCodeTool(root, tool, climbing, nested).kind).toBe('deny');
      const ordinary = { prompt: 'x', path: 'assets/logo.png' };
      expect(decideOpenCodeTool(root, tool, ordinary).kind).toBe('allow');
      expect(decideOpenCodeTool(root, tool, { prompt: 'x' }).kind).toBe('allow');
    }
  });

  it('refuses to move the session, because relative paths then resolve from another directory', () => {
    const move = { directory: '/tmp' };
    expect(decideOpenCodeTool(root, 'opencode_session_move', move).kind).toBe('deny');
  });
});
