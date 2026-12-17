import { generateKeyPairSync, sign, verify, type KeyObject } from 'node:crypto';

export function generateSigningKeyPair() {
  return generateKeyPairSync('ed25519');
}

export function signLock(payload: string, privateKey: KeyObject): Buffer {
  return sign(null, Buffer.from(payload, 'utf8'), privateKey);
}

export function verifyLock(payload: string, signature: Buffer, publicKey: KeyObject): boolean {
  try {
    return verify(null, Buffer.from(payload, 'utf8'), publicKey, signature);
  } catch {
    return false;
  }
}
