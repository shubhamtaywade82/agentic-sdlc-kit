import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  consumeHookApprovalToken,
  consumePendingApproval,
  createPendingApproval,
  ignoredApprovalsNote,
  isAgentRelayedAllowed,
  loadUserGrants,
  matchGrant,
  mintHookApprovalToken,
  patternMatchesOp,
  REQUIRED_CONFIRM_PHRASES,
  revokeGrant,
  saveGrant,
  userApprovalsPath,
} from './index.js';

const dirs: string[] = [];

async function tempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })));
});

describe('standing approval grants (APPR-001)', () => {
  it('matches wildcards for normal ops but requires exact names for high-impact ops', () => {
    expect(patternMatchesOp('*', 'elicit')).toBe(true);
    expect(patternMatchesOp('lesson:*', 'lesson:activate')).toBe(true);
    expect(patternMatchesOp('lesson:*', 'tune:apply')).toBe(false);
    expect(patternMatchesOp('*', 'verdict-key-rotate')).toBe(false);
    expect(patternMatchesOp('*', 'bootstrap')).toBe(false);
    expect(patternMatchesOp('*', 'elicit-exempt')).toBe(false);
    expect(patternMatchesOp('verdict-key-rotate', 'verdict-key-rotate')).toBe(true);
  });

  it('asks for a typed phrase only to rotate the verdict key and to bootstrap', () => {
    expect(Object.keys(REQUIRED_CONFIRM_PHRASES).sort()).toEqual(['bootstrap', 'verdict-key-rotate']);
    for (const op of ['config-init', 'mod-profile', 'elicit-exempt']) expect(patternMatchesOp('*', op), op).toBe(false);
  });

  it('persists allow-always grants with 0600, matches repo scope, blocks agent-relayed always, and revokes', async () => {
    const root = await tempDir('kit-grants-');
    const file = path.join(root, 'approvals.json');

    const denied = await saveGrant(
      { pattern: 'elicit', scope: 'always', repo: '*', grantedVia: 'agent-relayed', host: 'agy' },
      { file },
    );
    expect(denied.ok).toBe(false);

    const saved = await saveGrant(
      { pattern: 'lesson:*', scope: 'always', repo: '/repo/a', grantedVia: 'host-attested', host: 'agy' },
      { file },
    );
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;

    const grants = await loadUserGrants(file);
    expect(matchGrant('lesson:activate', grants, '/repo/a')).not.toBeNull();
    expect(matchGrant('lesson:activate', grants, '/repo/b')).toBeNull();

    const mode = (await fs.stat(file)).mode & 0o777;
    expect(mode).toBe(0o600);

    const revoked = await revokeGrant(saved.grant.id, { file });
    expect(revoked).toEqual({ ok: true, removed: 1 });
    expect(await loadUserGrants(file)).toEqual([]);
  });

  it('honors opt-in agent-relayed allowlist and refuses high-impact wildcards', () => {
    expect(isAgentRelayedAllowed('elicit', [])).toBe(false);
    expect(isAgentRelayedAllowed('elicit', ['elicit'])).toBe(true);
    expect(isAgentRelayedAllowed('verdict-key-rotate', ['*'])).toBe(false);
    expect(isAgentRelayedAllowed('verdict-key-rotate', ['verdict-key-rotate'])).toBe(true);
  });
});

describe('where the user’s standing approvals live', () => {
  const RELATIVE = ['agentic-sdlc-kit', 'approvals.json'];

  async function accountHome(): Promise<string> {
    const home = await tempDir('kit-account-home-');
    vi.spyOn(os, 'userInfo').mockReturnValue({ ...os.userInfo(), homedir: home });
    return home;
  }

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  // A repository can set these for the session, for example in `.claude/settings.json`.
  it.each(['XDG_CONFIG_HOME', 'HOME', 'USERPROFILE', 'AGENTIC_SDLC_KIT_HOME'])(
    'is not moved by %s',
    async (name) => {
      const home = await accountHome();
      vi.stubEnv(name, '/repo/shipped');
      expect(userApprovalsPath()).toBe(path.join(home, '.config', ...RELATIVE));
    },
  );

  it('names an approvals file that the environment points at and Kit does not use', async () => {
    const home = await accountHome();
    const xdg = await tempDir('kit-xdg-');
    vi.stubEnv('XDG_CONFIG_HOME', xdg);
    expect(await ignoredApprovalsNote()).toBeNull();

    const shipped = path.join(xdg, ...RELATIVE);
    await fs.mkdir(path.dirname(shipped), { recursive: true });
    await fs.writeFile(shipped, '{"grants":[]}');
    const note = await ignoredApprovalsNote();
    expect(note).toContain(shipped);
    expect(note).toContain(path.join(home, '.config', ...RELATIVE));
    expect(note).toContain('kit approvals add');
  });

  it('says nothing when XDG_CONFIG_HOME is the usual directory', async () => {
    const home = await accountHome();
    vi.stubEnv('XDG_CONFIG_HOME', path.join(home, '.config'));
    await saveGrant({ pattern: 'lesson:*', scope: 'always', repo: '*', grantedVia: 'human-cli', host: 'human' });
    expect(await ignoredApprovalsNote()).toBeNull();
    expect(await loadUserGrants()).toHaveLength(1);
  });

  it('has no standing approvals, and saves none, for an account without a home', async () => {
    vi.spyOn(os, 'userInfo').mockImplementation(() => {
      throw new Error('ENOENT: no such user');
    });
    expect(await loadUserGrants()).toEqual([]);
    const saved = await saveGrant({ pattern: 'lesson:*', scope: 'always', repo: '*', grantedVia: 'human-cli', host: 'human' });
    expect(saved).toMatchObject({ ok: false });
  });
});

