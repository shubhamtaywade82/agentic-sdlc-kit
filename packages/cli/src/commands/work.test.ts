// packages/cli/src/commands/work.test.ts
//
// `kit work route` (ADR-0052): report mode, the WorkRoute JSON, and the
// UserPromptSubmit hook mode, which must always exit 0 and print nothing on
// any error.
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkOutcomeSchema, WorkRouteSchema } from '@agentic-sdlc-kit/contracts';
import { readonlyBaselinePath } from '../application/work/readonly.js';
import { createWorkCommand } from './work.js';
import type { CommandContext } from './types.js';

const run = promisify(execFile);
let root = '';
let kitConfigHome = '';
let out: string[] = [];
let err: string[] = [];

function ctx(argv: readonly string[]): CommandContext {
  return {
    argv,
    cwd: root,
    stdout: (t: string) => out.push(t),
    stderr: (t: string) => err.push(t),
  } as unknown as CommandContext;
}

/** A hand-written project profile; `strictness` is written only when given. */
function profileYaml(strictness?: string): string {
  return [
    'schemaVersion: 1',
    'name: demo-library',
    'kind: library',
    'stack:',
    '  - node-typescript',
    'commands: {}',
    ...(strictness === undefined ? [] : [`strictness: ${strictness}`]),
    '',
  ].join('\n');
}

/** Trusted Kit config: the user's global config.yml, outside the repository. */
async function writeKitConfig(text: string): Promise<void> {
  const dir = path.join(kitConfigHome, 'agentic-sdlc-kit');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'config.yml'), text);
}

async function writeProfile(text: string): Promise<void> {
  await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
  await fs.writeFile(path.join(root, '.ai-kit', 'project.yml'), text);
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-work-cli-'));
  await run('git', ['init', '-q', '-b', 'main'], { cwd: root });
  // Never read the developer's real Kit config.
  kitConfigHome = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-work-config-'));
  vi.stubEnv('XDG_CONFIG_HOME', kitConfigHome);
  out = [];
  err = [];
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await fs.rm(root, { recursive: true, force: true });
  await fs.rm(kitConfigHome, { recursive: true, force: true });
});

describe('kit work route (report mode)', () => {
  it('prints the route with recipe, hard denies and limitations', async () => {
    const r = await createWorkCommand().run(ctx(['route', 'Refactor', 'the', 'billing', 'module']));
    expect(r.exitCode).toBe(0);
    const text = out.join('');
    expect(text).toMatch(/Work kinds: refactor/);
    expect(text).toMatch(/Verify by: characterization/);
    expect(text).toMatch(/Always refused, whatever the route:/);
  });

  it('--json prints a valid WorkRoute', async () => {
    const r = await createWorkCommand().run(
      ctx(['route', 'Spike', 'a', 'Redis', 'cache', '--json']),
    );
    expect(r.exitCode).toBe(0);
    const route = WorkRouteSchema.parse(JSON.parse(out.join('')));
    expect(route.kinds[0]?.kind).toBe('spike');
    expect(route.maturity).toBe('experimental');
  });

  it('reads attachments: a pasted stack trace routes to debug', async () => {
    await fs.writeFile(path.join(root, 'trace.txt'), 'Error: x\n    at f (src/a.ts:1:2)\n');
    const r = await createWorkCommand().run(
      ctx(['route', 'help', '--attach', 'trace.txt', '--json']),
    );
    expect(r.exitCode).toBe(0);
    expect(JSON.parse(out.join('')).kinds[0].kind).toBe('debug');
  });

  it('refuses a missing request, an unknown option and an unreadable attachment', async () => {
    expect((await createWorkCommand().run(ctx(['route']))).exitCode).toBe(2);
    expect((await createWorkCommand().run(ctx(['route', 'x', '--force']))).exitCode).toBe(2);
    expect(
      (await createWorkCommand().run(ctx(['route', 'x', '--attach', 'nope.txt']))).exitCode,
    ).toBe(1);
    expect((await createWorkCommand().run(ctx(['launch']))).exitCode).toBe(2);
  });
});

