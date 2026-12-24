// packages/core/src/config/verdict-key.test.ts
//
// TK-02 key custody. Every test uses its own temporary config directory; the real one is never read.
import { createPublicKey } from 'node:crypto';
import type * as nodeFs from 'node:fs';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COMPLETION_VERDICT_TRUST_FILE,
  readTrustedVerdictKeys,
  signLock,
  verifyLock,
} from '@agentic-sdlc-kit/contracts';
import { loadVerdictSigner, rotateVerdictKey, verdictKeyPath } from './verdict-key.js';

const crash = vi.hoisted(() => ({ beforeRenameTo: '' }));
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof nodeFs>();
  return {
    ...real,
    renameSync: (from: string, to: string): void => {
      if (to === crash.beforeRenameTo) throw new Error('simulated crash');
      real.renameSync(from, to);
    },
  };
});

let configDir: string;
const keysDir = (): string => path.join(configDir, 'keys');
const keyPath = (): string => verdictKeyPath(configDir);
const trustPath = (): string => path.join(keysDir(), COMPLETION_VERDICT_TRUST_FILE);
const modeOf = (file: string): number => statSync(file).mode & 0o777;

beforeEach(() => {
  configDir = mkdtempSync(path.join(os.tmpdir(), 'kit-verdict-key-'));
});

afterEach(() => {
  crash.beforeRenameTo = '';
  vi.restoreAllMocks();
  rmSync(configDir, { recursive: true, force: true });
});

describe('rotateVerdictKey', () => {
  it('should create a trusted key that signs what signLock and verifyLock agree on', () => {
    const keyId = rotateVerdictKey(configDir);
    const signer = loadVerdictSigner(configDir);
    if (signer.status !== 'ready') throw new Error(`expected ready, got ${signer.status}`);
    expect(signer.keyId).toBe(keyId);
    const publicKey = createPublicKey(readTrustedVerdictKeys(configDir)[keyId] ?? '');
    const signature = signLock('payload', signer.privateKey);
    expect(verifyLock('payload', signature, publicKey)).toBe(true);
  });

  it.skipIf(process.platform === 'win32')(
    'should use 0700 for the directory and 0600 for files',
    () => {
      rotateVerdictKey(configDir);
      expect(modeOf(keysDir())).toBe(0o700);
      expect(modeOf(keyPath())).toBe(0o600);
      expect(modeOf(trustPath())).toBe(0o600);
    },
  );

  it.skipIf(process.platform === 'win32')(
    'should tighten a keys directory that already exists',
    () => {
      mkdirSync(keysDir());
      chmodSync(keysDir(), 0o755);
      rotateVerdictKey(configDir);
      expect(modeOf(keysDir())).toBe(0o700);
    },
  );

  it('should trust only the new key and leave no other file behind', () => {
    const oldId = rotateVerdictKey(configDir);
    const oldKey = path.join(configDir, 'old');
    copyFileSync(keyPath(), oldKey);
    const newId = rotateVerdictKey(configDir);
    expect(newId).not.toBe(oldId);
    expect(Object.keys(readTrustedVerdictKeys(configDir))).toEqual([newId]);
    expect(readdirSync(keysDir()).sort()).toEqual(
      [path.basename(keyPath()), COMPLETION_VERDICT_TRUST_FILE].sort(),
    );
    renameSync(oldKey, keyPath());
    expect(loadVerdictSigner(configDir)).toEqual({ status: 'untrusted', keyId: oldId });
  });

  it('should leave an untrusted key when interrupted, and recover when run again', () => {
    const oldId = rotateVerdictKey(configDir);
    crash.beforeRenameTo = keyPath();
    expect(() => rotateVerdictKey(configDir)).toThrow('simulated crash');
    expect(loadVerdictSigner(configDir)).toEqual({ status: 'untrusted', keyId: oldId });
    expect(readdirSync(keysDir())).toHaveLength(2);

    crash.beforeRenameTo = '';
    // A killed process cannot clean up, so its temporary files are still there on the next run.
    writeFileSync(`${keyPath()}.tmp`, 'left over');
    writeFileSync(`${trustPath()}.tmp`, 'left over');
    const newId = rotateVerdictKey(configDir);
    expect(loadVerdictSigner(configDir)).toMatchObject({ status: 'ready', keyId: newId });
    expect(readdirSync(keysDir())).toHaveLength(2);
  });

  it('should refuse a symlinked keys directory without writing through it', () => {
    const elsewhere = path.join(configDir, 'elsewhere');
    mkdirSync(elsewhere);
    symlinkSync(elsewhere, keysDir());
    expect(() => rotateVerdictKey(configDir)).toThrow(/not a real directory/);
    expect(readdirSync(elsewhere)).toEqual([]);
  });

  it('should refuse a relative config directory, which would put the key in the current project', () => {
    expect(() => rotateVerdictKey('relative-config')).toThrow(/absolute/);
    expect(existsSync('relative-config')).toBe(false);
  });
});