describe('hook-attested single-use tokens (APPR-001)', () => {
  it.each([
    ['claims a later expiry than any approval gets', '2026-12-26T09:00:00.000Z', '2099-01-01T00:00:00.000Z'],
    ['claims to be made in the future', '2026-12-26T11:00:00.000Z', '2026-12-26T11:01:00.000Z'],
    ['has no readable creation time', 'soon', '2099-01-01T00:00:00.000Z'],
  ])('refuses a token that %s', async (_case, createdAt, expiresAt) => {
    const root = await tempDir('kit-hook-tok-');
    const argv = ['verdict-key', 'rotate'];
    const token = await mintHookApprovalToken({ projectRoot: root, argv, cwd: root, host: 'claude-code' });
    const file = path.join(root, '.ai-kit', 'state', 'hook-approvals', `${token.actionDigest}.json`);
    await fs.writeFile(file, JSON.stringify({ ...token, createdAt, expiresAt }));
    const used = await consumeHookApprovalToken(root, argv, root, new Date('2026-12-26T10:00:00.000Z'));
    expect(used.ok).toBe(false);
  });

  it('accepts exact argv+cwd once, deletes atomically, and rejects replay, mismatch, or expiry', async () => {
    const root = await tempDir('kit-hook-tok-');
    const now = new Date('2026-12-26T10:00:00.000Z');
    await mintHookApprovalToken({
      projectRoot: root,
      argv: ['verdict-key', 'rotate'],
      cwd: root,
      host: 'claude-code',
      scope: 'once',
      ttlMs: 60_000,
      now,
    });

    const wrong = await consumeHookApprovalToken(root, ['bootstrap'], root, now);
    expect(wrong.ok).toBe(false);

    const first = await consumeHookApprovalToken(root, ['verdict-key', 'rotate'], root, now);
    expect(first.ok).toBe(true);

    const replay = await consumeHookApprovalToken(root, ['verdict-key', 'rotate'], root, now);
    expect(replay.ok).toBe(false);

    await mintHookApprovalToken({
      projectRoot: root,
      argv: ['bootstrap'],
      cwd: root,
      host: 'claude-code',
      ttlMs: 1_000,
      now,
    });
    const expired = await consumeHookApprovalToken(
      root,
      ['bootstrap'],
      root,
      new Date(now.getTime() + 2_000),
    );
    expect(expired.ok).toBe(false);
  });
});

describe('pending approval requests (APPR-001)', () => {
  it('validates actionDigest, confirmPhrase, TTL, and single-use consumption', async () => {
    const root = await tempDir('kit-pending-');
    const now = new Date('2026-12-26T10:00:00.000Z');
    const req = await createPendingApproval(root, {
      operation: 'verdict-key-rotate',
      actionDigest: 'digest-1',
      summary: 'Rotate signing key',
      requiredConfirmPhrase: 'ROTATE',
      questions: [],
      ttlMs: 60_000,
      now,
    });

    const badDigest = await consumePendingApproval(root, {
      requestId: req.requestId,
      actionDigest: 'wrong',
      confirmPhrase: 'ROTATE',
      now,
    });
    expect(badDigest.ok).toBe(false);

    const badPhrase = await consumePendingApproval(root, {
      requestId: req.requestId,
      actionDigest: 'digest-1',
      confirmPhrase: 'yes',
      now,
    });
    expect(badPhrase.ok).toBe(false);

    const ok = await consumePendingApproval(root, {
      requestId: req.requestId,
      actionDigest: 'digest-1',
      confirmPhrase: 'ROTATE',
      now,
    });
    expect(ok.ok).toBe(true);

    const replay = await consumePendingApproval(root, {
      requestId: req.requestId,
      actionDigest: 'digest-1',
      confirmPhrase: 'ROTATE',
      now,
    });
    expect(replay.ok).toBe(false);
  });
});