describe('kit work route --hook (UserPromptSubmit)', () => {
  const hook = (stdin: string) =>
    createWorkCommand(async () => stdin).run(ctx(['route', '--hook']));

  it('prints the capped brief for the prompt', async () => {
    const r = await hook(
      JSON.stringify({ prompt: 'Why is the checkout test failing?', cwd: root }),
    );
    expect(r.exitCode).toBe(0);
    const brief = out.join('');
    expect(brief).toMatch(/advice, not a gate/);
    expect(brief).toMatch(/Work: debug/);
    expect(brief.length).toBeLessThanOrEqual(1201);
  });

  it('stays silent for slash commands, empty prompts and malformed input', async () => {
    for (const stdin of [
      JSON.stringify({ prompt: '/review' }),
      JSON.stringify({ prompt: '   ' }),
      'not json',
      JSON.stringify({ text: 'no prompt key' }),
      '',
    ]) {
      expect((await hook(stdin)).exitCode).toBe(0);
    }
    expect(out.join('')).toBe('');
  });

  it('fails open when routing throws', async () => {
    const r = await createWorkCommand(async () => {
      throw new Error('stdin exploded');
    }).run(ctx(['route', '--hook']));
    expect(r.exitCode).toBe(0);
    expect(out.join('')).toBe('');
  });

  it('stays silent when the project profile does not validate, rather than report a guess', async () => {
    await writeProfile(profileYaml('relaxed'));
    const r = await hook(
      JSON.stringify({ prompt: 'Why is the checkout test failing?', cwd: root }),
    );
    expect(r.exitCode).toBe(0);
    expect(out.join('')).toBe('');
  });
});

describe('kit work route: strictness from trusted Kit config (ADR-0052, UEO-G1)', () => {
  const routeJson = async (...words: string[]) => {
    out = [];
    const r = await createWorkCommand().run(ctx(['route', ...words, '--json']));
    expect(r.exitCode).toBe(0);
    return WorkRouteSchema.parse(JSON.parse(out.join('')));
  };
  const fixRoute = () => routeJson('Fix', 'the', 'login', 'bug');

  it('reports enforced, not advisory, when neither Kit config nor the project sets strictness', async () => {
    expect((await fixRoute()).posture.strictness).toBe('enforced');
  });

  it('reports enforced when the profile is silent on strictness', async () => {
    await writeProfile(profileYaml());
    expect((await fixRoute()).posture.strictness).toBe('enforced');
  });

  it('takes the strictness trusted Kit config sets, advisory included', async () => {
    await writeKitConfig('strictness: advisory\n');
    expect((await fixRoute()).posture.strictness).toBe('advisory');
  });

  it('ignores a profile that asks to loosen the default to advisory, and says so', async () => {
    await writeProfile(profileYaml('advisory'));
    const route = await fixRoute();
    expect(route.posture.strictness).toBe('enforced');
    expect(route.limitations.join('\n')).toMatch(
      /project\.yml asks for strictness advisory.*can only tighten.*enforced/,
    );
  });

  it('ignores a profile that asks to loosen a Kit lockdown', async () => {
    await writeKitConfig('strictness: lockdown\n');
    await writeProfile(profileYaml('advisory'));
    expect((await fixRoute()).posture.strictness).toBe('lockdown');
  });

  it('lets the profile tighten trusted Kit config', async () => {
    await writeKitConfig('strictness: advisory\n');
    await writeProfile(profileYaml('lockdown'));
    const route = await fixRoute();
    expect(route.posture.strictness).toBe('lockdown');
    expect(route.limitations.join('\n')).not.toMatch(/asks for strictness/);
  });

  it('prints the strictness in the report', async () => {
    await writeProfile(profileYaml('lockdown'));
    out = [];
    await createWorkCommand().run(ctx(['route', 'Fix', 'the', 'login', 'bug']));
    expect(out.join('')).toMatch(/Strictness: lockdown/);
  });

  it('refuses a profile whose strictness is outside the vocabulary, instead of reporting advisory', async () => {
    await writeProfile(profileYaml('relaxed'));
    const r = await createWorkCommand().run(ctx(['route', 'Fix', 'the', 'login', 'bug']));
    expect(r.exitCode).toBe(1);
    expect(out.join('')).toBe('');
    expect(err.join('')).toMatch(/project\.yml is invalid: strictness/);
  });

  it('refuses the route when trusted Kit config names a strictness outside the vocabulary', async () => {
    await writeKitConfig('strictness: relaxed\n');
    const r = await createWorkCommand().run(ctx(['route', 'Fix', 'the', 'login', 'bug']));
    expect(r.exitCode).toBe(1);
    expect(out.join('')).toBe('');
    expect(err.join('')).toMatch(/config\.yml is invalid: strictness/);
  });

  it('refuses the route when trusted Kit config cannot be parsed, instead of reporting advisory', async () => {
    await writeKitConfig('strictness: [advisory\n');
    const r = await createWorkCommand().run(ctx(['route', 'Fix', 'the', 'login', 'bug']));
    expect(r.exitCode).toBe(1);
    expect(out.join('')).toBe('');
    expect(err.join('')).toMatch(/config\.yml is not valid YAML/);
  });

  it('refuses the route when trusted Kit config cannot be read', async () => {
    // A directory where the file should be: readable by no one, root included.
    await fs.mkdir(path.join(kitConfigHome, 'agentic-sdlc-kit', 'config.yml'), { recursive: true });
    const r = await createWorkCommand().run(ctx(['route', 'Fix', 'the', 'login', 'bug']));
    expect(r.exitCode).toBe(1);
    expect(out.join('')).toBe('');
    expect(err.join('')).toMatch(/cannot read the global config/);
  });
});

