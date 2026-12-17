import { generateKeyPairSync, sign, verify } from 'node:crypto';

export function generateSigningKeyPair() {
  return generateKeyPairSync('ed25519');
}

export function signLock(payload: string, privateKey: import('node:crypto').KeyObject): Buffer {
  return sign(null, Buffer.from(payload, 'utf8'), privateKey);
}

export function verifyLock(payload: string, signature: Buffer, publicKey: import('node:crypto').KeyObject): boolean {
  try {
    return verify(null, Buffer.from(payload, 'utf8'), publicKey, signature);
  } catch {
    return false;
  }
}
