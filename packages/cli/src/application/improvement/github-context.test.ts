import { describe, expect, it } from 'vitest';
import { parseRepo, resolveRepo, resolveToken } from './github-context.js';
import type { GhRunner } from './upstream.js';

const noGit = async (): Promise<string | undefined> => undefined;
const gitRemote = (url: string) => async (): Promise<string | undefined> => url;
const gh =
  (code: number, stdout: string): GhRunner =>
  async () => ({ code, stdout, stderr: '' });

describe('resolveRepo', () => {
  it('prefers --repo, then GITHUB_REPOSITORY, then the origin remote', async () => {
    const env = { GITHUB_REPOSITORY: 'env-owner/env-repo' };
    expect(await resolveRepo('/w', 'flag-owner/flag-repo', env, noGit)).toEqual({
      owner: 'flag-owner',
      name: 'flag-repo',
    });
    expect(await resolveRepo('/w', undefined, env, noGit)).toEqual({
      owner: 'env-owner',
      name: 'env-repo',
    });
    expect(
      await resolveRepo('/w', undefined, {}, gitRemote('git@github.com:acme/app.git')),
    ).toEqual({ owner: 'acme', name: 'app' });
    expect(
      await resolveRepo('/w', undefined, {}, gitRemote('https://github.com/acme/app')),
    ).toEqual({ owner: 'acme', name: 'app' });
  });

  it('explains a malformed or missing repository instead of guessing', async () => {
    expect(await resolveRepo('/w', 'not a slug', {}, noGit)).toMatch(/--repo must be owner\/name/);
    expect(await resolveRepo('/w', undefined, {}, noGit)).toMatch(/pass --repo/);
  });

  it('parses only owner/name', () => {
    expect(parseRepo('a/b')).toEqual({ owner: 'a', name: 'b' });
    expect(parseRepo('a/b/c')).toBeUndefined();
    expect(parseRepo('a b/c')).toBeUndefined();
  });
});

describe('resolveToken', () => {
  it('prefers GITHUB_TOKEN, then GH_TOKEN, then gh auth token', async () => {
    expect(await resolveToken({ GITHUB_TOKEN: 'one', GH_TOKEN: 'two' }, gh(0, 'three'))).toBe(
      'one',
    );
    expect(await resolveToken({ GH_TOKEN: 'two' }, gh(0, 'three'))).toBe('two');
    expect(await resolveToken({}, gh(0, 'three\n'))).toBe('three');
  });

  it('returns undefined when gh is missing or logged out', async () => {
    expect(await resolveToken({}, gh(127, ''))).toBeUndefined();
    expect(await resolveToken({}, gh(1, ''))).toBeUndefined();
  });
});
