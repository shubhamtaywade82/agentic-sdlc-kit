import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { REVIEW_KINDS } from '@agentic-sdlc-kit/contracts';
import { createImproveCommand } from './improve.js';
import type { CommandContext } from './types.js';
import { GitHubApiError, type GitHubApi } from '../application/improvement/github-api.js';
import type { GhRunner } from '../application/improvement/upstream.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const ENV = { GITHUB_TOKEN: 'test-token', GITHUB_REPOSITORY: 'acme/app' };
const noGh: GhRunner = async () => ({ code: 127, stdout: '', stderr: '' });

interface Dispatch {
  readonly file: string;
  readonly ref: string;
  readonly inputs: Readonly<Record<string, string>>;
}

function fakeGitHub(fail?: GitHubApiError): { api: GitHubApi; dispatched: Dispatch[] } {
  const dispatched: Dispatch[] = [];
  const unused = async (): Promise<never> => {
    throw new Error('not used by review');
  };
  const api: GitHubApi = {
    listIssuesByLabel: unused,
    createIssue: unused,
    updateIssueBody: unused,
    permissionOf: unused,
    defaultBranch: async () => 'trunk',
    dispatchWorkflow: async (file, ref, inputs) => {
      if (fail) throw fail;
      dispatched.push({ file, ref, inputs });
    },
  };
  return { api, dispatched };
}

async function review(argv: string[], fake = fakeGitHub()) {
  let out = '';
  let err = '';
  const ctx: CommandContext = {
    argv: ['review', ...argv],
    cwd: ROOT,
    stdout: (s) => (out += s),
    stderr: (s) => (err += s),
  };
  const cmd = createImproveCommand({ gh: noGh, env: ENV, github: () => fake.api });
  const { exitCode } = await cmd.run(ctx);
  return { exitCode, out, err, dispatched: fake.dispatched };
}

describe('kit improve review', () => {
  it('shows the request and sends nothing without --yes, because reviews cost money', async () => {
    const r = await review(['--pr', '12', '--kind', 'security']);
    expect(r.exitCode).toBe(0);
    expect(r.out).toContain('a security review of PR #12 on acme/app');
    expect(r.out).toContain('--yes');
    expect(r.dispatched).toEqual([]);
  });

  it('dispatches the gated review workflow on the default branch with --yes', async () => {
    const r = await review(['--pr', '12', '--yes']);
    expect(r.exitCode).toBe(0);
    expect(r.dispatched).toEqual([
      { file: 'ai-review.yml', ref: 'trunk', inputs: { pr_number: '12', kind: 'correctness' } },
    ]);
    expect(r.out).toContain('review gate');
  });

  it('passes the instruction for a custom review only', async () => {
    const r = await review([
      '--pr',
      '3',
      '--kind',
      'custom',
      '--instruction',
      'check retry limits',
      '--yes',
    ]);
    expect(r.dispatched[0]?.inputs).toEqual({
      pr_number: '3',
      kind: 'custom',
      instruction: 'check retry limits',
    });
  });

  it('rejects an invalid request before any GitHub call', async () => {
    for (const argv of [
      [],
      ['--pr', 'abc'],
      ['--pr', '3', '--kind', 'style'],
      ['--pr', '3', '--kind', 'custom'],
      ['--pr', '3', '--kind', 'security', '--instruction', 'x'],
    ]) {
      const r = await review([...argv, '--yes']);
      expect(r.exitCode).toBe(2);
      expect(r.dispatched).toEqual([]);
    }
  });

  it('reports a refused dispatch with exit 2', async () => {
    const fake = fakeGitHub(
      new GitHubApiError(
        403,
        'GitHub refused POST (403): the token lacks the permission it needs.',
      ),
    );
    const r = await review(['--pr', '12', '--yes'], fake);
    expect(r.exitCode).toBe(2);
    expect(r.err).toMatch(/403/);
    expect(r.err).toMatch(/actions: write/);
  });
});

describe('review kinds stay in step', () => {
  it('matches the vendored ci-agent action and the ai-review workflow choices', async () => {
    // CD-01: the standalone vendored action is THE CI product; its
    // review-kind input is the live source of truth for supported kinds.
    const action = await readFile(path.join(ROOT, '.github/actions/ci-agent/action.yml'), 'utf8');
    const description = /review-kind:\s*\n?\s*description:\s*"([^"]*)"/.exec(action)?.[1] ?? '';
    const kinds = description.split('|').map((s) => s.trim());
    expect(kinds).toEqual([...REVIEW_KINDS]);
    const workflow = await readFile(path.join(ROOT, '.github/workflows/ai-review.yml'), 'utf8');
    const options = /options: \[([^\]]*)\]/.exec(workflow)?.[1] ?? '';
    expect(options.split(',').map((s) => s.trim())).toEqual([...REVIEW_KINDS]);
  });
});
