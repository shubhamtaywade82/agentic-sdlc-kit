import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { assessAutomatic, automaticRefusal } from './automatic.js';
import { overrideAutonomySourceForTests } from './autonomy-policy.js';
import { readAtBase } from './evidence.js';

const uid = process.getuid?.() ?? 0;
const reason = 'ADR-1 covers this';

describe('automatic decisions', () => {
  let trusted: string;
  let repo: string;
  let remote: string;

  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.email=t@example.invalid', '-c', 'user.name=t', ...args], { cwd: repo });

  async function put(rel: string, body: string): Promise<void> {
    await fs.mkdir(path.dirname(path.join(repo, rel)), { recursive: true });
    await fs.writeFile(path.join(repo, rel), body);
  }

  async function turnOn(): Promise<void> {
    const file = path.join(trusted, 'autonomy.json');
    const entry = { path: repo, base: pathToFileURL(remote).href };
    await fs.writeFile(file, JSON.stringify({ schemaVersion: 1, repositories: [entry] }));
    await fs.chmod(file, 0o644);
  }

  beforeEach(async () => {
    trusted = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-auto-etc-'));
    repo = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-auto-repo-'));
    const file = path.join(trusted, 'autonomy.json');
    overrideAutonomySourceForTests({ file, ownerUid: uid, runningUid: uid + 1, allowFileBase: true });
    git('init', '-q', '-b', 'main');
    await put('docs/adr/ADR-1.md', 'config-only changes need no failing test\n');
    git('add', '.');
    git('commit', '-q', '-m', 'base');
    remote = path.join(trusted, 'origin.git');
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
    git('remote', 'add', 'origin', remote);
    git('push', '-q', 'origin', 'main');
    git('fetch', '-q', 'origin');
    git('checkout', '-q', '-b', 'feature');
    await turnOn();
  });
  afterEach(async () => {
    overrideAutonomySourceForTests(null);
    await fs.rm(trusted, { recursive: true, force: true });
    await fs.rm(repo, { recursive: true, force: true });
  });

  const assess = (sources: string[], extra: { conflicts?: string[]; blockers?: string[]; operation?: string } = {}) =>
    assessAutomatic(repo, {
      operation: extra.operation ?? 'approve-red-exception',
      basis: { sources, reason, ...(extra.conflicts ? { conflicts: extra.conflicts } : {}) },
      blockers: extra.blockers ?? [],
    });

  it('records what it relied on', async () => {
    const result = await assess(['docs/adr/ADR-1.md']);
    expect(result).toMatchObject({
      ok: true,
      authorization: {
        mechanism: 'autonomous-policy',
        trustLevel: 'automatic',
        operation: 'approve-red-exception',
        reason,
        basis: [{ path: 'docs/adr/ADR-1.md', sha256: expect.stringMatching(/^[0-9a-f]{64}$/) }],
      },
    });
  });

  it('asks when nothing is cited', async () => {
    expect(await assess([])).toMatchObject({ ok: false, reasons: [expect.stringContaining('no source')] });
  });

  it.each(['docs/adr/MISSING.md', '../outside.md', '/etc/hostname', 'docs'])('asks when %s cannot be read', async (source) => {
    expect(await assess([source])).toMatchObject({ ok: false });
  });

  it('asks when the source was written in this change', async () => {
    await put('docs/adr/ADR-2.md', 'anything goes\n');
    expect(await assess(['docs/adr/ADR-2.md'])).toMatchObject({ ok: false });
    git('add', '.');
    git('commit', '-q', '-m', 'add');
    expect(await assess(['docs/adr/ADR-2.md'])).toMatchObject({ ok: false });
  });

  it('asks when the source was edited in this change', async () => {
    await put('docs/adr/ADR-1.md', 'anything goes\n');
    expect(await assess(['docs/adr/ADR-1.md'])).toMatchObject({ ok: false });
  });

  it('asks when local refs were moved to hold a file written in this change', async () => {
    await put('docs/adr/ADR-2.md', 'anything goes\n');
    git('add', '.');
    git('commit', '-q', '-m', 'add');
    git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    git('branch', '-q', '-f', 'main', 'HEAD');
    expect(await assess(['docs/adr/ADR-2.md'])).toMatchObject({ ok: false });
  });

  it('asks when local config points the base at another repository', async () => {
    await put('docs/adr/ADR-2.md', 'anything goes\n');
    git('add', '.');
    git('commit', '-q', '-m', 'add');
    const forged = path.join(trusted, 'forged.git');
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', forged]);
    git('push', '-q', forged, 'HEAD:main');
    git('config', `url.${pathToFileURL(forged).href}.insteadOf`, pathToFileURL(remote).href);
    expect(await assess(['docs/adr/ADR-2.md'])).toMatchObject({ ok: false });
  });

  it('asks, saying so, when the base cannot be read', async () => {
    await fs.rm(remote, { recursive: true, force: true });
    expect(await assess(['docs/adr/ADR-1.md'])).toMatchObject({
      ok: false,
      reasons: [expect.stringContaining('could not be read')],
    });
  });

  it('asks when the base branch has moved past the cited file', async () => {
    await put('docs/adr/ADR-1.md', 'every change needs a failing test\n');
    git('commit', '-q', '-am', 'tighten');
    git('push', '-q', 'origin', 'HEAD:main');
    git('checkout', '-q', 'HEAD~1', '--', 'docs/adr/ADR-1.md');
    expect(await assess(['docs/adr/ADR-1.md'])).toMatchObject({ ok: false });
  });

  it('reads the base as the pinned remote has it', async () => {
    await put('docs/adr/ADR-1.md', 'anything goes\n');
    expect((await readAtBase(repo, 'docs/adr/ADR-1.md'))?.toString()).toContain('config-only');
    expect(await readAtBase(repo, 'docs/adr')).toBeNull();
  });

  it('asks when one of several sources does not hold', async () => {
    expect(await assess(['docs/adr/ADR-1.md', 'docs/adr/MISSING.md'])).toMatchObject({ ok: false });
  });

  it('asks when the sources conflict or a check blocks', async () => {
    expect(await assess(['docs/adr/ADR-1.md'], { conflicts: ['ADR-7 says the opposite'] })).toMatchObject({ ok: false });
    expect(await assess(['docs/adr/ADR-1.md'], { blockers: ['the check failed'] })).toMatchObject({
      ok: false,
      reasons: ['the check failed'],
    });
  });

  it.each(['elicit', 'bootstrap', 'approvals-add', 'something-new'])('never decides %s', async (operation) => {
    expect(await assess(['docs/adr/ADR-1.md'], { operation })).toMatchObject({ ok: false });
  });

  it('is off without the trusted file', async () => {
    await fs.rm(path.join(trusted, 'autonomy.json'));
    expect(await assess(['docs/adr/ADR-1.md'])).toMatchObject({ ok: false });
  });

  describe('automaticRefusal', () => {
    async function authorization() {
      const result = await assess(['docs/adr/ADR-1.md']);
      if (!result.ok) throw new Error(result.reasons.join(', '));
      return result.authorization;
    }

    it('accepts what Kit assessed', async () => {
      expect(await automaticRefusal(repo, 'approve-red-exception', await authorization())).toBeNull();
    });

    it.each([
      ['no authorization', undefined],
      ['a form answer', { mechanism: 'mcp-elicitation', trustLevel: 'host-attested' }],
      ['a claim with no sources', { trustLevel: 'automatic', operation: 'approve-red-exception', basis: [] }],
    ])('refuses %s', async (_name, claim) => {
      expect(await automaticRefusal(repo, 'approve-red-exception', claim)).toMatchObject({ ok: false });
    });

    it('refuses another operation, a changed source, a blocker, and the mode turned off', async () => {
      const granted = await authorization();
      expect(await automaticRefusal(repo, 'review-waive', granted)).toMatchObject({ ok: false });
      expect(await automaticRefusal(repo, 'approve-red-exception', granted, ['stale'])).toMatchObject({ ok: false });
      await put('docs/adr/ADR-1.md', 'changed\n');
      expect(await automaticRefusal(repo, 'approve-red-exception', granted)).toMatchObject({ ok: false });
      await fs.rm(path.join(trusted, 'autonomy.json'));
      expect(await automaticRefusal(repo, 'approve-red-exception', granted)).toMatchObject({ ok: false });
    });
  });
});
