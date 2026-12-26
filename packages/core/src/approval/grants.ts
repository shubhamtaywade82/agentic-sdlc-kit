// Standing approval grants (ADR-0060): once | session | always.
// Wildcards match normal workflow ops only; high-impact ops require exact names.

import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { kitStateRoot } from '../workflows/state-root.js';

export type ApprovalScope = 'once' | 'session' | 'always';
export type ApprovalTrust = 'host-attested' | 'hook-attested' | 'agent-relayed' | 'human-cli';

export interface ApprovalGrant {
  readonly id: string;
  readonly pattern: string;
  readonly scope: 'session' | 'always';
  readonly repo: string;
  readonly grantedVia: ApprovalTrust;
  readonly host: string;
  readonly createdAt: string;
  readonly expiresAt?: string;
}

export const HIGH_IMPACT_OPS: ReadonlySet<string> = new Set([
  'verdict-key-rotate',
  'bootstrap',
  'config-init',
  'mod-profile',
  'run-with-provider',
  'elicit-exempt',
]);

export const REQUIRED_CONFIRM_PHRASES: Readonly<Record<string, string>> = {
  'verdict-key-rotate': 'ROTATE',
  bootstrap: 'BOOTSTRAP',
  'config-init': 'INIT-CONFIG',
  'mod-profile': 'MOD-PROFILE',
  'run-with-provider': 'PROVIDER',
  'elicit-exempt': 'EXEMPT',
};

export function patternMatchesOp(pattern: string, op: string): boolean {
  const p = pattern.trim();
  if (!p) return false;
  if (HIGH_IMPACT_OPS.has(op)) return p === op;
  if (p === '*' || p === op) return true;
  return p.endsWith(':*') && op.startsWith(p.slice(0, -1));
}

export function isAgentRelayedAllowed(op: string, allowList: readonly string[]): boolean {
  return allowList.some((pattern) => patternMatchesOp(pattern, op));
}

export function userApprovalsPath(env: NodeJS.ProcessEnv = process.env): string {
  const base = env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(base, 'agentic-sdlc-kit', 'approvals.json');
}

export function sessionGrantPath(projectRoot: string, sessionId: string): string {
  const safe = sessionId.replace(/[^A-Za-z0-9._-]/g, '_');
  return path.join(kitStateRoot(projectRoot), 'state', 'session-grants', `${safe}.json`);
}

async function readGrantFile(file: string): Promise<ApprovalGrant[]> {
  try {
    const raw = JSON.parse(await fs.readFile(file, 'utf8')) as { grants?: unknown };
    return Array.isArray(raw.grants) ? (raw.grants as ApprovalGrant[]) : [];
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err;
  }
}

async function writeGrantFile(file: string, grants: readonly ApprovalGrant[]): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const body = JSON.stringify({ schemaVersion: 1, grants }, null, 2) + '\n';
  await fs.writeFile(file, body, { encoding: 'utf8', mode: 0o600 });
  await fs.chmod(file, 0o600);
}

export async function loadUserGrants(file = userApprovalsPath()): Promise<ApprovalGrant[]> {
  return readGrantFile(file);
}

export async function saveGrant(
  input: Omit<ApprovalGrant, 'id' | 'createdAt'>,
  opts: { file?: string; projectRoot?: string; sessionId?: string } = {},
): Promise<{ ok: true; grant: ApprovalGrant } | { ok: false; error: string }> {
  if (input.scope === 'always' && input.grantedVia === 'agent-relayed') {
    return { ok: false, error: 'agent-relayed approvals cannot create allow-always grants' };
  }
  const grant: ApprovalGrant = {
    ...input,
    id: `gr-${randomUUID().slice(0, 12)}`,
    createdAt: new Date().toISOString(),
  };
  const target =
    opts.file ??
    (input.scope === 'session' && opts.projectRoot && opts.sessionId
      ? sessionGrantPath(opts.projectRoot, opts.sessionId)
      : userApprovalsPath());
  const existing = await readGrantFile(target);
  await writeGrantFile(target, [...existing, grant]);
  return { ok: true, grant };
}

export async function revokeGrant(
  idOrPattern: string,
  opts: { file?: string } = {},
): Promise<{ ok: true; removed: number } | { ok: false; error: string }> {
  const target = opts.file ?? userApprovalsPath();
  const existing = await readGrantFile(target);
  const kept = existing.filter((g) => g.id !== idOrPattern && g.pattern !== idOrPattern);
  const removed = existing.length - kept.length;
  if (removed > 0) await writeGrantFile(target, kept);
  return { ok: true, removed };
}

export function matchGrant(
  op: string,
  grants: readonly ApprovalGrant[],
  repoRoot: string,
  now: Date = new Date(),
): ApprovalGrant | null {
  const resolved = path.resolve(repoRoot);
  for (const grant of grants) {
    if (grant.expiresAt && new Date(grant.expiresAt).getTime() <= now.getTime()) continue;
    if (grant.repo !== '*' && path.resolve(grant.repo) !== resolved) continue;
    if (patternMatchesOp(grant.pattern, op)) return grant;
  }
  return null;
}
