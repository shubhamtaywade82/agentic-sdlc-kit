import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EvidenceRule } from '@agentic-sdlc-kit/contracts';
import {
  createRepoView,
  holds,
  MAX_EVIDENCE_BYTES,
  readBoundedText,
  type RepoView,
} from './evidence.js';

let scratch: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-evidence-'));
  scratch.push(dir);
  return fs.realpath(dir);
}

async function repoWith(files: Record<string, string>): Promise<RepoView> {
  const root = await tempDir();
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, content, 'utf8');
  }
  return createRepoView(root);
}

beforeEach(() => {
  scratch = [];
});

afterEach(async () => {
  await Promise.all(scratch.map((d) => fs.rm(d, { recursive: true, force: true })));
});

describe('RepoView containment', () => {
  it('reports files and directories that exist, and nothing that does not', async () => {
    const repo = await repoWith({ 'config/app.rb': 'x' });
    expect(await repo.exists('config/app.rb')).toBe(true);
    expect(await repo.exists('config')).toBe(true);
    expect(await repo.exists('missing')).toBe(false);
  });

  it('reads the text of a regular file', async () => {
    const repo = await repoWith({ 'package.json': '{"a":1}' });
    expect(await repo.readText('package.json')).toBe('{"a":1}');
    expect(await repo.readText('missing.json')).toBeUndefined();
  });

  it('does not read a directory as text', async () => {
    const repo = await repoWith({ 'spec/x.rb': 'x' });
    expect(await repo.readText('spec')).toBeUndefined();
  });

  it('refuses a symlink that resolves outside the repository', async () => {
    const outside = await tempDir();
    await fs.writeFile(path.join(outside, 'secret.txt'), 'token', 'utf8');
    const root = await tempDir();
    await fs.symlink(path.join(outside, 'secret.txt'), path.join(root, 'link.txt'));
    const repo = createRepoView(root);
    expect(await repo.exists('link.txt')).toBe(false);
    expect(await repo.readText('link.txt')).toBeUndefined();
  });

  it('follows a symlink that stays inside the repository', async () => {
    const root = await tempDir();
    await fs.writeFile(path.join(root, 'real.txt'), 'inside', 'utf8');
    await fs.symlink(path.join(root, 'real.txt'), path.join(root, 'alias.txt'));
    const repo = createRepoView(root);
    expect(await repo.readText('alias.txt')).toBe('inside');
  });

  it('treats a file over the byte limit as unreadable but present', async () => {
    const repo = await repoWith({ 'big.txt': 'a'.repeat(MAX_EVIDENCE_BYTES + 1) });
    expect(await repo.exists('big.txt')).toBe(true);
    expect(await repo.readText('big.txt')).toBeUndefined();
  });

  it('reads a file exactly at the byte limit', async () => {
    const repo = await repoWith({ 'edge.txt': 'a'.repeat(MAX_EVIDENCE_BYTES) });
    expect(await repo.readText('edge.txt')).toHaveLength(MAX_EVIDENCE_BYTES);
  });
});

describe('holds', () => {
  it('evaluates exists and fileMatches', async () => {
    const repo = await repoWith({ Gemfile: 'gem "rails", "~> 7.1"\n' });
    expect(await holds({ exists: 'Gemfile' }, repo)).toBe(true);
    expect(
      await holds(
        { fileMatches: { path: 'Gemfile', pattern: '^\\s*gem\\s+["\']rails["\']' } },
        repo,
      ),
    ).toBe(true);
    expect(await holds({ fileMatches: { path: 'Gemfile', pattern: 'sidekiq' } }, repo)).toBe(false);
    expect(await holds({ fileMatches: { path: 'absent', pattern: 'x' } }, repo)).toBe(false);
  });

  it('evaluates jsonHasKey against nested keys, and treats malformed JSON as absent', async () => {
    const repo = await repoWith({
      'package.json': '{"dependencies":{"react":"19"}}',
      'broken.json': '{ not json',
    });
    expect(
      await holds({ jsonHasKey: { path: 'package.json', key: 'dependencies.react' } }, repo),
    ).toBe(true);
    expect(
      await holds({ jsonHasKey: { path: 'package.json', key: 'devDependencies.react' } }, repo),
    ).toBe(false);
    expect(await holds({ jsonHasKey: { path: 'broken.json', key: 'x' } }, repo)).toBe(false);
  });

  it('treats an invalid pattern as a miss rather than throwing', async () => {
    const repo = await repoWith({ a: 'text' });
    const rule = { fileMatches: { path: 'a', pattern: '(' } } as unknown as EvidenceRule;
    expect(await holds(rule, repo)).toBe(false);
  });

  it('does not match through a symlink that leaves the repository', async () => {
    const outside = await tempDir();
    await fs.writeFile(path.join(outside, 'Gemfile'), 'gem "rails"\n', 'utf8');
    const root = await tempDir();
    await fs.symlink(path.join(outside, 'Gemfile'), path.join(root, 'Gemfile'));
    const rule: EvidenceRule = { fileMatches: { path: 'Gemfile', pattern: 'rails' } };
    expect(await holds(rule, createRepoView(root))).toBe(false);
  });

  it('allOf stops at the first rule that fails', async () => {
    const probed: string[] = [];
    const repo: RepoView = {
      exists: async (rel) => {
        probed.push(rel);
        return rel === 'a';
      },
      readText: async () => undefined,
    };
    const rule: EvidenceRule = { allOf: [{ exists: 'a' }, { exists: 'b' }, { exists: 'c' }] };
    expect(await holds(rule, repo)).toBe(false);
    expect(probed).toEqual(['a', 'b']);
  });

  it('anyOf stops at the first rule that holds', async () => {
    const probed: string[] = [];
    const repo: RepoView = {
      exists: async (rel) => {
        probed.push(rel);
        return rel === 'a';
      },
      readText: async () => undefined,
    };
    const rule: EvidenceRule = { anyOf: [{ exists: 'a' }, { exists: 'b' }] };
    expect(await holds(rule, repo)).toBe(true);
    expect(probed).toEqual(['a']);
  });
});

describe('readBoundedText', () => {
  it('returns text up to the limit and undefined one byte past it', async () => {
    const root = await tempDir();
    await fs.writeFile(path.join(root, 'four'), 'abcd', 'utf8');
    await fs.writeFile(path.join(root, 'five'), 'abcde', 'utf8');
    expect(await readBoundedText(path.join(root, 'four'), 4)).toBe('abcd');
    expect(await readBoundedText(path.join(root, 'five'), 4)).toBeUndefined();
  });

  it('does not follow a symlink at the final component, even one that stays inside', async () => {
    const root = await tempDir();
    await fs.writeFile(path.join(root, 'real.txt'), 'inside', 'utf8');
    await fs.symlink(path.join(root, 'real.txt'), path.join(root, 'alias.txt'));
    expect(await readBoundedText(path.join(root, 'alias.txt'))).toBeUndefined();
    expect(await readBoundedText(path.join(root, 'real.txt'))).toBe('inside');
  });
});
