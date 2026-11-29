// packages/core/src/workflows/journal-tail.ts
//
// The tail of a run's journal: the last seq and hash that the next append chains onto. An append
// reads the end of the file, never the whole journal, so its cost does not grow with the length
// of the run (issue #57).

import { promises as fs } from 'node:fs';
import type { FileHandle } from 'node:fs/promises';

/** Bytes read per step while looking for the last line. Journal lines are usually far smaller. */
const TAIL_CHUNK_BYTES = 64 * 1024;

export interface JournalTail {
  readonly seq: number;
  readonly hash: string;
}

/**
 * The last seq and hash of a run's journal. A missing file is genesis (null). Any other failure to
 * read or parse the tail throws, so the append fails: writing onto a base that cannot be verified
 * would fork the chain.
 */
export async function readTail(file: string): Promise<JournalTail | null> {
  let handle: FileHandle;
  try {
    handle = await fs.open(file, 'r');
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
  try {
    const { size } = await handle.stat();
    const line = await lastNonEmptyLine(handle, size);
    return line === null ? null : parseTail(line);
  } finally {
    await handle.close();
  }
}

function isNotFound(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'ENOENT';
}

/**
 * Reads backwards in chunks until a newline precedes the last non-blank line, or the start of the
 * file is reached. A newline byte never occurs inside a multi-byte UTF-8 sequence, so decoding a
 * chunk that begins mid-character cannot corrupt the line that is returned.
 */
async function lastNonEmptyLine(handle: FileHandle, size: number): Promise<string | null> {
  let end = size;
  let collected = Buffer.alloc(0);
  while (end > 0) {
    const start = Math.max(0, end - TAIL_CHUNK_BYTES);
    const chunk = Buffer.alloc(end - start);
    const { bytesRead } = await handle.read(chunk, 0, chunk.length, start);
    if (bytesRead !== chunk.length) {
      throw new Error(`short read of the journal tail at byte ${start}`);
    }
    collected = Buffer.concat([chunk, collected]);
    const text = collected.toString('utf8').trimEnd();
    const newline = text.lastIndexOf('\n');
    if (newline !== -1 || start === 0) {
      const line = text.slice(newline + 1);
      return line.trim().length > 0 ? line : null;
    }
    end = start;
  }
  return null;
}

function parseTail(line: string): JournalTail {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    throw new Error('the last journal line is not valid JSON');
  }
  const record = (typeof parsed === 'object' && parsed !== null ? parsed : {}) as {
    seq?: unknown;
    hash?: unknown;
  };
  if (typeof record.seq !== 'number' || typeof record.hash !== 'string') {
    throw new Error('the last journal line has no numeric seq and string hash');
  }
  return { seq: record.seq, hash: record.hash };
}
