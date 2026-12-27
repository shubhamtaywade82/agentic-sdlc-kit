// `kit lesson` (PORT-6, ADR-0038): the protected lesson lifecycle CLI.
// Agent-callable: new/recur/list/candidates/index. Human-only:
// activate/encode/reject — an agent-declared host is refused with exit 3
// before anything is touched.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { lessonCommand } from './lesson.js';
import type { CommandContext } from './types.js';

const makeCtx = (
  argv: string[],
  cwd: string,
): CommandContext & { out: string[]; err: string[] } => {
  const out: string[] = [];
  const err: string[] = [];
  return {
    argv,
    cwd,
    stdout: (s) => void out.push(s),
    stderr: (s) => void err.push(s),
    out,
    err,
  };
};

const ROOTS: string[] = [];

afterAll(async () => {
  await Promise.allSettled(ROOTS.map((r) => fs.rm(r, { recursive: true, force: true })));
});

afterEach(() => {
  delete process.env['KIT_HOST'];
});

async function setupProject(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-lesson-'));
  ROOTS.push(root);
  return root;
}

const BODY = [
  '# Body',
  '',
  '## What happened',
  'The endpoint shipped without a rate limit.',
  '',
  '## Root cause',
  'The design checklist has no abuse-limit item.',
  '',
  '## Correction',
  'Rate-limit every endpoint that sends email.',
  '',
  '## Encoding proposal',
  'Add the item to the design skill.',
  '',
  '## Evidence',
  'Review finding on PR #12.',
  '',
].join('\n');

async function writeBody(root: string): Promise<string> {
  const file = path.join(root, 'lesson-body.md');
  await fs.writeFile(file, BODY, 'utf8');
  return file;
}

async function propose(root: string): Promise<string> {
  const body = await writeBody(root);
  const ctx = makeCtx(
    [
      'new',
      '--story', 'FEATURE-001',
      '--target', 'rule',
      '--severity', 'medium',
      '--title', 'Abuse limits for email endpoints',
      '--tags', 'security',
      '--body', body,
    ],
    root,
  );
  const res = await lessonCommand.run(ctx);
  expect(res.exitCode).toBe(0);
  const id = /recorded (L-\d{8}-\d{3})/.exec(ctx.out.join(''))?.[1];
  expect(id).toBeDefined();
  expect(ctx.out.join('')).toContain('kit_lesson_decide');
  return id as string;
}

describe('kit lesson new', () => {
  it('records a proposed lesson and says how it is activated', async () => {
    const root = await setupProject();
    const id = await propose(root);
    expect(id).toMatch(/^L-\d{8}-001$/);
  });

  it('refuses a body without the five sections', async () => {
    const root = await setupProject();
    const file = path.join(root, 'bad.md');
    await fs.writeFile(file, '## What happened\nonly one section\n', 'utf8');
    const res = await lessonCommand.run(makeCtx(
      ['new', '--story', 'F', '--target', 'rule', '--severity', 'low', '--title', 'T', '--body', file],
      root,
    ));
    expect(res.exitCode).toBe(2);
  });

  it('refuses an unknown target', async () => {
    const root = await setupProject();
    const body = await writeBody(root);
    const res = await lessonCommand.run(makeCtx(
      ['new', '--story', 'F', '--target', 'vibes', '--severity', 'low', '--title', 'T', '--body', body],
      root,
    ));
    expect(res.exitCode).toBe(2);
  });
});

describe('kit lesson recur / list / candidates / index', () => {
  it('recur increments, list shows, candidates names recurrence, index writes', async () => {
    const root = await setupProject();
    const id = await propose(root);

    const recurCtx = makeCtx(['recur', id], root);
    const once = await lessonCommand.run(recurCtx);
    expect(once.exitCode).toBe(0);
    expect(recurCtx.out.join('')).toContain('recurrences -> 2');

    const list = makeCtx(['list'], root);
    const listRes = await lessonCommand.run(list);
    expect(listRes.exitCode).toBe(0);
    expect(list.out.join('')).toContain(`${id}  proposed`);
    expect(list.out.join('')).toContain('x2');

    const cands = makeCtx(['candidates'], root);
    const candsRes = await lessonCommand.run(cands);
    expect(candsRes.exitCode).toBe(0);
    expect(cands.out.join('')).toContain(`${id}  x2`);

    const idx = makeCtx(['index'], root);
    const idxRes = await lessonCommand.run(idx);
    expect(idxRes.exitCode).toBe(0);
    const index = await fs.readFile(path.join(root, '.ai-kit', 'state', 'learning', 'lessons', 'INDEX.md'), 'utf8');
    expect(index).toContain('# Learning index');
    expect(index).toContain('proposed=1');
    expect(index).toContain('- (none)'); // no active lessons yet
  });

  it('list marks a forged active lesson', async () => {
    const root = await setupProject();
    const id = await propose(root);
    const file = path.join(root, '.ai-kit', 'state', 'learning', 'lessons', `${id}-abuse-limits-for-email-endpoints.md`);
    const text = await fs.readFile(file, 'utf8');
    await fs.writeFile(file, text.replace('status: proposed', 'status: active'), 'utf8');

    const list = makeCtx(['list'], root);
    const res = await lessonCommand.run(list);
    expect(res.exitCode).toBe(0);
    expect(list.out.join('')).toContain('FORGED');
  });
});

