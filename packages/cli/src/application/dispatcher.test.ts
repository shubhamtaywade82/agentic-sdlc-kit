// packages/cli/src/application/dispatcher.test.ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDispatcher } from './dispatcher.js';
import { ClaudeCodeProvider, OpenCodeProvider } from './agent/index.js';
import { VERSION } from './version.js';
import type { CommandContext } from '../commands/types.js';

const makeCtx = (
  argv: ReadonlyArray<string>,
): CommandContext & { out: string[]; err: string[] } => {
  const out: string[] = [];
  const err: string[] = [];
  return {
    argv,
    cwd: '/tmp',
    stdout: (s) => void out.push(s),
    stderr: (s) => void err.push(s),
    out,
    err,
  };
};

describe('dispatcher', () => {
  it('handles --version', async () => {
    const { dispatch } = createDispatcher();
    const ctx = makeCtx(['--version']);
    const r = await dispatch(ctx);
    expect(r.exitCode).toBe(0);
    expect(r.message).toBe(VERSION);
    expect(r.command).toBe('version');
  });

  it('handles -v', async () => {
    const { dispatch } = createDispatcher();
    const ctx = makeCtx(['-v']);
    const r = await dispatch(ctx);
    expect(r.exitCode).toBe(0);
    expect(r.message).toBe(VERSION);
  });

  it('handles --help', async () => {
    const { dispatch } = createDispatcher();
    const ctx = makeCtx(['--help']);
    const r = await dispatch(ctx);
    expect(r.exitCode).toBe(0);
    expect(r.command).toBe('help');
    // help text mentions the registered commands
    expect(ctx.out[0]).toContain('kit — Agentic SDLC Kit');
    expect(ctx.out[0]).toContain('version');
    expect(ctx.out[0]).toContain('doctor');
    expect(ctx.out[0]).toContain('inspect');
    expect(ctx.out[0]).toContain('init');
    expect(ctx.out[0]).toContain('validate-spec');
    expect(ctx.out[0]).toContain('validate-plan');
    expect(ctx.out[0]).toContain('verify');
    expect(ctx.out[0]).toContain('feature');
    expect(ctx.out[0]).toContain('new');
    expect(ctx.out[0]).toContain('fix');
    expect(ctx.out[0]).toContain('install');
    expect(ctx.out[0]).toContain('memory');
    expect(ctx.out[0]).toContain('evolve');
    expect(ctx.out[0]).toContain('help');
  });

  it('handles no args as help', async () => {
    const { dispatch } = createDispatcher();
    const ctx = makeCtx([]);
    const r = await dispatch(ctx);
    expect(r.exitCode).toBe(0);
    expect(r.command).toBe('help');
  });

  it('dispatches <cmd> --help to the command, not the global help (DX-04)', async () => {
    const { dispatch } = createDispatcher();
    // mcp has its own --help handler with per-command usage.
    const ctx = makeCtx(['mcp', '--help']);
    const r = await dispatch(ctx);
    expect(r.exitCode).toBe(0);
    expect(r.command).toBe('mcp');
    expect(ctx.out[0]).not.toContain('kit — Agentic SDLC Kit'); // global help NOT shown
  });

  it('falls back to global help when a silent command ignores --help (DX-04)', async () => {
    const { dispatch, registry } = createDispatcher();
    // A command that writes nothing and exits 0: the fallback must engage.
    registry.register({
      name: 'silent',
      summary: 'silent stub',
      run: () => ({ exitCode: 0 }),
    });
    const ctx = makeCtx(['silent', '--help']);
    const r = await dispatch({ ...ctx, argv: ['silent', '--help'] });
    expect(r.exitCode).toBe(0);
    expect(r.command).toBe('silent');
    expect(ctx.out[0]).toContain('kit — Agentic SDLC Kit');
  });

  it('does not append global help when the command already printed usage (DX-04)', async () => {
    const { dispatch, registry } = createDispatcher();
    registry.register({
      name: 'loud',
      summary: 'stub that prints',
      run: (c) => {
        c.stdout('LOUD USAGE\n');
        return { exitCode: 0 };
      },
    });
    const ctx = makeCtx(['loud', '--help']);
    const r = await dispatch({ ...ctx, argv: ['loud', '--help'] });
    expect(r.exitCode).toBe(0);
    expect(ctx.out.length).toBe(1); // only the command's own output
    expect(ctx.out[0]).toBe('LOUD USAGE\n');
  });

  it('kit uninstall --help shows usage and never reaches removal (DX-04)', async () => {
    const { dispatch } = createDispatcher();
    const ctx = makeCtx(['uninstall', '--help']);
    const r = await dispatch(ctx);
    expect(r.exitCode).toBe(0);
    expect(r.command).toBe('uninstall');
    expect(ctx.out[0]).toContain('kit uninstall');
    // removal path would start with manifest reading and stderr errors
    expect(ctx.err.length).toBe(0);
  });

  it('dispatches the doctor command', async () => {
    const { dispatch } = createDispatcher();
    const ctx = makeCtx(['doctor']);
    const r = await dispatch(ctx);
    expect(r.exitCode).toBe(0);
    expect(r.command).toBe('doctor');
    expect(ctx.out[0]).toContain(`kit ${VERSION}`);
    expect(ctx.out[0]).toContain('node');
  });

  it('rejects unknown commands with exit code 1', async () => {
    const { dispatch } = createDispatcher();
    const ctx = makeCtx(['bogus']);
    const r = await dispatch(ctx);
    expect(r.exitCode).toBe(1);
    expect(r.command).toBe('bogus');
    expect(ctx.err[0]).toContain("unknown command 'bogus'");
  });
});

