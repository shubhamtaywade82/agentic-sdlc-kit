// Whether autonomous mode is on for a repository (ADR-0062). The only source is one system file that the
// account running Kit cannot write: no repository file, environment variable, tool argument or agent turns
// the mode on. Anything missing, unreadable or unexpected leaves it off.

import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';

export const AUTONOMY_POLICY_FILE = '/etc/agentic-sdlc-kit/autonomy.json';

export interface AutonomySource {
  readonly file: string;
  /** Who must own the file and its folder. */
  readonly ownerUid: number;
  /** Who Kit runs as, or undefined where the system has no user ids. */
  readonly runningUid: number | undefined;
  /** Tests only: let a repository's base be a local path, since a test has no https remote. */
  readonly allowFileBase?: boolean;
}

export type AutonomyState =
  /** `base` is the remote whose default branch evidence is compared with. */
  | { readonly enabled: true; readonly file: string; readonly base: string }
  | { readonly enabled: false; readonly reason: string };

let override: AutonomySource | null = null;

/**
 * For tests only, which cannot create a root-owned file. Not on core's public surface, and it refuses
 * outside the test runner.
 */
export function overrideAutonomySourceForTests(source: AutonomySource | null): void {
  if (process.env['VITEST'] === undefined) throw new Error('only the test runner may replace the autonomy source');
  override = source;
}

function currentSource(): AutonomySource {
  return override ?? { file: AUTONOMY_POLICY_FILE, ownerUid: 0, runningUid: process.getuid?.() };
}

const WRITABLE_BY_OTHERS = 0o022;

/** Why the file or folder at `target` cannot be trusted, or null. A symbolic link is never followed. */
function untrusted(target: string, ownerUid: number, kind: 'file' | 'folder'): string | null {
  const stat = lstatSync(target);
  if (kind === 'file' ? !stat.isFile() : !stat.isDirectory()) return `${target} is not a plain ${kind}`;
  if (stat.uid !== ownerUid) return `${target} is not owned by the system administrator`;
  if ((stat.mode & WRITABLE_BY_OTHERS) !== 0) return `${target} can be written by other accounts`;
  return null;
}

function sourceProblem({ file, ownerUid, runningUid }: AutonomySource): string | null {
  if (runningUid === undefined) return 'this system has no user ids to protect the file with';
  if (runningUid === ownerUid) return 'Kit runs as the owner of the file, so an agent could write it';
  return untrusted(path.dirname(file), ownerUid, 'folder') ?? untrusted(file, ownerUid, 'file');
}

interface Listed {
  readonly path: string;
  readonly base: string;
}

/** One `{path, base}` entry, or null when it is anything else. */
function listedEntry(entry: unknown, schemes: readonly string[]): Listed | null {
  if (entry === null || typeof entry !== 'object') return null;
  if (Object.keys(entry).some((key) => key !== 'path' && key !== 'base')) return null;
  const { path: root, base } = entry as Record<string, unknown>;
  if (typeof root !== 'string' || !path.isAbsolute(root) || typeof base !== 'string') return null;
  return schemes.some((scheme) => base.startsWith(scheme)) ? { path: root, base } : null;
}

/** The repositories the file lists, or null when its content is anything but the one expected shape. */
function listedRepositories(text: string, schemes: readonly string[]): Listed[] | null {
  const raw = JSON.parse(text) as Record<string, unknown> | null;
  if (raw === null || typeof raw !== 'object' || raw['schemaVersion'] !== 1) return null;
  if (Object.keys(raw).some((key) => key !== 'schemaVersion' && key !== 'repositories')) return null;
  const list = raw['repositories'];
  if (!Array.isArray(list) || list.length === 0) return null;
  const entries = list.map((entry) => listedEntry(entry, schemes));
  return entries.every((entry) => entry !== null) ? (entries as Listed[]) : null;
}

function realOrSame(target: string): string {
  try {
    return realpathSync(target);
  } catch {
    return path.resolve(target);
  }
}

const off = (reason: string): AutonomyState => ({ enabled: false, reason });

function stateFor(source: AutonomySource, projectRoot: string): AutonomyState {
  const schemes = source.allowFileBase === true ? ['https://', 'file://'] : ['https://'];
  const repositories = listedRepositories(readFileSync(source.file, 'utf8'), schemes);
  if (repositories === null) return off(`${source.file} does not have the expected content`);
  const root = realOrSame(projectRoot);
  const listed = repositories.find((entry) => realOrSame(entry.path) === root);
  if (listed === undefined) return off('this repository is not listed');
  return { enabled: true, file: source.file, base: listed.base };
}

export function readAutonomy(projectRoot: string): AutonomyState {
  const source = currentSource();
  try {
    const problem = sourceProblem(source);
    return problem === null ? stateFor(source, projectRoot) : off(problem);
  } catch (err) {
    return off(`cannot read ${source.file}: ${(err as Error).message}`);
  }
}