describe('kit work explain', () => {
  beforeEach(async () => {
    await fs.writeFile(path.join(root, 'app.ts'), 'export const x = 1;\n');
    await fs.writeFile(path.join(root, 'auth.ts'), 'export const a = 1;\nexport const b = 2;\n');
    await run('git', [
      '-C',
      root,
      '-c',
      'user.email=t@example.invalid',
      '-c',
      'user.name=t',
      'add',
      '.',
      '--',
      'app.ts',
      'auth.ts',
    ]);
    await run('git', [
      '-C',
      root,
      '-c',
      'user.email=t@example.invalid',
      '-c',
      'user.name=t',
      'commit',
      '-q',
      '-m',
      'base',
    ]);
  });

  it('prints a route whose primary kind is explain and records a fingerprint', async () => {
    const r = await createWorkCommand().run(
      ctx(['explain', 'Explain', 'how', 'authentication', 'works.']),
    );
    expect(r.exitCode).toBe(0);
    const text = out.join('');
    expect(text).toMatch(/Work kinds: explain/);
    expect(text).toMatch(/Recorded the working tree:/);
  });

  it('with --json prints the route and the fingerprint count', async () => {
    const r = await createWorkCommand().run(
      ctx(['explain', 'Explain', 'how', 'authentication', 'works.', '--json']),
    );
    expect(r.exitCode).toBe(0);
    const parsed = JSON.parse(out.join('')) as {
      route: { kinds: { kind: string }[] };
      recorded: { files: number };
    };
    expect(parsed.route.kinds[0]?.kind).toBe('explain');
    expect(parsed.recorded.files).toBeGreaterThan(0);
  });

  it('prints the route and states that readonly start is not run for a write kind', async () => {
    const r = await createWorkCommand().run(ctx(['explain', 'Implement', 'a', 'new', 'feature.']));
    expect(r.exitCode).toBe(0);
    const text = out.join('');
    expect(text).toMatch(/Work kinds: feature/);
    expect(text).toMatch(/readonly start is not run/);
  });

  it('prints the usage text and exits 2 when no request is given', async () => {
    const r = await createWorkCommand().run(ctx(['explain']));
    expect(r.exitCode).toBe(2);
    expect(err.join('')).toContain('Usage: kit work');
  });

  it('prints the error and exits 1 for an unreadable attachment', async () => {
    const r = await createWorkCommand().run(ctx(['explain', 'x', '--attach', 'nope.txt']));
    expect(r.exitCode).toBe(1);
    expect(err.join('')).toMatch(/cannot read|unreadable/i);
  });

  describe('outcome record', () => {
    const storedRoute = async (): Promise<{ requestId: string }> =>
      (JSON.parse(await fs.readFile(readonlyBaselinePath(root), 'utf8')) as {
        route: { requestId: string };
      }).route;

    const recordedOutcome = async (): Promise<unknown> => {
      const { requestId } = await storedRoute();
      const dir = path.join(path.dirname(readonlyBaselinePath(root)), 'work-outcomes');
      return JSON.parse(await fs.readFile(path.join(dir, `${requestId}.json`), 'utf8'));
    };

    beforeEach(async () => {
      await createWorkCommand().run(ctx(['explain', 'Explain how authentication works.']));
      out = [];
    });

    it('kit work explain stores the route in the baseline', async () => {
      expect(await storedRoute()).toEqual({
        requestId: expect.stringMatching(/^work-\d+$/),
        kind: 'explain',
        maturity: 'exploratory',
        verification: 'evidence-citations',
      });
    });

    it('kit work readonly verify --explanation writes state/work-outcomes/<requestId>.json', async () => {
      const explanation = path.join(kitConfigHome, 'explanation.md');
      await fs.writeFile(explanation, 'Authentication is in auth.ts:2.');
      const r = await createWorkCommand().run(
        ctx(['readonly', 'verify', '--explanation', explanation, '--json']),
      );
      expect(r.exitCode).toBe(0);
      const outcome = WorkOutcomeSchema.parse(await recordedOutcome());
      expect(outcome).toMatchObject({ status: 'completed', kind: 'explain', maturity: 'exploratory' });
      expect((JSON.parse(out.join('')) as { outcome: unknown }).outcome).toEqual(outcome);
    });

    it('verify without --explanation still exits 0 and records partially-completed', async () => {
      const r = await createWorkCommand().run(ctx(['readonly', 'verify']));
      expect(r.exitCode).toBe(0);
      expect(out.join('')).toContain('Outcome: partially-completed');
      expect(await recordedOutcome()).toMatchObject({ status: 'partially-completed' });
    });

    it('a governed repair leaves no route, so verify records no outcome', async () => {
      await createWorkCommand().run(ctx(['repair', 'Fix the bug in the login form.']));
      out = [];
      const r = await createWorkCommand().run(ctx(['readonly', 'verify', '--json']));
      expect(r.exitCode).toBe(0);
      expect((JSON.parse(out.join('')) as { outcome: unknown }).outcome).toBeNull();
      expect(await storedRoute()).toBeUndefined();
    });

    it.each([
      ['explain', 'Fix the bug in the login form.'],
      ['improve', 'Fix the bug in the login form.'],
    ])(
      'a later %s request that is not read-only clears the stored route',
      async (subcommand, text) => {
        await createWorkCommand().run(ctx([subcommand, text]));
        out = [];
        const r = await createWorkCommand().run(ctx(['readonly', 'verify', '--json']));
        expect(r.exitCode).toBe(0);
        expect((JSON.parse(out.join('')) as { outcome: unknown }).outcome).toBeNull();
        expect(await storedRoute()).toBeUndefined();
      },
    );
  });
});

