// packages/core/src/learning/store-file.test.ts
//
// The one read path for JSON store files. The contract under test: a missing file is an empty store,
// and anything present either parses or returns an error. A parse callback that throws must become an
// error result too, never a rejected promise, or the caller's Result handling is bypassed.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readStoreFile } from './store-file.js';

async function tmpFile(content?: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-store-file-'));
  const file = path.join(dir, 'store.json');
  if (content !== undefined) await fs.writeFile(file, content, 'utf8');
  return file;
}

describe('readStoreFile', () => {
  it('returns ok(null) for a missing file', async () => {
    const file = await tmpFile();
    expect(await readStoreFile(file, () => ({ ok: true, value: 'x' }))).toEqual({ ok: true, value: null });
  });

  it('returns the parsed value for a valid file', async () => {
    const file = await tmpFile('{"n":1}');
    const result = await readStoreFile(file, (json) => ({ ok: true, value: (json as { n: number }).n }));
    expect(result).toEqual({ ok: true, value: 1 });
  });

  it('returns a CONTRACT_INVALID error naming the file when the parse callback throws', async () => {
    const file = await tmpFile('{"n":1}');
    const result = await readStoreFile(file, () => {
      throw new Error('boom');
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('CONTRACT_INVALID');
    expect(result.error.message).toContain(file);
  });
});
