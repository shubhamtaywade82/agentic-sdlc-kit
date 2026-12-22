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
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WorkRouteSchema } from '@agentic-sdlc-kit/contracts';
import { createWorkCommand } from './work.js';
import type { CommandContext } from './types.js';

const run = promisify(execFile);
let root = '';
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

async function writeProfile(text: string): Promise<void> {
  await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
  await fs.writeFile(path.join(root, '.ai-kit', 'project.yml'), text);
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-work-cli-'));
  await run('git', ['init', '-q', '-b', 'main'], { cwd: root });
  out = [];
  err = [];
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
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

describe('kit work route: project strictness (ADR-0052)', () => {
  const routeJson = async (...words: string[]) => {
    out = [];
    const r = await createWorkCommand().run(ctx(['route', ...words, '--json']));
    expect(r.exitCode).toBe(0);
    return WorkRouteSchema.parse(JSON.parse(out.join('')));
  };

  it('reports the lockdown the project profile declares', async () => {
    await writeProfile(profileYaml('lockdown'));
    const route = await routeJson('Fix', 'the', 'login', 'bug');
    expect(route.posture.strictness).toBe('lockdown');
  });

  it('reports advisory when the profile is silent on strictness', async () => {
    await writeProfile(profileYaml());
    expect((await routeJson('Fix', 'the', 'login', 'bug')).posture.strictness).toBe('advisory');
  });

  it('reports advisory when the project has no profile', async () => {
    expect((await routeJson('Fix', 'the', 'login', 'bug')).posture.strictness).toBe('advisory');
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
});
