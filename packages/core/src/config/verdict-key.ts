// packages/core/src/config/verdict-key.ts
//
// TK-02: custody of the key that signs completion verdicts. Loading never creates a key: one that appeared
// silently would hide a deleted or swapped one.

import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
} from 'node:crypto';
import {
  chmodSync,
  closeSync,
  constants,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
  type Stats,
} from 'node:fs';
import path from 'node:path';
import {
  COMPLETION_VERDICT_TRUST_FILE,
  readTrustedVerdictKeys,
  verdictKeyId,
} from '@agentic-sdlc-kit/contracts';
import { escapeControls } from '../text/escape-controls.js';
import { accountConfigDir, kitUserConfigDir } from './user-config.js';

const GROUP_OR_OTHER = 0o077;
export const NO_KEY_HOME = 'this account has no home directory to keep the signing key in';

/** Only a trusted key comes with its private half, so nothing can sign with a key the gates would refuse. */
export type VerdictSigner =
  | { readonly status: 'ready'; readonly keyId: string; readonly privateKey: KeyObject }
  | { readonly status: 'untrusted'; readonly keyId: string }
  | { readonly status: 'not_configured' }
  | { readonly status: 'refused'; readonly reason: string };

/** The keys that may sign this user's verdicts: only those in the account's own configuration. */
export function trustedVerdictKeys(): Record<string, string> {
  const dir = accountConfigDir();
  return dir === null ? {} : readTrustedVerdictKeys(dir);
}

/** The signer from the account's own configuration. */
export function accountVerdictSigner(): VerdictSigner {
  const dir = accountConfigDir();
  return dir === null ? { status: 'refused', reason: NO_KEY_HOME } : loadVerdictSigner(dir);
}

/** Tells a user who keeps their configuration elsewhere that the signing keys there are not used. */
export function ignoredVerdictKeysNote(): string | null {
  const used = accountConfigDir();
  const named = kitUserConfigDir();
  if (named === used || !existsSync(path.join(named, 'keys'))) return null;
  return (
    `Kit does not use the signing keys in ${escapeControls(path.join(named, 'keys'))}. An environment variable ` +
    `points there, and a project can set that variable. Kit uses only ${used === null ? 'your account home, and this account has none' : path.join(used, 'keys')}. ` +
    'If those keys are yours, make one there with `kit verdict-key rotate` and re-run verify in open runs.'
  );
}

/** Where the private signing key lives for a kit config directory. */
export function verdictKeyPath(configDir: string): string {
  return path.join(configDir, 'keys', 'completion-verdict.key');
}

/** Creates or replaces the signing key, trusts only the new one, and returns its id. */
export function rotateVerdictKey(configDir: string): string {
  const keyPath = verdictKeyPath(configDir);
  const trustPath = path.join(path.dirname(keyPath), COMPLETION_VERDICT_TRUST_FILE);
  // Fixed names, so a rotation that was killed leaves its files where the next one removes them.
  const newKey = `${keyPath}.tmp`;
  const newTrust = `${trustPath}.tmp`;
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const keyId = verdictKeyId(publicKey);
  const trusted = { [keyId]: publicKey.export({ type: 'spki', format: 'pem' }) };

  securePrivateDirectory(path.dirname(keyPath));
  try {
    writeNewPrivateFile(newKey, privateKey.export({ type: 'pkcs8', format: 'pem' }).toString());
    writeNewPrivateFile(newTrust, `${JSON.stringify(trusted, null, 2)}\n`);
    // Trust first: a crash between the renames leaves an untrusted old key, never a trusted one.
    renameSync(newTrust, trustPath);
    renameSync(newKey, keyPath);
  } finally {
    rmSync(newKey, { force: true });
    rmSync(newTrust, { force: true });
  }
  return keyId;
}

/** Reads the signing key without creating anything; every unsafe or unreadable key is `refused`. */
export function loadVerdictSigner(configDir: string): VerdictSigner {
  const keyPath = verdictKeyPath(configDir);
  try {
    // Relative means the current project, where an agent can plant a key pair and trust file.
    if (!path.isAbsolute(configDir)) throw new Error(`${configDir} is not an absolute path`);
    if (!lstatSync(keyPath, { throwIfNoEntry: false })) return { status: 'not_configured' };
    const keysDir = path.dirname(keyPath);
    const directory = lstatSync(keysDir);
    if (!directory.isDirectory()) throw new Error(`${keysDir} is not a real directory`);
    assertPrivate(directory, keysDir);
    const privateKey = parsePrivateKey(readPrivateFile(keyPath), keyPath);
    const keyId = verdictKeyId(createPublicKey(privateKey));
    if (!Object.hasOwn(readTrustedVerdictKeys(configDir), keyId)) {
      return { status: 'untrusted', keyId };
    }
    return { status: 'ready', keyId, privateKey };
  } catch (err) {
    return { status: 'refused', reason: (err as Error).message };
  }
}

function securePrivateDirectory(directory: string): void {
  // A relative XDG_CONFIG_HOME would put the private key inside whatever project the command ran in.
  if (!path.isAbsolute(directory)) throw new Error(`${directory} is not an absolute path`);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  if (!lstatSync(directory).isDirectory()) throw new Error(`${directory} is not a real directory`);
  // mkdir leaves the mode of an existing directory alone; chmod also fails for a foreign owner.
  chmodSync(directory, 0o700);
}

function writeNewPrivateFile(file: string, text: string): void {
  rmSync(file, { force: true });
  writeFileSync(file, text, { flag: 'wx', mode: 0o600 });
}

function readPrivateFile(file: string): string {
  // Windows has no O_NOFOLLOW, so this is what refuses a symlink there.
  if (!lstatSync(file).isFile()) throw new Error(`${file} is not a regular file`);
  // Stat the open descriptor, so the file checked is the file read; O_NONBLOCK keeps a FIFO from hanging it.
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) throw new Error(`${file} is not a regular file`);
    assertPrivate(stat, file);
    return readFileSync(fd, 'utf8');
  } finally {
    closeSync(fd);
  }
}

function assertPrivate(stat: Stats, file: string): void {
  // Windows reports no uid and synthetic mode bits.
  if (process.platform === 'win32') return;
  if (stat.uid !== process.getuid?.()) throw new Error(`${file} belongs to another user`);
  if ((stat.mode & GROUP_OR_OTHER) !== 0) throw new Error(`${file} is open to other users`);
}

function parsePrivateKey(pem: string, file: string): KeyObject {
  let key: KeyObject;
  try {
    key = createPrivateKey(pem);
  } catch (err) {
    throw new Error(`${file} is not a private key`, { cause: err });
  }
  if (key.asymmetricKeyType !== 'ed25519') throw new Error(`${file} is not an Ed25519 key`);
  return key;
}