describe('kit work orchestrate', () => {
  it('prints parseable JSON with --json', async () => {
    const r = await createWorkCommand().run(
      ctx(['orchestrate', 'Explain', 'how', 'routing', 'works', '--json']),
    );
    expect(r.exitCode).toBe(0);
    const parsed = JSON.parse(out.join('')) as Record<string, unknown>;
    expect(parsed).toHaveProperty('intent');
    expect(parsed).toHaveProperty('context');
    expect(parsed).toHaveProperty('plan');
    expect(parsed).toHaveProperty('evidence');
    expect(out.join('').includes('\\n')).toBe(false);
  });

  it('reports a missing request on stderr with a real newline', async () => {
    const r = await createWorkCommand().run(ctx(['orchestrate']));
    expect(r.exitCode).toBe(2);
    const text = err.join('');
    expect(text.startsWith('kit work orchestrate: ')).toBe(true);
    expect(text.includes('\\n')).toBe(false);
    expect(text.endsWith('\n')).toBe(true);
  });

  it('lists orchestrate in the usage text', async () => {
    await createWorkCommand().run(ctx(['orchestrate']));
    expect(err.join('')).toMatch(/kit work orchestrate <request…>/);
  });
});

describe('kit work repair', () => {
  beforeEach(async () => {
    await fs.writeFile(path.join(root, 'app.ts'), 'export const x = 1;\n');
    await fs.writeFile(path.join(root, 'auth.ts'), 'export const a = 1;\nexport const b = 2;\n');
    await run('git', [
      '-C',
      root,
      '-c',
      'user.email=t@example.invalid',
      '-c',
      'user.name=t',
      'add',
      '.',
      '--',
      'app.ts',
      'auth.ts',
    ]);
    await run('git', [
      '-C',
      root,
      '-c',
      'user.email=t@example.invalid',
      '-c',
      'user.name=t',
      'commit',
      '-q',
      '-m',
      'base',
    ]);
  });

  it('prints a route whose primary kind is fix and records a fingerprint', async () => {
    const r = await createWorkCommand().run(ctx(['repair', 'Fix', 'this', 'defect.']));
    expect(r.exitCode).toBe(0);
    const text = out.join('');
    expect(text).toMatch(/Work kinds: fix/);
    expect(text).toMatch(/Recorded the working tree:/);
  });

  it('with --json prints the route and the fingerprint count', async () => {
    const r = await createWorkCommand().run(ctx(['repair', 'Fix', 'this', 'defect.', '--json']));
    expect(r.exitCode).toBe(0);
    const parsed = JSON.parse(out.join('')) as {
      route: { kinds: { kind: string }[] };
      recorded: { files: number };
    };
    expect(parsed.route.kinds[0]?.kind).toBe('fix');
    expect(parsed.recorded.files).toBeGreaterThan(0);
  });

  it('prints the route and states that readonly start is not run for a non-defect request', async () => {
    const r = await createWorkCommand().run(ctx(['repair', 'Implement', 'a', 'new', 'feature.']));
    expect(r.exitCode).toBe(0);
    const text = out.join('');
    expect(text).toMatch(/Work kinds: feature/);
    expect(text).toMatch(/readonly start is not run/);
  });

  it('should print a next step that can pass after a real change when repair', async () => {
    const r = await createWorkCommand().run(ctx(['repair', 'Fix', 'this', 'defect.']));
    expect(r.exitCode).toBe(0);
    await fs.appendFile(path.join(root, 'app.ts'), '// changed after the route\n');
    const text = out.join('');
    expect(text).toContain('kit fix <BUG-ID>');
    expect(text).not.toContain('kit work readonly verify');
  });

  it('prints the usage text and exits 2 when no request is given', async () => {
    const r = await createWorkCommand().run(ctx(['repair']));
    expect(r.exitCode).toBe(2);
    expect(err.join('')).toContain('Usage: kit work');
  });

  it('prints the error and exits 1 for an unreadable attachment', async () => {
    const r = await createWorkCommand().run(ctx(['repair', 'x', '--attach', 'nope.txt']));
    expect(r.exitCode).toBe(1);
    expect(err.join('')).toMatch(/cannot read|unreadable/i);
  });

  it('decides governance from the route posture: enforced by default', async () => {
    const r = await createWorkCommand().run(ctx(['repair', 'Fix', 'this', 'defect.', '--json']));
    expect(r.exitCode).toBe(0);
    const parsed = JSON.parse(out.join('')) as {
      governance: { verdict: string; auditLine: string };
    };
    expect(parsed.governance.auditLine).toContain('enforced decision');
    expect(parsed.governance.verdict).toBe('ALLOW');
  });

  it('decides governance from the route posture: lockdown from trusted Kit config', async () => {
    await writeKitConfig('strictness: lockdown\n');
    const r = await createWorkCommand().run(ctx(['repair', 'Fix', 'this', 'defect.', '--json']));
    expect(r.exitCode).toBe(0);
    const parsed = JSON.parse(out.join('')) as {
      governance: { verdict: string; auditLine: string };
    };
    expect(parsed.governance.auditLine).toContain('lockdown decision');
  });
});

