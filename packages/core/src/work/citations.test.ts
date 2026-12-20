import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkSourceReferences, findSourceReferences } from './citations.js';

const refs = (text: string) => findSourceReferences(text).map((ref) => ref.reference);

describe('source references in an explanation', () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-citations-'));
    await fs.writeFile(path.join(root, 'auth.ts'), 'export const a = 1;\nexport const b = 2;\n');
    await fs.writeFile(path.join(root, 'empty.txt'), '');
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('finds a path with a line and with a line range, each once', () => {
    expect(refs('See auth.ts:1, auth.ts:1-2 and again auth.ts:2.')).toEqual([
      'auth.ts:1',
      'auth.ts:1-2',
      'auth.ts:2',
    ]);
  });

  it('ignores a clock time, a URL and a label', () => {
    expect(refs('At 10:30 and 10:30-11:15; https://example.com:443/status; NOTE:1')).toEqual([]);
  });

  it('ignores an absolute path and parent-directory traversal', () => {
    expect(refs('/etc/passwd:1 and ../secret.txt:1')).toEqual([]);
  });

  it('accepts a reference to an existing file and line', async () => {
    const report = await checkSourceReferences(root, findSourceReferences('auth.ts:1-2'));
    expect(report).toEqual({ checked: 1, invalid: [] });
  });

  it('reports a missing file, a line beyond the end and a reversed range', async () => {
    const report = await checkSourceReferences(
      root,
      findSourceReferences('gone.ts:1 auth.ts:3 auth.ts:2-1'),
    );
    expect(report).toEqual({
      checked: 3,
      invalid: [
        { reference: 'gone.ts:1', reason: 'missing-file' },
        { reference: 'auth.ts:3', reason: 'line-out-of-range' },
        { reference: 'auth.ts:2-1', reason: 'line-out-of-range' },
      ],
    });
  });

  it('treats an empty file as having no line', async () => {
    const report = await checkSourceReferences(root, findSourceReferences('empty.txt:1'));
    expect(report.invalid).toEqual([{ reference: 'empty.txt:1', reason: 'line-out-of-range' }]);
  });

  it('does not follow a symbolic link to a file outside the project', async () => {
    const elsewhere = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-citations-outside-'));
    try {
      await fs.writeFile(path.join(elsewhere, 'secret.txt'), 'hidden\n');
      await fs.symlink(path.join(elsewhere, 'secret.txt'), path.join(root, 'link.txt'));
      const report = await checkSourceReferences(root, findSourceReferences('link.txt:1'));
      expect(report.invalid).toEqual([{ reference: 'link.txt:1', reason: 'not-a-regular-file' }]);
    } finally {
      await fs.rm(elsewhere, { recursive: true, force: true });
    }
  });
});
