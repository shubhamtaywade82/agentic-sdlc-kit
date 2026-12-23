// packages/contracts/src/control-plane/verdict-trust.test.ts
//
// TK-02: which verdict keys a gate may trust. Real files in a temporary
// config directory; only the current uid is faked, because a test cannot
// create a file owned by someone else.

import { createHash, generateKeyPairSync, type KeyObject } from 'node:crypto';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import type * as NodeFs from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COMPLETION_VERDICT_TRUST_FILE,
  readTrustedVerdictKeys,
  verdictKeyId,
} from './verdict-trust.js';

// Lets one test swap the file between the reader's lstat and its open.
const afterLstat = vi.hoisted(() => ({ run: undefined as (() => void) | undefined }));
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof NodeFs>();
  const lstatSync = (...args: Parameters<typeof fs.lstatSync>) => {
    const stat = fs.lstatSync(...args);
    const run = afterLstat.run;
    afterLstat.run = undefined;
    run?.();
    return stat;
  };
  return { ...fs, lstatSync };
});

const onPosix = it.skipIf(process.platform === 'win32');

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const spkiPem = (key: KeyObject): string => key.export({ type: 'spki', format: 'pem' }).toString();
const PEM = spkiPem(publicKey);
const KEY_ID = verdictKeyId(publicKey);

let configDir: string;
let trustFile: string;

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), 'verdict-trust-'));
  mkdirSync(join(configDir, 'keys'));
  trustFile = join(configDir, 'keys', COMPLETION_VERDICT_TRUST_FILE);
});

afterEach(() => {
  afterLstat.run = undefined;
  vi.restoreAllMocks();
  rmSync(configDir, { recursive: true, force: true });
});

function writeTrust(content: unknown, mode = 0o600): void {
  writeFileSync(trustFile, typeof content === 'string' ? content : JSON.stringify(content));
  chmodSync(trustFile, mode);
}

describe('verdictKeyId', () => {
  it('is kit-verdict- plus the first 16 hex of SHA-256 over the SPKI DER', () => {
    const der = publicKey.export({ type: 'spki', format: 'der' });
    expect(KEY_ID).toBe(
      `kit-verdict-${createHash('sha256').update(der).digest('hex').slice(0, 16)}`,
    );
    expect(KEY_ID).toMatch(/^kit-verdict-[0-9a-f]{16}$/);
  });
});

describe('readTrustedVerdictKeys: a safe trust file', () => {
  it('returns every key by its id', () => {
    const other = generateKeyPairSync('ed25519').publicKey;
    const trusted = { [KEY_ID]: PEM, [verdictKeyId(other)]: spkiPem(other) };
    writeTrust(trusted);
    expect(readTrustedVerdictKeys(configDir)).toEqual(trusted);
  });

  onPosix('accepts a file others can read but not write', () => {
    writeTrust({ [KEY_ID]: PEM }, 0o644);
    expect(readTrustedVerdictKeys(configDir)).toEqual({ [KEY_ID]: PEM });
  });

  it('skips the owner and mode checks where the platform has no uid (Windows)', () => {
    writeTrust({ [KEY_ID]: PEM }, 0o666);
    vi.spyOn(process, 'platform', 'get').mockReturnValue('win32');
    expect(readTrustedVerdictKeys(configDir)).toEqual({ [KEY_ID]: PEM });
  });
});

describe('readTrustedVerdictKeys: an unsafe trust file trusts nothing', () => {
  it('returns {} when the file is missing', () => {
    expect(readTrustedVerdictKeys(configDir)).toEqual({});
  });

  // On Windows the temporary directory can be on another drive, which has no relative path.
  onPosix('returns {} for a relative directory, which would trust whatever project the command runs in', () => {
    writeTrust({ [KEY_ID]: PEM });
    expect(readTrustedVerdictKeys(relative(process.cwd(), configDir))).toEqual({});
  });

  it('returns {} when the path is a directory', () => {
    mkdirSync(trustFile);
    expect(readTrustedVerdictKeys(configDir)).toEqual({});
  });

  it('returns {} for a file larger than any real trust file', () => {
    writeTrust(JSON.stringify({ [KEY_ID]: PEM }) + ' '.repeat(1024 * 1024));
    expect(readTrustedVerdictKeys(configDir)).toEqual({});
  });

  onPosix('returns {} without blocking when a FIFO sits at the path once lstat has passed', () => {
    writeTrust({ [KEY_ID]: PEM });
    afterLstat.run = () => {
      rmSync(trustFile);
      execFileSync('mkfifo', ['-m', '600', trustFile]);
    };
    expect(readTrustedVerdictKeys(configDir)).toEqual({});
  });

  for (const content of ['', '{ not json', 'null', '"text"', '42', JSON.stringify([PEM])]) {
    it(`returns {} for the content ${JSON.stringify(content.slice(0, 20))}`, () => {
      writeTrust(content);
      expect(readTrustedVerdictKeys(configDir)).toEqual({});
    });
  }

  onPosix('returns {} when the file is a symlink to a valid trust file', () => {
    writeTrust({ [KEY_ID]: PEM });
    const target = join(configDir, 'elsewhere.json');
    renameSync(trustFile, target);
    symlinkSync(target, trustFile);
    expect(readTrustedVerdictKeys(configDir)).toEqual({});
  });

  for (const mode of [0o666, 0o620, 0o602]) {
    onPosix(`returns {} when others can write it (mode ${mode.toString(8)})`, () => {
      writeTrust({ [KEY_ID]: PEM }, mode);
      expect(readTrustedVerdictKeys(configDir)).toEqual({});
    });
  }

  onPosix('returns {} when another user owns it', () => {
    writeTrust({ [KEY_ID]: PEM });
    const realUid = process.getuid!();
    vi.spyOn(process as Required<NodeJS.Process>, 'getuid').mockReturnValue(realUid + 1);
    expect(readTrustedVerdictKeys(configDir)).toEqual({});
  });
});

describe('readTrustedVerdictKeys: an entry that does not prove its id is dropped', () => {
  const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey;
  const bogusEntries: Array<[string, string, unknown]> = [
    ['a value that is not a PEM', 'kit-verdict-0000000000000000', 'not a pem'],
    ['a value that is not a string', 'kit-verdict-0000000000000000', 42],
    ['a valid key filed under another id', 'kit-verdict-0000000000000000', PEM],
    ['a private key', KEY_ID, privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()],
    ['a key that is not Ed25519', verdictKeyId(rsa), spkiPem(rsa)],
  ];

  for (const [name, keyId, value] of bogusEntries) {
    it(`drops ${name} and keeps the valid entry beside it`, () => {
      const valid = generateKeyPairSync('ed25519').publicKey;
      const kept = { [verdictKeyId(valid)]: spkiPem(valid) };
      writeTrust({ [keyId]: value, ...kept });
      expect(readTrustedVerdictKeys(configDir)).toEqual(kept);
    });
  }
});

describe('readTrustedVerdictKeys: the value returned', () => {
  it('is the public key alone when other PEM blocks follow it', () => {
    const extra = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    writeTrust({ [KEY_ID]: PEM + extra });
    expect(readTrustedVerdictKeys(configDir)).toEqual({ [KEY_ID]: PEM });
  });
});