// `kit work orchestrate` (#421) routes the request too, so it must take
// strictness the same way and refuse the same way (UEO-G1).
describe('kit work orchestrate: trusted Kit config (UEO-G1)', () => {
  it('runs when trusted Kit config is valid', async () => {
    await writeKitConfig('strictness: enforced\n');
    const r = await createWorkCommand().run(
      ctx(['orchestrate', 'Fix', 'the', 'login', 'bug', '--json']),
    );
    expect(r.exitCode).toBe(0);
  });

  it('refuses when trusted Kit config names a strictness outside the vocabulary', async () => {
    await writeKitConfig('strictness: relaxed\n');
    const r = await createWorkCommand().run(
      ctx(['orchestrate', 'Fix', 'the', 'login', 'bug', '--json']),
    );
    expect(r.exitCode).toBe(1);
    expect(out.join('')).toBe('');
    expect(err.join('')).toMatch(/config\.yml is invalid: strictness/);
  });

  it('refuses when trusted Kit config cannot be read', async () => {
    await fs.mkdir(path.join(kitConfigHome, 'agentic-sdlc-kit', 'config.yml'), { recursive: true });
    const r = await createWorkCommand().run(
      ctx(['orchestrate', 'Fix', 'the', 'login', 'bug', '--json']),
    );
    expect(r.exitCode).toBe(1);
    expect(err.join('')).toMatch(/cannot read the global config/);
  });
});

