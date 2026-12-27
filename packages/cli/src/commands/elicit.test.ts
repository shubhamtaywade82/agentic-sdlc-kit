import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeTempDir, type TempDir } from '@agentic-sdlc-kit/testing';
import { elicitCommand } from './elicit.js';
import type { CommandContext } from './types.js';

const ctxFor = (argv: string[], cwd: string) => {
  const out: string[] = [];
  const err: string[] = [];
  const c: CommandContext & { out: string[]; err: string[] } = {
    argv,
    cwd,
    stdout: (s) => void out.push(s),
    stderr: (s) => void err.push(s),
    out,
    err,
  };
  return c;
};

const record = (cwd: string) =>
  path.join(cwd, 'docs', 'specifications', 'features', 'FEATURE-001', 'ELICITATION.json');

const exists = (p: string) => fs.access(p).then(() => true, () => false);

const BLOCKING_ANSWERS = {
  users: 'Merchants',
  done: 'Refund request returns 201 and a ledger row',
  'data-sensitivity': 'payment-data',
  'auth-change': 'no',
  'production-impact': 'yes',
  rollback: 'feature-flag',
};

describe('kit elicit', () => {
  let dir: TempDir;

  beforeEach(async () => {
    dir = await makeTempDir('kit-elicit-');
    await fs.mkdir(path.join(dir.path, '.ai-kit'), { recursive: true });
    await fs.writeFile(
      path.join(dir.path, '.ai-kit', 'project.yml'),
      'schemaVersion: 1\nname: shop\nstack:\n  - ruby-rails\ncommands: {}\n',
    );
  });
  afterEach(async () => dir.cleanup());

  // A host declared in the surrounding environment must not turn the human
  // invocations below into agent ones; the agent cases declare it with --host.
  beforeEach(() => {
    delete process.env['KIT_HOST'];
  });

  it('closes the gate and names the missing blocking questions', async () => {
    const c = ctxFor(['FEATURE-001', '--check'], dir.path);
    expect((await elicitCommand.run(c)).exitCode).toBe(1);
    expect(c.out.join('')).toMatch(/missing blocking answer: users/);
    expect(c.out.join('')).toMatch(/missing blocking answer: rails-surface/);
  });

  it('opens the gate once every applicable blocking question is answered by a user', async () => {
    const answers = path.join(dir.path, 'answers.json');
    await fs.writeFile(
      answers,
      JSON.stringify({ ...BLOCKING_ANSWERS, 'rails-surface': 'hotwire', 'schema-change': 'additive' }),
    );
    const c = ctxFor(['FEATURE-001', '--answers', 'answers.json'], dir.path);
    expect((await elicitCommand.run(c)).exitCode).toBe(0);
    expect(c.out.join('')).toMatch(/gate OPEN/);
    expect(await exists(record(dir.path))).toBe(true);
  });

  it('rejects an assumption for a blocking question and saves nothing', async () => {
    const answers = path.join(dir.path, 'answers.json');
    await fs.writeFile(answers, JSON.stringify({ 'auth-change': { value: 'no', source: 'assumption' } }));
    const c = ctxFor(['FEATURE-001', '--answers', 'answers.json'], dir.path);
    expect((await elicitCommand.run(c)).exitCode).toBe(1);
    expect(c.err.join('')).toMatch(/assumption-not-allowed/);
    expect(await exists(record(dir.path))).toBe(false);
  });

  it('is all-or-nothing: one invalid option leaves the file unwritten', async () => {
    const answers = path.join(dir.path, 'answers.json');
    await fs.writeFile(answers, JSON.stringify({ ...BLOCKING_ANSWERS, 'data-sensitivity': 'gossip' }));
    const c = ctxFor(['FEATURE-001', '--answers', 'answers.json'], dir.path);
    expect((await elicitCommand.run(c)).exitCode).toBe(1);
    expect(c.err.join('')).toMatch(/invalid-option/);
    expect(await exists(record(dir.path))).toBe(false);
  });

  it('accepts an explicit assumption for a non-blocking question', async () => {
    const answers = path.join(dir.path, 'answers.json');
    await fs.writeFile(answers, JSON.stringify({ observability: { value: 'request latency', source: 'assumption' } }));
    const c = ctxFor(['FEATURE-001', '--answers', 'answers.json'], dir.path);
    await elicitCommand.run(c);
    const saved = JSON.parse(await fs.readFile(record(dir.path), 'utf8')) as { answers: Array<{ source: string }> };
    expect(saved.answers[0]?.source).toBe('assumption');
  });

  it('refuses blocking answers from a declared agent host and saves nothing (ADR-0021)', async () => {
    const answers = path.join(dir.path, 'answers.json');
    await fs.writeFile(answers, JSON.stringify(BLOCKING_ANSWERS));
    const c = ctxFor(['FEATURE-001', '--answers', 'answers.json', '--host', 'claude-code'], dir.path);
    expect((await elicitCommand.run(c)).exitCode).toBe(3);
    expect(c.err.join('')).toMatch(/clarification\.requires-human/);
    expect(await exists(record(dir.path))).toBe(false);
  });

  it('lets a declared agent fill in users, done and rollback, and lists them for the user', async () => {
    const drafts = { users: 'Merchants', done: 'A refund shows', rollback: 'revert-deploy' };
    const entries = Object.entries(drafts).map(([id, value]) => [id, { value, source: 'assumption' }]);
    await fs.writeFile(path.join(dir.path, 'answers.json'), JSON.stringify(Object.fromEntries(entries)));
    const c = ctxFor(['FEATURE-001', '--answers', 'answers.json', '--host', 'claude-code'], dir.path);
    await elicitCommand.run(c);
    const out = c.out.join('');
    for (const value of Object.values(drafts)) expect(out).toContain(value);
    expect(out).toContain('missing blocking answer: data-sensitivity');
    expect(out).not.toContain('missing blocking answer: users');
  });

  it('lets a declared agent record a non-blocking assumption; the gate stays closed', async () => {
    const answers = path.join(dir.path, 'answers.json');
    await fs.writeFile(answers, JSON.stringify({ observability: { value: 'request latency', source: 'assumption' } }));
    const c = ctxFor(['FEATURE-001', '--answers', 'answers.json', '--host', 'claude-code'], dir.path);
    expect((await elicitCommand.run(c)).exitCode).toBe(1);
    expect(await exists(record(dir.path))).toBe(true);
  });

  describe('--exempt (human-only, for features that predate the gate)', () => {
    const exemption = (cwd: string) =>
      path.join(cwd, 'docs', 'specifications', 'features', 'FEATURE-001', 'CLARIFICATION-EXEMPT.json');

    it('lets a human exempt a feature with a reason, and writes the exemption', async () => {
      const c = ctxFor(['FEATURE-001', '--exempt', '--reason', 'predates the clarification gate'], dir.path);
      expect((await elicitCommand.run(c)).exitCode).toBe(0);
      const saved = JSON.parse(await fs.readFile(exemption(dir.path), 'utf8')) as Record<string, unknown>;
      expect(saved).toMatchObject({ schemaVersion: 1, featureId: 'FEATURE-001', exemptedBy: 'human' });
      expect(saved['reason']).toBe('predates the clarification gate');
    });

    it('takes the reason value as a value, not as the feature id', async () => {
      const c = ctxFor(['--reason', 'predates the gate', 'FEATURE-001', '--exempt'], dir.path);
      expect((await elicitCommand.run(c)).exitCode).toBe(0);
      expect(await exists(exemption(dir.path))).toBe(true);
    });

    it('refuses an exemption declared by an agent host, and writes nothing (ADR-0021)', async () => {
      const c = ctxFor(['FEATURE-001', '--exempt', '--reason', 'predates the gate', '--host', 'claude-code'], dir.path);
      expect((await elicitCommand.run(c)).exitCode).toBe(3);
      expect(c.err.join('')).toMatch(/human/);
      expect(await exists(exemption(dir.path))).toBe(false);
    });

    it('needs a reason of at least five characters', async () => {
      const c = ctxFor(['FEATURE-001', '--exempt', '--reason', 'old'], dir.path);
      expect((await elicitCommand.run(c)).exitCode).toBe(1);
      expect(await exists(exemption(dir.path))).toBe(false);
    });

    it('refuses a second exemption and keeps the first one unchanged', async () => {
      expect((await elicitCommand.run(ctxFor(['FEATURE-001', '--exempt', '--reason', 'first reason'], dir.path))).exitCode).toBe(0);
      const first = await fs.readFile(exemption(dir.path), 'utf8');
      const second = ctxFor(['FEATURE-001', '--exempt', '--reason', 'second reason'], dir.path);
      expect((await elicitCommand.run(second)).exitCode).toBe(1);
      expect(second.err.join('')).toMatch(/already exempt/);
      expect(await fs.readFile(exemption(dir.path), 'utf8')).toBe(first);
    });
  });

  it('never guesses without a TTY: reports pending questions and exits 1', async () => {
    const c = ctxFor(['FEATURE-001'], dir.path);
    expect((await elicitCommand.run(c)).exitCode).toBe(1);
    expect(c.out.join('')).toMatch(/no TTY, so nothing was asked/);
  });

  it('rejects a missing or malformed feature id', async () => {
    expect((await elicitCommand.run(ctxFor([], dir.path))).exitCode).toBe(1);
    expect((await elicitCommand.run(ctxFor(['../../etc'], dir.path))).exitCode).toBe(1);
  });

  it('rejects an unknown stack name', async () => {
    const c = ctxFor(['FEATURE-001', '--stack', 'cobol'], dir.path);
    expect((await elicitCommand.run(c)).exitCode).toBe(1);
    expect(c.err.join('')).toMatch(/unknown stack/);
  });

  describe('KIT-029 a corrupt record is never overwritten', () => {
    const CORRUPT = '{ "schemaVersion": 1, "answers": [ { "questionId": "users", "value": "Merch';

    async function writeCorrupt(): Promise<string> {
      const file = record(dir.path);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, CORRUPT);
      return file;
    }

    it('--answers refuses and leaves the file as it was', async () => {
      const file = await writeCorrupt();
      const answers = path.join(dir.path, 'answers.json');
      await fs.writeFile(answers, JSON.stringify({ users: 'Merchants' }));
      const c = ctxFor(['FEATURE-001', '--answers', answers], dir.path);
      expect((await elicitCommand.run(c)).exitCode).not.toBe(0);
      expect(c.err.join('')).toMatch(/not valid JSON/);
      expect(await fs.readFile(file, 'utf8')).toBe(CORRUPT);
    });

    it('--check reports the corrupt record instead of an empty one', async () => {
      await writeCorrupt();
      const c = ctxFor(['FEATURE-001', '--check'], dir.path);
      expect((await elicitCommand.run(c)).exitCode).not.toBe(0);
      expect(c.err.join('')).toMatch(/not valid JSON/);
    });
  });

  describe('APPR-001 TASK-005: bare --answers and bundled termina-ui cockpit', () => {
    it('rejects --answers with no file path instead of falling through to interactive mode', async () => {
      const c = ctxFor(['FEATURE-001', '--answers'], dir.path);
      expect((await elicitCommand.run(c)).exitCode).toBe(1);
      expect(c.err.join('')).toMatch(/--answers requires a file path/);
      expect(c.out.join('')).not.toMatch(/no TTY/);
    });

    it('declares @agentic-sdlc-kit/cockpit as a regular CLI dependency so termina-ui is always available', async () => {
      const pkg = JSON.parse(
        await fs.readFile(new URL('../../package.json', import.meta.url), 'utf8'),
      ) as { dependencies?: Record<string, string> };
      expect(pkg.dependencies?.['@agentic-sdlc-kit/cockpit']).toBe('workspace:*');
    });

    it('allows @agentic-sdlc-kit/cockpit in ARCH-CLI-001 matching scripts/check-architecture.ts', async () => {
      const rule = await fs.readFile(
        new URL('../../../../.ai-kit/constitution/rules/ARCH-CLI-001.yml', import.meta.url),
        'utf8',
      );
      expect(rule).toContain('"@agentic-sdlc-kit/cockpit"');
    });
  });
});
