// scripts/ecosystem-observe/live-source.ts
//
// Live observation source over public endpoints only: git ls-remote for heads and tags,
// raw.githubusercontent.com for files at a pinned SHA, and the npm registry's dist-tags endpoint.

import { spawnSync } from 'node:child_process';
import type { ObservationSource } from './types.js';

const url = (slug: string) => `https://github.com/${slug}.git`;

function git(args: string[]): string {
  const r = spawnSync('git', args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args[0]} failed: ${(r.stderr || '').trim()}`);
  return r.stdout;
}

async function headOf(slug: string): Promise<{ branch: string; sha: string }> {
  const out = git(['ls-remote', '--symref', url(slug), 'HEAD']);
  const branch = /^ref: refs\/heads\/(\S+)\tHEAD$/m.exec(out)?.[1];
  const sha = /^([0-9a-f]{40})\tHEAD$/m.exec(out)?.[1];
  if (!branch || !sha) throw new Error('ls-remote returned no HEAD');
  return { branch, sha };
}

async function tagsOf(slug: string): Promise<string[]> {
  const out = git(['ls-remote', '--tags', '--refs', url(slug)]);
  return out
    .split('\n')
    .map((line) => /\trefs\/tags\/(.+)$/.exec(line)?.[1])
    .filter((t): t is string => typeof t === 'string');
}

async function npmVersion(pkg: string): Promise<string | null> {
  const res = await fetch(
    `https://registry.npmjs.org/-/package/${pkg.replace('/', '%2f')}/dist-tags`,
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`npm ${pkg}: HTTP ${res.status}`);
  const body = (await res.json()) as { latest?: unknown };
  return typeof body.latest === 'string' ? body.latest : null;
}

async function fileAt(slug: string, sha: string, file: string): Promise<string | null> {
  const res = await fetch(`https://raw.githubusercontent.com/${slug}/${sha}/${file}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  return res.text();
}

/** Live source over public endpoints. Every argument goes through an argument array. */
export function liveSource(): ObservationSource {
  return { headOf, tagsOf, npmVersion, fileAt };
}
