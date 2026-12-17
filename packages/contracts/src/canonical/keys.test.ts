import { describe, it, expect } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { keyDir, ensureKeyPair } from './keys.js';

describe('key storage', () => {
  it('creates key pair in isolated dir', () => {
    const dir = mkdtempSync(join(tmpdir(), 'amk-keys-'));
    process.env['AGENTIC_SDLC_KIT_HOME'] = dir;
    const r = ensureKeyPair('test');
    expect(r.created).toBe(true);
    rmSync(dir, { recursive: true, force: true });
    delete process.env['AGENTIC_SDLC_KIT_HOME'];
  });
});
