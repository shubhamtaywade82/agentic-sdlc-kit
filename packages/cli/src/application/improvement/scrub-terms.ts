// packages/cli/src/application/improvement/scrub-terms.ts
//
// The literal terms that identify this installation: project path and folder name, home directory,
// OS user and host names, git remote owner and repository, branch, and the git author's name and
// email. They are inputs to the scrubber (ADR-0028, "kit" target) and are never written anywhere.
import { execFile } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

export type GitRunner = (cwd: string, args: string[]) => Promise<string | undefined>;

const run = promisify(execFile);

/** `git <args>` in `cwd`; undefined on any failure, so a missing git never blocks scrubbing. */
export const defaultGit: GitRunner = async (cwd, args) => {
  try {
    const { stdout } = await run('git', ['-C', cwd, ...args], { timeout: 2000 });
    const out = stdout.trim();
    return out.length > 0 ? out : undefined;
  } catch {
    return undefined;
  }
};

/** Owner and repository from an https or ssh remote URL. */
export function remoteParts(url: string): string[] {
  const m = /[:/]([^/:]+)\/([^/]+?)(?:\.git)?\/?$/.exec(url.trim());
  return m?.[1] && m[2] ? [m[1], m[2], `${m[1]}/${m[2]}`] : [];
}

function safe(read: () => string): string | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

async function gitTerms(cwd: string, git: GitRunner): Promise<string[]> {
  const [remote, branch, name, email] = await Promise.all([
    git(cwd, ['remote', 'get-url', 'origin']),
    git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']),
    git(cwd, ['config', 'user.name']),
    git(cwd, ['config', 'user.email']),
  ]);
  const branchParts = branch && branch !== 'HEAD' ? [branch, ...branch.split('/')] : [];
  return [...(remote ? remoteParts(remote) : []), ...branchParts, name, email].filter((t): t is string => !!t);
}

/**
 * Everything the user typed after the command name (paths, refs, globs, names), including
 * `--flag=value` values and their path segments. Echoed arguments must never reach a report.
 */
export function userSuppliedTerms(argv: ReadonlyArray<string>): string[] {
  return argv.slice(1).flatMap((arg) => {
    const value = arg.startsWith('-') ? (arg.includes('=') ? arg.slice(arg.indexOf('=') + 1) : '') : arg;
    return value ? [value, ...value.split(/[\\/,]/)] : [];
  });
}

export async function collectScrubTerms(
  cwd: string,
  git: GitRunner = defaultGit,
  argv: ReadonlyArray<string> = [],
): Promise<string[]> {
  const local = [
    cwd,
    path.basename(cwd),
    safe(() => os.homedir()),
    safe(() => os.userInfo().username),
    safe(() => os.hostname()),
  ];
  const all = [...local, ...userSuppliedTerms(argv), ...(await gitTerms(cwd, git))];
  return [...new Set(all.filter((t): t is string => typeof t === 'string' && t.length > 0))];
}
