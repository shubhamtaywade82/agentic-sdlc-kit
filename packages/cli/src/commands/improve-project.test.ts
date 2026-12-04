import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createImproveCommand } from './improve.js';
import type { CommandContext } from './types.js';
import {
  GitHubApiError,
  type GitHubApi,
  type IssueSummary,
} from '../application/improvement/github-api.js';
import type { GhRunner } from '../application/improvement/upstream.js';

const run = promisify(execFile);
// Assembled at runtime so this file contains no literal PAN or email for the scan to flag.
const PAN = 'ABCPE' + '1234F';
const MAIL = 'jane.doe' + '@' + 'corp-example-test.dev';
const ENV = { GITHUB_TOKEN: 'test-token', GITHUB_REPOSITORY: 'acme/app' };
const noGh: GhRunner = async () => ({ code: 127, stdout: '', stderr: '' });

let dir: string;

async function commit(files: Record<string, string>): Promise<void> {
  for (const [rel, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
    await writeFile(path.join(dir, rel), text);
  }
  await run('git', ['-C', dir, 'add', '-A']);
  await run('git', [
    '-C',
    dir,
    '-c',
    'user.email=t@example.test',
    '-c',
    'user.name=t',
    'commit',
    '-q',
    '-m',
    'c',
  ]);
}

interface Fake {
  readonly api: GitHubApi;
  readonly issues: IssueSummary[];
  readonly writes: string[];
}

function fakeGitHub(failOn?: 'create'): Fake {
  const issues: IssueSummary[] = [];
  const writes: string[] = [];
  const api: GitHubApi = {
    listIssuesByLabel: async (label) => issues.filter((i) => i.labels.includes(label)),
    createIssue: async (n) => {
      writes.push(`create ${n.title}`);
      if (failOn === 'create')
        throw new GitHubApiError(
          403,
          'GitHub refused POST (403): the token lacks the permission it needs.',
        );
      const created = {
        number: issues.length + 1,
        state: 'open' as const,
        url: `u/${issues.length + 1}`,
        ...n,
        labels: [...n.labels],
      };
      issues.push(created);
      return created;
    },
    updateIssueBody: async (num, body) => {
      writes.push(`update #${num}`);
      const i = issues.findIndex((x) => x.number === num);
      issues[i] = { ...issues[i]!, body };
      return issues[i]!;
    },
    permissionOf: async () => 'none',
    dispatchWorkflow: async () => undefined,
    defaultBranch: async () => 'main',
  };
  return { api, issues, writes };
}

async function issues(argv: string[], fake: Fake, env: NodeJS.ProcessEnv = ENV) {
  let out = '';
  let err = '';
  const ctx: CommandContext = {
    argv: ['issues', '--target', 'project', ...argv],
    cwd: dir,
    stdout: (s) => (out += s),
    stderr: (s) => (err += s),
  };
  const cmd = createImproveCommand({ gh: noGh, env, github: () => fake.api });
  const { exitCode } = await cmd.run(ctx);
  return { exitCode, out, err, json: argv.includes('md') ? undefined : JSON.parse(out || '{}') };
}

const kinds = (json: { entries: Array<{ kind: string }> }): string[] =>
  json.entries.map((e) => e.kind);

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'kit-improve-project-'));
  await run('git', ['-C', dir, 'init', '-q']);
  await commit({
    'src/a.ts': `const owner = '${MAIL}';\n`,
    'docs/b.md': `pan ${PAN}\n`,
    'clean.ts': 'export {};\n',
  });
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('dry run (default)', () => {
  it('drafts one issue per rule and file without a token or any GitHub call', async () => {
    const fake = fakeGitHub();
    const r = await issues([], fake, {});
    expect(r.exitCode).toBe(0);
    expect(r.json.mode).toBe('dry-run');
    expect(kinds(r.json)).toEqual(['draft', 'draft']);
    expect(fake.writes).toEqual([]);
    expect(r.out).not.toContain(MAIL);
    expect(r.out).not.toContain(PAN);
  });
});

describe('--sync', () => {
  it('creates issues once; a second run creates no duplicates', async () => {
    const fake = fakeGitHub();
    const first = await issues(['--sync'], fake);
    expect(first.exitCode).toBe(0);
    expect(kinds(first.json)).toEqual(['created', 'created']);
    const second = await issues(['--sync'], fake);
    expect(kinds(second.json)).toEqual(['unchanged', 'unchanged']);
    expect(fake.issues).toHaveLength(2);
    expect(fake.issues.flatMap((i) => i.labels)).not.toContain('auto-fix');
    expect(JSON.stringify(fake.issues)).not.toContain(MAIL);
  });

  it('updates an issue in place when its evidence changes', async () => {
    const fake = fakeGitHub();
    await issues(['--sync'], fake);
    await commit({ 'docs/b.md': `pan ${PAN}\nagain ${PAN}\n` });
    const r = await issues(['--sync'], fake);
    expect(kinds(r.json).sort()).toEqual(['unchanged', 'updated']);
    expect(fake.issues).toHaveLength(2);
  });

  it('never reopens a closed issue, and reports a fixed finding as stale without closing it', async () => {
    const fake = fakeGitHub();
    await issues(['--sync'], fake);
    fake.issues[0] = { ...fake.issues[0]!, state: 'closed' };
    await unlink(path.join(dir, 'src/a.ts'));
    await commit({});
    const r = await issues(['--sync'], fake);
    // Issue #1 is docs/b.md (closed by a maintainer); issue #2 is src/a.ts (finding now gone).
    expect(r.json.entries.map((e: { kind: string; issue?: number }) => [e.kind, e.issue])).toEqual([
      ['closed', 1],
      ['stale', 2],
    ]);
    expect(fake.writes.filter((w) => w.startsWith('create'))).toHaveLength(2);
    expect(fake.issues.filter((i) => i.state === 'open')).toHaveLength(1);
  });

  it('blocks an issue whose own text fails the privacy gate, and exits 1', async () => {
    await commit({ [`people/${MAIL}.txt`]: `pan ${PAN}\n` });
    const fake = fakeGitHub();
    const r = await issues(['--sync'], fake);
    expect(r.exitCode).toBe(1);
    expect(r.json.entries.find((e: { kind: string }) => e.kind === 'blocked')).toMatchObject({
      title: '(withheld)',
    });
    expect(fake.writes.some((w) => w.includes('people/'))).toBe(false);
    expect(r.out).not.toContain(MAIL);
  });

  it('refuses without a token, before any GitHub call', async () => {
    const fake = fakeGitHub();
    const r = await issues(['--sync'], fake, { GITHUB_REPOSITORY: 'acme/app' });
    expect(r.exitCode).toBe(2);
    expect(r.err).toMatch(/no GitHub token/);
    expect(fake.writes).toEqual([]);
  });

  it('stops at the first failed write, reports what was done, and does not retry', async () => {
    const fake = fakeGitHub('create');
    const r = await issues(['--sync'], fake);
    expect(r.exitCode).toBe(2);
    expect(r.err).toMatch(/403/);
    expect(fake.writes).toHaveLength(1);
  });
});
