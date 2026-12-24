// packages/contracts/src/control-plane/verdict-trust.ts
//
// TK-02: which keys may sign a completion verdict. Kit and every gate read
// the same trust file through this one reader, so they cannot disagree on
// what makes it safe to believe.

import { createHash, createPublicKey, type KeyObject } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  type Stats,
} from 'node:fs';
import { isAbsolute, join } from 'node:path';

/** Lives in `<configDir>/keys/`: a JSON object of keyId → SPKI PEM. */
export const COMPLETION_VERDICT_TRUST_FILE = 'completion-verdict.trusted.json';

const GROUP_OR_OTHER_WRITE = 0o022;
// A trust file holds a handful of keys; anything this big is not one.
const MAX_TRUST_FILE_BYTES = 64 * 1024;

/** The id a verdict names its signing key by, derived from the public key itself. */
export function verdictKeyId(publicKey: KeyObject): string {
  const der = publicKey.export({ type: 'spki', format: 'der' });
  return `kit-verdict-${createHash('sha256').update(der).digest('hex').slice(0, 16)}`;
}

/** The `trustedKeys` for verifyCompletionVerdict; `{}` (refused as `no_trusted_key`) when the file is absent or unsafe. */
export function readTrustedVerdictKeys(configDir: string): Record<string, string> {
  // Relative means the current project, where an agent can plant a trust file.
  if (!isAbsolute(configDir)) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(readUnsharedFile(join(configDir, 'keys', COMPLETION_VERDICT_TRUST_FILE)));
  } catch {
    // Fail closed: a trust file that cannot be read safely trusts nobody.
    return {};
  }
  if (typeof parsed !== 'object' || parsed === null) return {};
  const trusted: Record<string, string> = {};
  for (const [keyId, value] of Object.entries(parsed)) {
    const key = provenPublicKey(keyId, value);
    // Return the key's own export, never the file's text, which may carry more PEM blocks.
    if (key) trusted[keyId] = key.export({ type: 'spki', format: 'pem' }).toString();
  }
  return trusted;
}

function readUnsharedFile(path: string): string {
  if (!lstatSync(path).isFile()) throw new Error(`${path} is not a regular file`);
  // Stat the open descriptor, so the file checked is the file read even if the path is swapped;
  // O_NONBLOCK keeps a FIFO swapped in after the lstat from blocking the open.
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > MAX_TRUST_FILE_BYTES)
      throw new Error(`${path} is not a trust file`);
    if (!onlyCurrentUserCanWrite(stat)) throw new Error(`${path} can be changed by another user`);
    return readFileSync(fd, 'utf8');
  } finally {
    closeSync(fd);
  }
}

function onlyCurrentUserCanWrite(stat: Stats): boolean {
  // Windows reports no uid and synthetic mode bits.
  if (process.platform === 'win32') return true;
  return stat.uid === process.getuid?.() && (stat.mode & GROUP_OR_OTHER_WRITE) === 0;
}

/** Each entry stands alone: a bad one is dropped, because it must not disable the valid key beside it. */
function provenPublicKey(keyId: string, pem: unknown): KeyObject | undefined {
  // createPublicKey also accepts a private key or certificate; the file may hold neither.
  if (typeof pem !== 'string' || !pem.startsWith('-----BEGIN PUBLIC KEY-----')) return undefined;
  try {
    const key = createPublicKey(pem);
    return key.asymmetricKeyType === 'ed25519' && verdictKeyId(key) === keyId ? key : undefined;
  } catch {
    return undefined;
  }
}
