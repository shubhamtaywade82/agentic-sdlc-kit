import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { collectScrubTerms, remoteParts } from './scrub-terms.js';
import { createIssue, findExistingIssue, KIT_UPSTREAM_REPO, newIssueUrl, type GhRunner } from './upstream.js';

const here = path.dirname(fileURLToPath(import.meta.url));

function recordingGh(responses: string[]): { gh: GhRunner; calls: string[][] } {
  const calls: string[][] = [];
  const gh: GhRunner = async (args) => {
    calls.push(args);
    return { code: 0, stdout: responses.shift() ?? '', stderr: '' };
  };
  return { gh, calls };
}

describe('upstream transport', () => {
  it('targets the repository named in the CLI package manifest', () => {
    const pkg = JSON.parse(readFileSync(path.join(here, '..', '..', '..', 'package.json'), 'utf8')) as {
      repository: { url: string };
    };
    expect(pkg.repository.url).toContain(`github.com/${KIT_UPSTREAM_REPO}`);
  });

  it('searches upstream by report token and returns the first match', async () => {
    const { gh, calls } = recordingGh(['https://github.com/o/r/issues/7\n']);
    const r = await findExistingIssue(gh, 'kitfb0123456789abcdef');
    expect(r.url).toBe('https://github.com/o/r/issues/7');
    expect(calls[0]).toContain(`q=repo:${KIT_UPSTREAM_REPO} is:issue in:body kitfb0123456789abcdef`);
  });

  it('reports no match when the search returns nothing', async () => {
    const { gh } = recordingGh(['']);
    expect((await findExistingIssue(gh, 'kitfb0')).url).toBeUndefined();
  });

  it('creates the issue through the REST API with title and body as separate arguments', async () => {
    const { gh, calls } = recordingGh(['https://github.com/o/r/issues/8']);
    await createIssue(gh, 'T; rm -rf /', 'B $(x)');
    expect(calls[0]).toEqual(expect.arrayContaining([`repos/${KIT_UPSTREAM_REPO}/issues`, 'title=T; rm -rf /', 'body=B $(x)']));
  });

  it('builds a prefilled new-issue link with encoded title and body', () => {
    const url = newIssueUrl('a b', 'c&d');
    expect(url).toBe(`https://github.com/${KIT_UPSTREAM_REPO}/issues/new?title=a%20b&body=c%26d`);
  });
});

describe('scrub terms', () => {
  it('extracts owner and repository from https and ssh remotes', () => {
    expect(remoteParts('https://github.com/acme-corp/acme-payments.git')).toEqual([
      'acme-corp',
      'acme-payments',
      'acme-corp/acme-payments',
    ]);
    expect(remoteParts('git@github.com:acme-corp/acme-payments.git')).toContain('acme-payments');
    expect(remoteParts('not a remote')).toEqual([]);
  });

  it('collects project, branch segments and author identity, and tolerates a missing git', async () => {
    const terms = await collectScrubTerms('/work/acme-payments', async (_cwd, args) =>
      args.join(' ') === 'rev-parse --abbrev-ref HEAD' ? 'feature/billing-v2' : undefined,
    );
    for (const t of ['/work/acme-payments', 'acme-payments', 'feature/billing-v2', 'feature', 'billing-v2']) {
      expect(terms).toContain(t);
    }
  });
});