describe('kit work improve', () => {
  beforeEach(async () => {
    await fs.writeFile(path.join(root, 'app.ts'), 'export const x = 1;\n');
    await fs.writeFile(path.join(root, 'auth.ts'), 'export const a = 1;\nexport const b = 2;\n');
    await run('git', [
      '-C',
      root,
      '-c',
      'user.email=t@example.invalid',
      '-c',
      'user.name=t',
      'add',
      '.',
      '--',
      'app.ts',
      'auth.ts',
    ]);
    await run('git', [
      '-C',
      root,
      '-c',
      'user.email=t@example.invalid',
      '-c',
      'user.name=t',
      'commit',
      '-q',
      '-m',
      'base',
    ]);
  });

  it('prints a route whose primary kind is refactor and records a fingerprint', async () => {
    const r = await createWorkCommand().run(
      ctx([
        'improve',
        'Refactor',
        'this',
        'module',
        'without',
        'changing',
        'its',
        'public',
        'API.',
      ]),
    );
    expect(r.exitCode).toBe(0);
    const text = out.join('');
    expect(text).toMatch(/Work kinds: refactor/);
    expect(text).toMatch(/Recorded the working tree:/);
  });

  it('with --json prints the route and the fingerprint count', async () => {
    const r = await createWorkCommand().run(
      ctx([
        'improve',
        'Refactor',
        'this',
        'module',
        'without',
        'changing',
        'its',
        'public',
        'API.',
        '--json',
      ]),
    );
    expect(r.exitCode).toBe(0);
    const parsed = JSON.parse(out.join('')) as {
      route: { kinds: { kind: string }[] };
      recorded: { files: number };
    };
    expect(parsed.route.kinds[0]?.kind).toBe('refactor');
    expect(parsed.recorded.files).toBeGreaterThan(0);
  });

  it('prints the route and states that readonly start is not run for a non-improvement request', async () => {
    const r = await createWorkCommand().run(ctx(['improve', 'Implement', 'a', 'new', 'feature.']));
    expect(r.exitCode).toBe(0);
    const text = out.join('');
    expect(text).toMatch(/Work kinds: feature/);
    expect(text).toMatch(/readonly start is not run/);
  });

  it('should print a next step that can pass after a real change when improve', async () => {
    const r = await createWorkCommand().run(
      ctx([
        'improve',
        'Refactor',
        'this',
        'module',
        'without',
        'changing',
        'its',
        'public',
        'API.',
      ]),
    );
    expect(r.exitCode).toBe(0);
    await fs.appendFile(path.join(root, 'app.ts'), '// changed after the route\n');
    const text = out.join('');
    expect(text).toContain('run kit verify before and after the change');
    expect(text).toContain('kit verify');
    expect(text).not.toContain('kit work readonly verify');
  });

  it('prints the usage text and exits 2 when no request is given', async () => {
    const r = await createWorkCommand().run(ctx(['improve']));
    expect(r.exitCode).toBe(2);
    expect(err.join('')).toContain('Usage: kit work');
  });

  it('prints the error and exits 1 for an unreadable attachment', async () => {
    const r = await createWorkCommand().run(ctx(['improve', 'x', '--attach', 'nope.txt']));
    expect(r.exitCode).toBe(1);
    expect(err.join('')).toMatch(/cannot read|unreadable/i);
  });
});

describe('kit work experiment', () => {
  beforeEach(async () => {
    await fs.writeFile(path.join(root, 'app.ts'), 'export const x = 1;\n');
    await fs.writeFile(path.join(root, 'auth.ts'), 'export const a = 1;\nexport const b = 2;\n');
    await run('git', [
      '-C',
      root,
      '-c',
      'user.email=t@example.invalid',
      '-c',
      'user.name=t',
      'add',
      '.',
      '--',
      'app.ts',
      'auth.ts',
    ]);
    await run('git', [
      '-C',
      root,
      '-c',
      'user.email=t@example.invalid',
      '-c',
      'user.name=t',
      'commit',
      '-q',
      '-m',
      'base',
    ]);
  });

  it('prints a route whose primary kind is poc without recording a read-only baseline', async () => {
    const r = await createWorkCommand().run(
      ctx([
        'experiment',
        'Create',
        'a',
        'bounded',
        'POC',
        'to',
        'test',
        'whether',
        'this',
        'approach',
        'satisfies',
        'the',
        'stated',
        'hypothesis.',
      ]),
    );
    expect(r.exitCode).toBe(0);
    const text = out.join('');
    expect(text).toMatch(/Work kinds: poc/);
    expect(text).not.toMatch(/Recorded the working tree:/);
  });

  it('with --json prints the route and the fingerprint count', async () => {
    const r = await createWorkCommand().run(
      ctx([
        'experiment',
        'Create',
        'a',
        'bounded',
        'POC',
        'to',
        'test',
        'whether',
        'this',
        'approach',
        'satisfies',
        'the',
        'stated',
        'hypothesis.',
        '--json',
      ]),
    );
    expect(r.exitCode).toBe(0);
    const parsed = JSON.parse(out.join('')) as {
      route: { kinds: { kind: string }[] };
      recorded?: unknown;
    };
    expect(parsed.route.kinds[0]?.kind).toBe('poc');
    expect(parsed).not.toHaveProperty('recorded');
  });

  it('should print a next step that can pass after a real change when experiment', async () => {
    const r = await createWorkCommand().run(
      ctx([
        'experiment',
        'Create',
        'a',
        'bounded',
        'POC',
        'to',
        'test',
        'whether',
        'this',
        'approach',
        'satisfies',
        'the',
        'stated',
        'hypothesis.',
      ]),
    );
    expect(r.exitCode).toBe(0);
    await fs.appendFile(path.join(root, 'app.ts'), '// changed after the route\n');
    const text = out.join('');
    expect(text).toContain('experiment notes');
    expect(text).toContain('kit verify');
    expect(text).not.toContain('kit work readonly verify');
    await expect(fs.access(readonlyBaselinePath(root))).rejects.toThrow();
  });

  it('prints the route and states that readonly start is not run for a non-experiment request', async () => {
    const r = await createWorkCommand().run(
      ctx(['experiment', 'Implement', 'a', 'new', 'feature.']),
    );
    expect(r.exitCode).toBe(0);
    const text = out.join('');
    expect(text).toMatch(/Work kinds: feature/);
    expect(text).toMatch(/readonly start is not run/);
  });

  it('prints the usage text and exits 2 when no request is given', async () => {
    const r = await createWorkCommand().run(ctx(['experiment']));
    expect(r.exitCode).toBe(2);
    expect(err.join('')).toContain('Usage: kit work');
  });

  it('prints the error and exits 1 for an unreadable attachment', async () => {
    const r = await createWorkCommand().run(ctx(['experiment', 'x', '--attach', 'nope.txt']));
    expect(r.exitCode).toBe(1);
    expect(err.join('')).toMatch(/cannot read|unreadable/i);
  });
});