// The docs quote the command count in prose; it drifted (16 vs 17 vs the real
// registry size) because nothing tied them together. This does.
describe('documented command count', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
  it.each([
    ['README.md', /\((\d+) commands\)/],
    ['README.md', /provides (\d+) commands/],
    ['AGENTS.md', /\((\d+) commands\)/],
  ])('%s states the registry size (%s)', (file, re) => {
    const size = createDispatcher().registry.list().length;
    const match = re.exec(readFileSync(path.join(root, file), 'utf8'));
    expect(match, `${file} must state the command count`).not.toBeNull();
    expect(Number(match![1])).toBe(size);
  });
});

describe('human-only registry (PORT-10, ADR-0040)', () => {
  afterEach(() => { delete process.env['KIT_HOST']; vi.restoreAllMocks(); });

  it('refuses a declared agent host before dispatch, exit 3, touching nothing', async () => {
    const d = createDispatcher();
    process.env['KIT_HOST'] = 'claude-code';
    const ctx = makeCtx(['tune', 'apply', 'T-1', '--by', 'me', '--ref', 'PR#1']);
    const res = await d.dispatch(ctx);
    expect(res.exitCode).toBe(3);
    expect(ctx.err.join('')).toContain('HUMAN_ONLY');
    expect(res.command).toBe('tune');
  });

  it('accepts the same invocation from an undeclared (human) terminal', async () => {
    const d = createDispatcher();
    delete process.env['KIT_HOST'];
    // The command itself runs (and fails its own validation for the fake
    // id — the point is the registry did not refuse it).
    const ctx = makeCtx(['tune', 'apply', 'T-1', '--by', 'me', '--ref', 'PR#1']);
    const res = await d.dispatch(ctx);
    expect(res.exitCode).not.toBe(3);
  });

  it('leaves agent-callable subcommands alone', async () => {
    const d = createDispatcher();
    process.env['KIT_HOST'] = 'claude-code';
    const ctx = makeCtx(['tune', 'analyze']);
    const res = await d.dispatch(ctx);
    expect(res.exitCode).not.toBe(3);
    expect(ctx.err.join('')).not.toContain('HUMAN_ONLY');
  });

  it('the --host flag declares an agent too', async () => {
    const d = createDispatcher();
    const ctx = makeCtx(['lesson', 'activate', 'L-1', '--by', 'me', '--host', 'cursor']);
    const res = await d.dispatch(ctx);
    expect(res.exitCode).toBe(3);
  });

  // Without --by the command itself exits 2, so exit 3 proves the dispatcher refused first.
  it.each(['activate', 'encode', 'reject'])('refuses lesson %s from a declared agent before dispatch', async (sub) => {
    process.env['KIT_HOST'] = 'claude-code';
    const ctx = makeCtx(['lesson', sub, 'L-1']);
    const res = await createDispatcher().dispatch(ctx);
    expect(res.exitCode).toBe(3);
    expect(ctx.err.join('')).toContain('HUMAN_ONLY');
  });

  describe('flag-gated entry: elicit --exempt', () => {
    // `--exempt` is not the first positional: the feature id is. The
    // registry must match on the flag itself, or the outer belt never fires.
    it('refuses an agent-declared exemption before dispatch, exit 3, touching nothing', async () => {
      const d = createDispatcher();
      process.env['KIT_HOST'] = 'claude-code';
      const ctx = makeCtx(['elicit', 'FEATURE-001', '--exempt', '--reason', 'predates the gate']);
      const res = await d.dispatch(ctx);
      expect(res.exitCode).toBe(3);
      // The dispatcher's prefix is 'kit: '; the command's own refusal is 'kit elicit: '.
      // Asserting the prefix proves the registry refused, not the command.
      expect(ctx.err.join('')).toMatch(/^kit: HUMAN_ONLY/);
      expect(res.command).toBe('elicit');
    });

    it('refuses regardless of where --host sits relative to the feature id', async () => {
      const d = createDispatcher();
      const ctx = makeCtx(['elicit', '--host', 'claude-code', 'FEATURE-001', '--exempt', '--reason', 'predates the gate']);
      const res = await d.dispatch(ctx);
      expect(res.exitCode).toBe(3);
      expect(ctx.err.join('')).toMatch(/^kit: HUMAN_ONLY/);
    });

    it('lets a human reach the command; an invalid reason fails before any write', async () => {
      const d = createDispatcher();
      delete process.env['KIT_HOST'];
      const ctx = makeCtx(['elicit', 'FEATURE-001', '--exempt', '--reason', 'x']);
      const res = await d.dispatch(ctx);
      expect(res.exitCode).toBe(1);
      expect(ctx.err.join('')).not.toContain('HUMAN_ONLY');
    });

    it('leaves plain elicit (no --exempt) to an agent', async () => {
      const d = createDispatcher();
      process.env['KIT_HOST'] = 'claude-code';
      const ctx = makeCtx(['elicit', 'FEATURE-001']);
      const res = await d.dispatch(ctx);
      expect(res.exitCode).not.toBe(3);
      expect(ctx.err.join('')).not.toContain('HUMAN_ONLY');
    });
  });

  describe('flag-gated entry: --provider on a feature or fix run', () => {
    // A stub health check ends the run at the provider gate, so no OpenCode process can start.
    const stubOpenCodeHealth = () =>
      vi.spyOn(OpenCodeProvider.prototype, 'healthCheck').mockResolvedValue({ available: false, message: 'stubbed' });

    it('refuses an agent declared with --host before any provider starts', async () => {
      const healthCheck = stubOpenCodeHealth();
      const ctx = makeCtx(['feature', 'FEATURE-001', 'run', '--provider', 'opencode', '--host', 'claude-code']);
      const res = await createDispatcher().dispatch(ctx);
      expect(res.exitCode).toBe(3);
      expect(ctx.err.join('')).toMatch(/^kit: HUMAN_ONLY/);
      expect(healthCheck).not.toHaveBeenCalled();
    });

    it.each([
      ['feature', 'FEATURE-001'],
      ['fix', 'BUG-1'],
    ])('refuses `kit %s %s run --provider` from a declared agent before any provider starts', async (command, id) => {
      process.env['KIT_HOST'] = 'claude-code';
      const healthCheck = stubOpenCodeHealth();
      const ctx = makeCtx([command, id, 'run', '--provider', 'opencode']);
      const res = await createDispatcher().dispatch(ctx);
      expect(res.exitCode).toBe(3);
      expect(ctx.err.join('')).toMatch(/^kit: HUMAN_ONLY/);
      expect(healthCheck).not.toHaveBeenCalled();
    });

    it('lets a human reach the provider gate', async () => {
      delete process.env['KIT_HOST'];
      const healthCheck = stubOpenCodeHealth();
      const ctx = makeCtx(['feature', 'FEATURE-001', 'run', '--provider', 'opencode']);
      await createDispatcher().dispatch(ctx);
      expect(ctx.err.join('')).not.toContain('HUMAN_ONLY');
      expect(healthCheck).toHaveBeenCalledTimes(1);
    });

    it('leaves a run on the default provider to a declared agent', async () => {
      process.env['KIT_HOST'] = 'claude-code';
      const healthCheck = vi.spyOn(ClaudeCodeProvider.prototype, 'healthCheck').mockResolvedValue({ available: false, message: 'stubbed' });
      const ctx = makeCtx(['feature', 'FEATURE-001', 'run']);
      await createDispatcher().dispatch(ctx);
      expect(ctx.err.join('')).not.toContain('HUMAN_ONLY');
      expect(healthCheck).toHaveBeenCalledTimes(1);
    });
  });
});
