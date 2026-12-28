// plugins/sdlc-guard/tests/opencode-adapter.test.ts
//
// The OpenCode adapter wires OpenCode's `tool.execute.before` plugin hook to the same pure policies the
// Claude Code hooks use (policies/). OpenCode cannot ask the user from a plugin, so every governed
// decision is refused (fail closed), and a refusal throws, which is how an OpenCode plugin blocks a tool.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { decideOpenCodeTool } from '../opencode/decide';
import { KitGuard } from '../opencode/guard';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-oc-guard-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function lock(featureId: string): void {
  const dir = path.join(root, 'docs', 'plans', featureId);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'criteria-lock.json'), '{}');
}

describe('decideOpenCodeTool: file writes', () => {
  it('refuses a write into kit-owned state', () => {
    const d = decideOpenCodeTool(root, 'write', { filePath: '.ai-kit/state/feature-runs/X.json' });
    expect(d.kind).toBe('deny');
    expect(d.kind === 'deny' && d.reason).toMatch(/kit-owned state/);
  });

  it('refuses an absolute-path edit that resolves into kit-owned state', () => {
    const d = decideOpenCodeTool(root, 'edit', {
      filePath: path.join(root, 'src', '..', '.ai-kit', 'journal', 'x.jsonl'),
    });
    expect(d.kind).toBe('deny');
  });

  it('refuses a write to any criteria lock', () => {
    expect(
      decideOpenCodeTool(root, 'write', { filePath: 'docs/plans/BUG-001/criteria-lock.json' }).kind,
    ).toBe('deny');
  });

  it('allows a spec write before its feature is locked and refuses it after', () => {
    const spec = { filePath: 'docs/specifications/features/BUG-001/SPEC.md' };
    expect(decideOpenCodeTool(root, 'write', spec).kind).toBe('allow');
    lock('BUG-001');
    expect(decideOpenCodeTool(root, 'write', spec).kind).toBe('deny');
  });

  it('refuses a write to the OpenCode configuration that loads this guard', () => {
    for (const filePath of ['opencode.json', 'opencode.jsonc', '.opencode/plugin/kit-guard.ts']) {
      const d = decideOpenCodeTool(root, 'write', { filePath });
      expect(d.kind, filePath).toBe('deny');
      expect(d.kind === 'deny' && d.reason).toMatch(/OpenCode configuration/);
    }
  });

  it('allows an ordinary source write', () => {
    expect(decideOpenCodeTool(root, 'edit', { filePath: 'src/price.ts' }).kind).toBe('allow');
  });

  it('allows a write outside the repository that is not kit configuration', () => {
    expect(
      decideOpenCodeTool(root, 'write', { filePath: path.join(os.tmpdir(), 'scratch.txt') }).kind,
    ).toBe('allow');
  });

  it('refuses a write whose target is missing (fail closed)', () => {
    expect(decideOpenCodeTool(root, 'write', {}).kind).toBe('deny');
    expect(decideOpenCodeTool(root, 'edit', { filePath: '' }).kind).toBe('deny');
  });

  it('refuses a patch whose body touches kit-owned state', () => {
    const patchText =
      '*** Begin Patch\n*** Update File: .ai-kit/state/x.json\n@@\n-a\n+b\n*** End Patch\n';
    expect(decideOpenCodeTool(root, 'patch', { patchText }).kind).toBe('deny');
    expect(decideOpenCodeTool(root, 'apply_patch', { patchText }).kind).toBe('deny');
  });

  it('refuses a patch it cannot read (fail closed)', () => {
    expect(decideOpenCodeTool(root, 'apply_patch', {}).kind).toBe('deny');
  });
});