describe('kit lesson activate/encode/reject', () => {
  it('lets an agent activate and reject, under its own name, with a notice for the user', async () => {
    const root = await setupProject();
    const id = await propose(root);
    const on = makeCtx(['activate', id, '--by', 'Priya', '--host', 'claude-code'], root);
    expect((await lessonCommand.run(on)).exitCode).toBe(0);
    expect(on.out.join('')).toContain(`${id} -> active (by claude-code)`);
    expect(on.out.join('')).toMatch(new RegExp(`Rate-limit every endpoint that sends email\\..*kit lesson reject ${id}`));
    const list = makeCtx(['list'], root);
    await lessonCommand.run(list);
    expect(list.out.join('')).not.toContain('FORGED');
    const off = makeCtx(['reject', id, '--reason', 'not useful', '--host', 'claude-code'], root);
    expect((await lessonCommand.run(off)).exitCode).toBe(0);
  });

  it('refuses encode from an agent-declared host with exit 3 before touching anything', async () => {
    const root = await setupProject();
    const id = await propose(root);

    const viaFlag = await lessonCommand.run(makeCtx(
      ['encode', id, '--by', 'claude', '--ref', 'R-1.md', '--host', 'claude-code'],
      root,
    ));
    expect(viaFlag.exitCode).toBe(3);
    expect(viaFlag.message).toContain('HUMAN_ONLY');

    process.env['KIT_HOST'] = 'cursor';
    const viaEnv = await lessonCommand.run(makeCtx(['encode', id, '--by', 'claude', '--ref', 'R-1.md'], root));
    expect(viaEnv.exitCode).toBe(3);
  });

  it('requires --by, activates a human, and the lesson becomes injectable', async () => {
    const root = await setupProject();
    const id = await propose(root);

    const noBy = await lessonCommand.run(makeCtx(['activate', id], root));
    expect(noBy.exitCode).toBe(2);

    const ctx = makeCtx(['activate', id, '--by', 'Priya'], root);
    const res = await lessonCommand.run(ctx);
    expect(res.exitCode).toBe(0);
    expect(ctx.out.join('')).toContain(`${id} -> active (by Priya)`);

    // Now the lesson is injectable: the index lists it as active.
    const idx = makeCtx(['index'], root);
    await lessonCommand.run(idx);
    const index = await fs.readFile(path.join(root, '.ai-kit', 'state', 'learning', 'lessons', 'INDEX.md'), 'utf8');
    expect(index).toContain('Rate-limit every endpoint that sends email.');
  });

  it('encode requires --ref; reject ends the lesson; both journal', async () => {
    const root = await setupProject();
    const id = await propose(root);
    await lessonCommand.run(makeCtx(['activate', id, '--by', 'Priya'], root));

    const noRef = await lessonCommand.run(makeCtx(['encode', id, '--by', 'Priya'], root));
    expect(noRef.exitCode).toBe(1);

    const enc = makeCtx(['encode', id, '--by', 'Priya', '--ref', 'rules/R-1.md'], root);
    const encRes = await lessonCommand.run(enc);
    expect(encRes.exitCode).toBe(0);
    expect(enc.out.join('')).toContain('rules/R-1.md');

    // A rejected lesson from the other path.
    const id2res = await lessonCommand.run(makeCtx(
      [
        'new', '--story', 'F2', '--target', 'skill', '--severity', 'low',
        '--title', 'Second lesson', '--body', await writeBody(root),
      ],
      root,
    ));
    expect(id2res.exitCode).toBe(0);
    const idx2 = makeCtx(['index'], root);
    await lessonCommand.run(idx2);
    const dir = path.join(root, '.ai-kit', 'state', 'learning', 'lessons');
    const names = (await fs.readdir(dir)).filter((n) => n.startsWith('L-'));
    const second = names.find((n) => n.includes('second-lesson'));
    expect(second).toBeDefined();
    const id2 = second?.slice(0, 14); // 'L-YYYYMMDD-NNN'
    const rej = makeCtx(['reject', id2 as string, '--by', 'Priya', '--reason', 'not general'], root);
    const rejRes = await lessonCommand.run(rej);
    expect(rejRes.exitCode).toBe(0);
    expect(rej.out.join('')).toContain('never be injected');
  });

  it('activate refuses a lesson that is not proposed', async () => {
    const root = await setupProject();
    const id = await propose(root);
    await lessonCommand.run(makeCtx(['activate', id, '--by', 'Priya'], root));
    const again = makeCtx(['activate', id, '--by', 'Priya'], root);
    const res = await lessonCommand.run(again);
    expect(res.exitCode).toBe(1);
    expect(again.err.join('')).toContain("lesson is 'active'");
  });
});

describe('kit lesson help', () => {
  it('prints usage on --help and exit 2 with no subcommand', async () => {
    const root = await setupProject();
    const help = makeCtx(['--help'], root);
    const helpRes = await lessonCommand.run(help);
    expect(helpRes.exitCode).toBe(0);
    expect(help.out.join('')).toContain('Usage: kit lesson');

    const none = makeCtx([], root);
    const noneRes = await lessonCommand.run(none);
    expect(noneRes.exitCode).toBe(2);
  });
});
