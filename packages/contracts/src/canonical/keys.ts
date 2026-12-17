import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, writeFileSync, chmodSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export function keyDir(): string {
  return join(process.env['AGENTIC_SDLC_KIT_HOME'] ?? join(homedir(), '.config', 'agentic-sdlc-kit'), 'keys');
}

export function ensureKeyPair(name = 'default'): { publicKeyPath: string; privateKeyPath: string; created: boolean } {
  const dir = keyDir();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 });
  const priv = join(dir, `${name}.key`);
  const pub = join(dir, `${name}.pub`);
  if (existsSync(priv) && existsSync(pub)) {
    return { publicKeyPath: pub, privateKeyPath: priv, created: false };
  }
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  writeFileSync(priv, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  chmodSync(priv, 0o600);
  writeFileSync(pub, publicKey.export({ type: 'spki', format: 'pem' }), { mode: 0o644 });
  // one-time warning
  console.warn('WARNING: local signing key is readable by the current OS user. Use a separate user/container/CI secret for stronger isolation.');
  return { publicKeyPath: pub, privateKeyPath: priv, created: true };
}