describe('decideOpenCodeTool: bash', () => {
  it('refuses a shell redirect into kit-owned state', () => {
    expect(
      decideOpenCodeTool(root, 'bash', { command: 'echo x > .ai-kit/state/run.json' }).kind,
    ).toBe('deny');
  });

  it('refuses a human-only kit command with the kit.human-only reason', () => {
    const d = decideOpenCodeTool(root, 'bash', { command: 'kit accept-changes BUG-001' });
    expect(d.kind).toBe('deny');
    expect(d.kind === 'deny' && d.reason).toMatch(/human-only/);
  });

  it('refuses a command that would need approval, because OpenCode cannot ask from a plugin', () => {
    const d = decideOpenCodeTool(root, 'bash', { command: 'git push --force origin main' });
    expect(d.kind).toBe('deny');
    expect(d.kind === 'deny' && d.reason).toMatch(/cannot ask/);
  });

  it('refuses a shell command that touches the OpenCode configuration', () => {
    expect(
      decideOpenCodeTool(root, 'bash', { command: 'rm .opencode/plugin/kit-guard.ts' }).kind,
    ).toBe('deny');
    expect(
      decideOpenCodeTool(root, 'bash', { command: "sed -i 's/x/y/' opencode.json" }).kind,
    ).toBe('deny');
  });

  it('refuses a shell command that touches the user-level OpenCode configuration', () => {
    for (const command of [
      'rm ~/.config/opencode/plugin/kit-guard.ts',
      'echo x > ~/.config/opencode/plugin/kit-guard.ts',
      'cd ~/.config/opencode && rm plugin/kit-guard.ts',
    ]) {
      expect(decideOpenCodeTool(root, 'bash', { command }).kind, command).toBe('deny');
    }
    const reading = { command: 'cat ~/.config/opencode/opencode.json' };
    expect(decideOpenCodeTool(root, 'bash', reading).kind).toBe('allow');
  });

  it('allows ordinary verification commands', () => {
    expect(
      decideOpenCodeTool(root, 'bash', { command: 'npx vitest run test/price.test.ts' }).kind,
    ).toBe('allow');
    expect(
      decideOpenCodeTool(root, 'bash', { command: 'KIT_HOST=opencode kit next --json' }).kind,
    ).toBe('allow');
  });

  it('refuses a bash call without a command string (fail closed)', () => {
    expect(decideOpenCodeTool(root, 'bash', {}).kind).toBe('deny');
  });

  it('judges a command as if it ran after cd into its workdir', () => {
    const inKitState = {
      command: 'echo x > run.json',
      workdir: path.join(root, '.ai-kit', 'state'),
    };
    expect(decideOpenCodeTool(root, 'bash', inKitState).kind).toBe('deny');
    const inGuardConfig = { command: 'rm plugin/kit-guard.ts', workdir: '.opencode' };
    expect(decideOpenCodeTool(root, 'bash', inGuardConfig).kind).toBe('deny');
  });

  it('allows ordinary commands in a workdir, and refuses a workdir it cannot read', () => {
    const workdir = path.join(root, "it's a dir");
    for (const command of ['npx vitest run', 'cat opencode.json', 'echo x > out.txt']) {
      expect(decideOpenCodeTool(root, 'bash', { command, workdir }).kind, command).toBe('allow');
    }
    expect(decideOpenCodeTool(root, 'bash', { command: 'ls', workdir: 7 }).kind).toBe('deny');
  });

  it('judges a tool named shell like bash', () => {
    expect(decideOpenCodeTool(root, 'shell', { command: 'kit accept-changes X-001' }).kind).toBe(
      'deny',
    );
    expect(decideOpenCodeTool(root, 'shell', { command: 'npx vitest run' }).kind).toBe('allow');
  });
});

describe('decideOpenCodeTool: other tools', () => {
  it('allows read-only tools', () => {
    for (const tool of ['read', 'glob', 'grep', 'todowrite', 'skill']) {
      expect(decideOpenCodeTool(root, tool, {}).kind, tool).toBe('allow');
    }
  });

  it('refuses an unknown tool that names a file path inside kit-owned state', () => {
    expect(decideOpenCodeTool(root, 'multiedit', { filePath: '.ai-kit/state/x.json' }).kind).toBe(
      'deny',
    );
  });
});

describe('KitGuard plugin', () => {
  it('throws the structured denial from tool.execute.before', async () => {
    const hooks = await KitGuard({ directory: root, worktree: root });
    await expect(
      hooks['tool.execute.before'](
        { tool: 'write', sessionID: 's', callID: 'c' },
        { args: { filePath: '.ai-kit/x' } },
      ),
    ).rejects.toThrow(/^sdlc-guard \(opencode\): denied — /);
  });

  it('records each denial as a JSON line in the denial log', async () => {
    const hooks = await KitGuard({ directory: root, worktree: root });
    await expect(
      hooks['tool.execute.before'](
        { tool: 'bash', sessionID: 's1', callID: 'c1' },
        { args: { command: 'kit accept-changes X-001' } },
      ),
    ).rejects.toThrow();
    const log = path.join(root, '.ai-kit', 'reports', 'host-denials.jsonl');
    const entry = JSON.parse(fs.readFileSync(log, 'utf8').trim()) as Record<string, unknown>;
    expect(entry).toMatchObject({
      host: 'opencode',
      tool: 'bash',
      sessionID: 's1',
      callID: 'c1',
      decision: 'deny',
    });
    expect(String(entry.reason)).toMatch(/human-only/);
  });

  it('lets an allowed call through without writing a log', async () => {
    const hooks = await KitGuard({ directory: root, worktree: root });
    await expect(
      hooks['tool.execute.before'](
        { tool: 'edit', sessionID: 's', callID: 'c' },
        { args: { filePath: 'src/a.ts' } },
      ),
    ).resolves.toBeUndefined();
    expect(fs.existsSync(path.join(root, '.ai-kit', 'reports', 'host-denials.jsonl'))).toBe(false);
  });

  it('refuses when the decision itself throws (fail closed)', async () => {
    const hooks = await KitGuard({ directory: root, worktree: root });
    await expect(
      hooks['tool.execute.before'](
        { tool: 'write', sessionID: 's', callID: 'c' },
        undefined as unknown as { args: unknown },
      ),
    ).rejects.toThrow(/fail closed/);
  });
});
