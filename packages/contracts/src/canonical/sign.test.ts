import { describe, it, expect } from 'vitest';
import { generateSigningKeyPair, signLock, verifyLock } from './sign.js';

describe('Ed25519 lock signing', () => {
  it('verifies with public key only', () => {
    const { publicKey, privateKey } = generateSigningKeyPair();
    const payload = '{"a":1}';
    const sig = signLock(payload, privateKey);
    expect(verifyLock(payload, sig, publicKey)).toBe(true);
  });

  it('fails with wrong key or tampered payload', () => {
    const kp1 = generateSigningKeyPair();
    const kp2 = generateSigningKeyPair();
    const payload = '{"a":1}';
    const sig = signLock(payload, kp1.privateKey);
    expect(verifyLock(payload, sig, kp2.publicKey)).toBe(false);
    expect(verifyLock('{"a":2}', sig, kp1.publicKey)).toBe(false);
  });
});
