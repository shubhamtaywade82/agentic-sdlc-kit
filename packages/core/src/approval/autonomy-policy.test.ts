import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AUTONOMY_POLICY_FILE, overrideAutonomySourceForTests, readAutonomy } from './autonomy-policy.js';

const uid = process.getuid?.() ?? 0;

describe('readAutonomy', () => {
  let trusted: string;
  let repo: string;
  let file: string;

  beforeEach(async () => {
    trusted = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-autonomy-etc-'));
    repo = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-autonomy-repo-'));
    file = path.join(trusted, 'autonomy.json');
    overrideAutonomySourceForTests({ file, ownerUid: uid, runningUid: uid + 1 });
  });
  afterEach(async () => {
    overrideAutonomySourceForTests(null);
    await fs.rm(trusted, { recursive: true, force: true });
    await fs.rm(repo, { recursive: true, force: true });
  });

  async function write(body: unknown, mode = 0o644): Promise<void> {
    await fs.writeFile(file, typeof body === 'string' ? body : JSON.stringify(body));
    await fs.chmod(file, mode);
  }
  const base = 'https://example.invalid/shop.git';
  const entry = (root: string) => ({ path: root, base });
  const policy = (roots: string[]) => ({ schemaVersion: 1, repositories: roots.map(entry) });

  it('has no switch on the public surface of core', async () => {
    expect(Object.keys(await import('../index.js'))).not.toContain('overrideAutonomySourceForTests');
  });

  it('ships no entry point for replacing its source', async () => {
    const manifest = await fs.readFile(new URL('../../package.json', import.meta.url), 'utf8');
    const { exports } = JSON.parse(manifest) as { exports: Record<string, unknown> };
    expect(Object.keys(exports).filter((key) => key.includes('testing'))).toEqual([]);
  });

  it('is read from a fixed system path', () => {
    expect(AUTONOMY_POLICY_FILE).toBe('/etc/agentic-sdlc-kit/autonomy.json');
  });

  it('is off without the file', () => {
    expect(readAutonomy(repo)).toMatchObject({ enabled: false });
  });

  it('is on for a listed repository, with the base pinned for it', async () => {
    await write(policy([repo]));
    expect(readAutonomy(repo)).toMatchObject({ enabled: true, base });
  });

  it('is off for a repository that is not listed', async () => {
    await write(policy([trusted]));
    expect(readAutonomy(repo)).toMatchObject({ enabled: false });
  });

  it.each([
    ['not JSON', '{'],
    ['another schema version', { schemaVersion: 2, repositories: [{ path: 'ROOT', base: 'https://a.invalid/r' }] }],
    ['no repositories', { schemaVersion: 1 }],
    ['an empty list', { schemaVersion: 1, repositories: [] }],
    ['an unknown key', { schemaVersion: 1, repositories: [{ path: 'ROOT', base: 'https://a.invalid/r' }], extra: true }],
    ['a wildcard, which pins no base', { schemaVersion: 1, repositories: ['*'] }],
    ['a path with no base', { schemaVersion: 1, repositories: ['ROOT'] }],
    ['an entry with no base', { schemaVersion: 1, repositories: [{ path: 'ROOT' }] }],
    ['an unknown entry key', { schemaVersion: 1, repositories: [{ path: 'ROOT', base: 'https://a.invalid/r', x: 1 }] }],
    ['a relative path', { schemaVersion: 1, repositories: [{ path: '.', base: 'https://a.invalid/r' }] }],
    ['a local base', { schemaVersion: 1, repositories: [{ path: 'ROOT', base: 'file:///tmp/r.git' }] }],
    ['an ssh base', { schemaVersion: 1, repositories: [{ path: 'ROOT', base: 'git@example.invalid:o/r.git' }] }],
    ['a plain http base', { schemaVersion: 1, repositories: [{ path: 'ROOT', base: 'http://a.invalid/r' }] }],
  ])('is off for %s', async (_name, body) => {
    await write(typeof body === 'string' ? body : JSON.stringify(body).replaceAll('"ROOT"', JSON.stringify(repo)));
    expect(readAutonomy(repo)).toMatchObject({ enabled: false });
  });

  it.each([0o664, 0o646, 0o666])('is off when others may write the file (%o)', async (mode) => {
    await write(policy([repo]), mode);
    expect(readAutonomy(repo)).toMatchObject({ enabled: false });
  });

  it('is off when others may write its folder', async () => {
    await write(policy([repo]));
    await fs.chmod(trusted, 0o777);
    expect(readAutonomy(repo)).toMatchObject({ enabled: false });
  });

  it('is off when the file is a symbolic link', async () => {
    const real = path.join(repo, 'autonomy.json');
    await fs.writeFile(real, JSON.stringify(policy([repo])));
    await fs.symlink(real, file);
    expect(readAutonomy(repo)).toMatchObject({ enabled: false });
  });

  it('is off when the file belongs to someone else', async () => {
    overrideAutonomySourceForTests({ file, ownerUid: uid + 2, runningUid: uid + 1 });
    await write(policy([repo]));
    expect(readAutonomy(repo)).toMatchObject({ enabled: false });
  });

  it('is off when Kit runs as the owner, or the system has no user ids', async () => {
    await write(policy([repo]));
    overrideAutonomySourceForTests({ file, ownerUid: uid, runningUid: uid });
    expect(readAutonomy(repo)).toMatchObject({ enabled: false });
    overrideAutonomySourceForTests({ file, ownerUid: uid, runningUid: undefined });
    expect(readAutonomy(repo)).toMatchObject({ enabled: false });
  });

  it('can only be replaced by the test runner', () => {
    const runner = process.env['VITEST'];
    delete process.env['VITEST'];
    try {
      expect(() => overrideAutonomySourceForTests(null)).toThrow(/test runner/);
    } finally {
      process.env['VITEST'] = runner;
    }
  });

  it('ignores the environment and the repository', async () => {
    await fs.mkdir(path.join(repo, '.ai-kit'), { recursive: true });
    await fs.writeFile(path.join(repo, '.ai-kit', 'autonomy.json'), JSON.stringify(policy([repo])));
    process.env['KIT_AUTONOMY_FILE'] = path.join(repo, '.ai-kit', 'autonomy.json');
    try {
      expect(readAutonomy(repo)).toMatchObject({ enabled: false });
    } finally {
      delete process.env['KIT_AUTONOMY_FILE'];
    }
  });
});
