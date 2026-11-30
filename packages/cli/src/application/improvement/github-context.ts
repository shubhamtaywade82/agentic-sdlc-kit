// packages/cli/src/application/improvement/github-context.ts
//
// Which repository and which token `kit improve` uses for its own-repository writes (ADR-0028 P2).
// Repository: --repo, then GITHUB_REPOSITORY (set in Actions), then the `origin` remote.
// Token: GITHUB_TOKEN, then GH_TOKEN, then the user's own `gh auth token`. Nothing is cached.
import type { GitHubRepo } from './github-api.js';
import { defaultGit, remoteParts, type GitRunner } from './scrub-terms.js';
import { defaultGh, type GhRunner } from './upstream.js';

const SLUG = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/;

export function parseRepo(slug: string): GitHubRepo | undefined {
  const m = SLUG.exec(slug.trim());
  return m?.[1] && m[2] ? { owner: m[1], name: m[2] } : undefined;
}

/** The target repository, or an error message saying how to name one. */
export async function resolveRepo(
  cwd: string,
  flag: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
  git: GitRunner = defaultGit,
): Promise<GitHubRepo | string> {
  if (flag !== undefined) return parseRepo(flag) ?? `--repo must be owner/name, got "${flag}"`;
  const fromEnv = env.GITHUB_REPOSITORY?.trim();
  if (fromEnv)
    return parseRepo(fromEnv) ?? `GITHUB_REPOSITORY must be owner/name, got "${fromEnv}"`;
  const remote = await git(cwd, ['remote', 'get-url', 'origin']);
  const slug = remote === undefined ? undefined : remoteParts(remote)[2];
  const repo = slug === undefined ? undefined : parseRepo(slug);
  return repo ?? 'cannot tell which repository to use: pass --repo owner/name';
}

/** A token, or undefined when none is available. */
export async function resolveToken(
  env: NodeJS.ProcessEnv = process.env,
  gh: GhRunner = defaultGh,
): Promise<string | undefined> {
  const fromEnv = env.GITHUB_TOKEN?.trim() || env.GH_TOKEN?.trim();
  if (fromEnv) return fromEnv;
  const r = await gh(['auth', 'token']);
  const token = r.code === 0 ? r.stdout.trim() : '';
  return token.length > 0 ? token : undefined;
}