describe('kit work feature', () => {
  beforeEach(async () => {
    await fs.writeFile(path.join(root, 'app.ts'), 'export const x = 1;\n');
    await fs.writeFile(path.join(root, 'auth.ts'), 'export const a = 1;\nexport const b = 2;\n');
    await run('git', [
      '-C',
      root,
      '-c',
      'user.email=t@example.invalid',
      '-c',
      'user.name=t',
      'add',
      '.',
      '--',
      'app.ts',
      'auth.ts',
    ]);
    await run('git', [
      '-C',
      root,
      '-c',
      'user.email=t@example.invalid',
      '-c',
      'user.name=t',
      'commit',
      '-q',
      '-m',
      'base',
    ]);
  });

  it('prints a route whose primary kind is feature and records a fingerprint', async () => {
    const r = await createWorkCommand().run(
      ctx([
        'feature',
        'Implement',
        'this',
        'feature',
        'using',
        'the',
        'repository’s',
        'existing',
        'conventions.',
      ]),
    );
    expect(r.exitCode).toBe(0);
    const text = out.join('');
    expect(text).toMatch(/Work kinds: feature/);
    expect(text).toMatch(/Recorded the working tree:/);
  });

  it('with --json prints the route and the fingerprint count', async () => {
    const r = await createWorkCommand().run(
      ctx([
        'feature',
        'Implement',
        'this',
        'feature',
        'using',
        'the',
        'repository’s',
        'existing',
        'conventions.',
        '--json',
      ]),
    );
    expect(r.exitCode).toBe(0);
    const parsed = JSON.parse(out.join('')) as {
      route: { kinds: { kind: string }[] };
      recorded: { files: number };
    };
    expect(parsed.route.kinds[0]?.kind).toBe('feature');
    expect(parsed.recorded.files).toBeGreaterThan(0);
  });

  it('prints the route and states that readonly start is not run for a non-feature request', async () => {
    const r = await createWorkCommand().run(
      ctx([
        'feature',
        'Refactor',
        'this',
        'module',
        'without',
        'changing',
        'its',
        'public',
        'API.',
      ]),
    );
    expect(r.exitCode).toBe(0);
    const text = out.join('');
    expect(text).toMatch(/Work kinds: refactor/);
    expect(text).toMatch(/readonly start is not run/);
  });

  it('should print a next step that can pass after a real change when feature', async () => {
    const r = await createWorkCommand().run(
      ctx([
        'feature',
        'Implement',
        'this',
        'feature',
        'using',
        'the',
        'repository’s',
        'existing',
        'conventions.',
      ]),
    );
    expect(r.exitCode).toBe(0);
    await fs.appendFile(path.join(root, 'app.ts'), '// changed after the route\n');
    const text = out.join('');
    expect(text).toContain('kit feature <FEATURE-ID> start');
    expect(text).not.toContain('kit work readonly verify');
  });

  it('prints the usage text and exits 2 when no request is given', async () => {
    const r = await createWorkCommand().run(ctx(['feature']));
    expect(r.exitCode).toBe(2);
    expect(err.join('')).toContain('Usage: kit work');
  });

  it('prints the error and exits 1 for an unreadable attachment', async () => {
    const r = await createWorkCommand().run(ctx(['feature', 'x', '--attach', 'nope.txt']));
    expect(r.exitCode).toBe(1);
    expect(err.join('')).toMatch(/cannot read|unreadable/i);
  });
});