describe('loadVerdictSigner', () => {
  it('should refuse a relative config directory, where an agent could plant its own key pair', () => {
    expect(loadVerdictSigner('relative-config')).toMatchObject({ status: 'refused' });
  });

  it('should report not_configured and create nothing when there is no key', () => {
    expect(loadVerdictSigner(configDir)).toEqual({ status: 'not_configured' });
    expect(readdirSync(configDir)).toEqual([]);
    const missing = path.join(configDir, 'missing');
    expect(loadVerdictSigner(missing)).toEqual({ status: 'not_configured' });
    expect(existsSync(missing)).toBe(false);
  });

  it.skipIf(process.platform === 'win32').each(['644', '640', '620', '601'])(
    'should refuse a key with mode 0%s',
    (mode) => {
      rotateVerdictKey(configDir);
      chmodSync(keyPath(), Number.parseInt(mode, 8));
      expect(loadVerdictSigner(configDir)).toMatchObject({ status: 'refused' });
    },
  );

  it.skipIf(process.platform === 'win32')('should refuse a keys directory open to others', () => {
    rotateVerdictKey(configDir);
    chmodSync(keysDir(), 0o750);
    expect(loadVerdictSigner(configDir)).toMatchObject({ status: 'refused' });
  });

  it('should refuse a symlinked key, even to a safe one', () => {
    rotateVerdictKey(configDir);
    const real = path.join(keysDir(), 'real');
    renameSync(keyPath(), real);
    symlinkSync(real, keyPath());
    expect(loadVerdictSigner(configDir)).toMatchObject({ status: 'refused' });
  });

  it('should refuse a symlinked keys directory', () => {
    rotateVerdictKey(configDir);
    const real = path.join(configDir, 'real');
    renameSync(keysDir(), real);
    symlinkSync(real, keysDir());
    expect(loadVerdictSigner(configDir)).toMatchObject({ status: 'refused' });
  });

  it.skipIf(process.platform === 'win32')('should refuse a key owned by another user', () => {
    rotateVerdictKey(configDir);
    vi.spyOn(process, 'getuid').mockReturnValue(statSync(keyPath()).uid + 1);
    expect(loadVerdictSigner(configDir)).toMatchObject({ status: 'refused' });
  });

  it('should skip the owner and mode checks on Windows, which reports neither', () => {
    const keyId = rotateVerdictKey(configDir);
    chmodSync(keyPath(), 0o644);
    vi.spyOn(process, 'platform', 'get').mockReturnValue('win32');
    expect(loadVerdictSigner(configDir)).toMatchObject({ status: 'ready', keyId });
  });

  it('should refuse a file that is not a private key, without quoting its content', () => {
    rotateVerdictKey(configDir);
    writeFileSync(keyPath(), readFileSync(keyPath(), 'utf8').replace('BEGIN', 'BROKEN'));
    const signer = loadVerdictSigner(configDir);
    expect(signer.status).toBe('refused');
    expect(JSON.stringify(signer)).not.toContain('PRIVATE KEY');
  });

  it('should report untrusted when the trust file is gone', () => {
    const keyId = rotateVerdictKey(configDir);
    rmSync(trustPath());
    expect(loadVerdictSigner(configDir)).toEqual({ status: 'untrusted', keyId });
  });
});
