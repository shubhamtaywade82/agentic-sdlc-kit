// packages/core/src/locking/directory-lock.test.ts
//
// The shared directory lock excludes other holders, reclaims a lock left by a dead holder,
// keeps the lock of a holder that still exists however long it has been held, and bounds its wait.
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DirectoryLockTimeoutError,
  processStartIdentity,
  withDirectoryLock,
} from './directory-lock.js';

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-directory-lock-'));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

const lockDir = () => path.join(root, 'resource.lock');
const holderFile = () => path.join(lockDir(), 'holder');
const claim = (pid: number, nonce: string, identity = '') => `${pid}\n${nonce}\n${identity}\n`;
const old = () => new Date(Date.now() - 60 * 60 * 1000);

async function exitedPid(): Promise<number> {
  const child = spawn(process.execPath, ['-e', 'process.exit(0)']);
  const pid = child.pid;
  await new Promise((resolve) => child.on('exit', resolve));
  if (pid === undefined) throw new Error('the child process reported no pid');
  return pid;
}

describe('withDirectoryLock', () => {
  it('runs the work while holding the lock directory, then removes it', async () => {
    const value = await withDirectoryLock(
      lockDir(),
      async () => {
        await expect(fs.stat(lockDir())).resolves.toBeDefined();
        return 42;
      },
      { waitMs: 500 },
    );
    expect(value).toBe(42);
    await expect(fs.stat(lockDir())).rejects.toThrow();
  });

  it('never lets two holders overlap', async () => {
    let active = 0;
    let peak = 0;
    const hold = () =>
      withDirectoryLock(
        lockDir(),
        async () => {
          active += 1;
          peak = Math.max(peak, active);
          await new Promise((resolve) => setTimeout(resolve, 30));
          active -= 1;
        },
        { waitMs: 2000 },
      );
    await Promise.all([hold(), hold(), hold()]);
    expect(peak).toBe(1);
  });

  it('keeps a live holder’s claim, however old the lock is', async () => {
    await fs.mkdir(lockDir(), { recursive: true });
    await fs.writeFile(holderFile(), claim(process.pid, 'another-holder'), 'utf8');
    await fs.utimes(lockDir(), old(), old());
    let ran = false;
    await expect(
      withDirectoryLock(
        lockDir(),
        async () => {
          ran = true;
        },
        { waitMs: 80, pollMs: 10 },
      ),
    ).rejects.toBeInstanceOf(DirectoryLockTimeoutError);
    expect(ran).toBe(false);
    await expect(fs.readFile(holderFile(), 'utf8')).resolves.toBe(
      claim(process.pid, 'another-holder'),
    );
  });

  it('reclaims a claim whose holder process no longer exists', async () => {
    const pid = await exitedPid();
    await fs.mkdir(lockDir(), { recursive: true });
    await fs.writeFile(holderFile(), claim(pid, 'the-dead-holder'), 'utf8');
    await fs.utimes(lockDir(), old(), old());
    await expect(withDirectoryLock(lockDir(), async () => 'ran', { waitMs: 500 })).resolves.toBe(
      'ran',
    );
  });

  it('reclaims a claim that cannot be read only after the stale window', async () => {
    await fs.mkdir(lockDir(), { recursive: true });
    await expect(
      withDirectoryLock(lockDir(), async () => 'never', { waitMs: 80, pollMs: 10 }),
    ).rejects.toBeInstanceOf(DirectoryLockTimeoutError);
    await fs.utimes(lockDir(), old(), old());
    await expect(withDirectoryLock(lockDir(), async () => 'ran', { waitMs: 500 })).resolves.toBe(
      'ran',
    );
  });

  it('leaves a foreign claim for its own holder when a stalled holder releases', async () => {
    await withDirectoryLock(
      lockDir(),
      async () => {
        await fs.writeFile(holderFile(), claim(1, 'the-later-holder'), 'utf8');
      },
      { waitMs: 500 },
    );
    await expect(fs.readFile(holderFile(), 'utf8')).resolves.toBe(claim(1, 'the-later-holder'));
  });

  it('reclaims a claim whose recorded identity no longer matches the live pid', async () => {
    expect(await processStartIdentity(process.pid)).toBeDefined();
    await fs.mkdir(lockDir(), { recursive: true });
    await fs.writeFile(holderFile(), claim(process.pid, 'the-reused-pid', 'not-this-process'), 'utf8');
    await expect(withDirectoryLock(lockDir(), async () => 'ran', { waitMs: 500 })).resolves.toBe(
      'ran',
    );
  });

  it('reclaims a stale regular file at the lock path, but not a fresh one', async () => {
    const legacy = path.join(root, 'legacy.lock');
    await fs.writeFile(legacy, 'legacy file lock\n', 'utf8');
    await fs.utimes(legacy, old(), old());
    await expect(withDirectoryLock(legacy, async () => 'ran', { waitMs: 500 })).resolves.toBe(
      'ran',
    );
    await expect(fs.stat(legacy)).rejects.toThrow();

    const fresh = path.join(root, 'fresh.lock');
    await fs.writeFile(fresh, 'another legacy file lock\n', 'utf8');
    await expect(
      withDirectoryLock(fresh, async () => 'never', { waitMs: 80, pollMs: 10 }),
    ).rejects.toBeInstanceOf(DirectoryLockTimeoutError);
    await expect(fs.readFile(fresh, 'utf8')).resolves.toBe('another legacy file lock\n');
  });
});
