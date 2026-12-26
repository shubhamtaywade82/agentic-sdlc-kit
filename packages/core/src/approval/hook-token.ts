// Single-use hook-attested execution tokens (ADR-0060 Mechanism B).
// Written only by an interactive host hook; atomically unlinked on consume.

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { kitStateRoot } from '../workflows/state-root.js';

export interface HookApprovalToken {
  readonly actionDigest: string;
  readonly argv: readonly string[];
  readonly cwd: string;
  readonly issuedBy: 'host-hook';
  readonly host: string;
  readonly scope: 'once' | 'session' | 'always';
  readonly grantId?: string;
  readonly createdAt: string;
  readonly expiresAt: string;
}

const DEFAULT_TTL_MS = 60_000;

export function computeActionDigest(argv: readonly string[], cwd: string): string {
  const canonical = JSON.stringify({ argv: [...argv], cwd: path.resolve(cwd) });
  return createHash('sha256').update(canonical).digest('hex');
}

function tokenPath(projectRoot: string, digest: string): string {
  return path.join(kitStateRoot(projectRoot), 'state', 'hook-approvals', `${digest}.json`);
}

export async function mintHookApprovalToken(input: {
  projectRoot: string;
  argv: readonly string[];
  cwd: string;
  host: string;
  scope?: 'once' | 'session' | 'always';
  grantId?: string;
  ttlMs?: number;
  now?: Date;
}): Promise<HookApprovalToken> {
  const now = input.now ?? new Date();
  const digest = computeActionDigest(input.argv, input.cwd);
  const token: HookApprovalToken = {
    actionDigest: digest,
    argv: [...input.argv],
    cwd: path.resolve(input.cwd),
    issuedBy: 'host-hook',
    host: input.host,
    scope: input.scope ?? 'once',
    ...(input.grantId ? { grantId: input.grantId } : {}),
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + (input.ttlMs ?? DEFAULT_TTL_MS)).toISOString(),
  };
  const file = tokenPath(input.projectRoot, digest);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(token, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
  await fs.chmod(file, 0o600);
  return token;
}

/** The file is inside the project, so its own expiry is not trusted: no approval outlives the hook's lifetime. */
function isLive(token: HookApprovalToken, now: number): boolean {
  const created = Date.parse(token.createdAt);
  return created <= now && now < Math.min(Date.parse(token.expiresAt), created + DEFAULT_TTL_MS);
}

export async function consumeHookApprovalToken(
  projectRoot: string,
  argv: readonly string[],
  cwd: string,
  now: Date = new Date(),
): Promise<{ ok: true; token: HookApprovalToken } | { ok: false; reason: string }> {
  const digest = computeActionDigest(argv, cwd);
  const file = tokenPath(projectRoot, digest);
  let raw: string;
  try {
    raw = await fs.readFile(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return { ok: false, reason: 'no matching hook approval token' };
    }
    return { ok: false, reason: 'hook approval token unreadable' };
  }
  try {
    // Unlink before validating expiry so even a stale or malformed token cannot be replayed.
    await fs.unlink(file);
  } catch {
    return { ok: false, reason: 'hook approval token already consumed' };
  }
  const token = JSON.parse(raw) as HookApprovalToken;
  if (token.issuedBy !== 'host-hook' || token.actionDigest !== digest) {
    return { ok: false, reason: 'hook approval token mismatch' };
  }
  if (!isLive(token, now.getTime())) {
    return { ok: false, reason: 'hook approval token expired' };
  }
  return { ok: true, token };
}