describe('kit work review', () => {
  beforeEach(async () => {
    await fs.writeFile(path.join(root, 'app.ts'), 'export const x = 1;\n');
    await fs.writeFile(path.join(root, 'auth.ts'), 'export const a = 1;\nexport const b = 2;\n');
    await run('git', ['-C', root, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'add', '.', '--', 'app.ts', 'auth.ts']);
    await run('git', ['-C', root, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-q', '-m', 'base']);
  });

  it('prints a route whose primary kind is review and records a fingerprint', async () => {
    const r = await createWorkCommand().run(ctx(['review', 'Review', 'this', 'pull', 'request.']));
    expect(r.exitCode).toBe(0);
    const text = out.join('');
    expect(text).toMatch(/Work kinds: review/);
    expect(text).toMatch(/Recorded the working tree:/);
  });

  it('with --json prints the route and the fingerprint count', async () => {
    const r = await createWorkCommand().run(ctx(['review', 'Review', 'this', 'pull', 'request.', '--json']));
    expect(r.exitCode).toBe(0);
    const parsed = JSON.parse(out.join('')) as { route: { kinds: { kind: string }[] }; recorded: { files: number } };
    expect(parsed.route.kinds[0]?.kind).toBe('review');
    expect(parsed.recorded.files).toBeGreaterThan(0);
  });

  it('prints the route and states that readonly start is not run for a non-review request', async () => {
    const r = await createWorkCommand().run(ctx(['review', 'Implement', 'a', 'new', 'feature.']));
    expect(r.exitCode).toBe(0);
    const text = out.join('');
    expect(text).toMatch(/Work kinds: feature/);
    expect(text).toMatch(/readonly start is not run/);
  });

  it('prints the usage text and exits 2 when no request is given', async () => {
    const r = await createWorkCommand().run(ctx(['review']));
    expect(r.exitCode).toBe(2);
    expect(err.join('')).toContain('Usage: kit work');
  });

  it('prints the error and exits 1 for an unreadable attachment', async () => {
    const r = await createWorkCommand().run(ctx(['review', 'x', '--attach', 'nope.txt']));
    expect(r.exitCode).toBe(1);
    expect(err.join('')).toMatch(/cannot read|unreadable/i);
  });
});

describe('kit work review', () => {
  beforeEach(async () => {
    await fs.writeFile(path.join(root, 'app.ts'), 'export const x = 1;\n');
    await fs.writeFile(path.join(root, 'auth.ts'), 'export const a = 1;\nexport const b = 2;\n');
    await run('git', ['-C', root, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'add', '.', '--', 'app.ts', 'auth.ts']);
    await run('git', ['-C', root, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-q', '-m', 'base']);
  });

  it('prints a route whose primary kind is review and records a fingerprint', async () => {
    const r = await createWorkCommand().run(ctx(['review', 'Review', 'this', 'pull', 'request.']));
    expect(r.exitCode).toBe(0);
    const text = out.join('');
    expect(text).toMatch(/Work kinds: review/);
    expect(text).toMatch(/Recorded the working tree:/);
  });

  it('with --json prints the route and the fingerprint count', async () => {
    const r = await createWorkCommand().run(ctx(['review', 'Review', 'this', 'pull', 'request.', '--json']));
    expect(r.exitCode).toBe(0);
    const parsed = JSON.parse(out.join('')) as { route: { kinds: { kind: string }[] }; recorded: { files: number } };
    expect(parsed.route.kinds[0]?.kind).toBe('review');
    expect(parsed.recorded.files).toBeGreaterThan(0);
  });

  it('prints the route and states that readonly start is not run for a non-review request', async () => {
    const r = await createWorkCommand().run(ctx(['review', 'Implement', 'a', 'new', 'feature.']));
    expect(r.exitCode).toBe(0);
    const text = out.join('');
    expect(text).toMatch(/Work kinds: feature/);
    expect(text).toMatch(/readonly start is not run/);
  });

  it('prints the usage text and exits 2 when no request is given', async () => {
    const r = await createWorkCommand().run(ctx(['review']));
    expect(r.exitCode).toBe(2);
    expect(err.join('')).toContain('Usage: kit work');
  });

  it('prints the error and exits 1 for an unreadable attachment', async () => {
    const r = await createWorkCommand().run(ctx(['review', 'x', '--attach', 'nope.txt']));
    expect(r.exitCode).toBe(1);
    expect(err.join('')).toMatch(/cannot read|unreadable/i);
  });
});
