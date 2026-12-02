// packages/cli/src/application/external-mcp/result-normalizer.ts
//
// Bounds a tool result before anything reads it. The output is untrusted input. Only text
// blocks are returned, and other block types are counted, not passed on. A result over the
// server's limit is refused whole and never truncated, because a cut-off result looks complete.

import { digestOf } from './canonical.js';

export interface NormalizedResult {
  readonly content: ReadonlyArray<{ readonly type: 'text'; readonly text: string }>;
  readonly omittedBlocks: number;
}

export type NormalizeOutcome =
  | { readonly ok: true; readonly value: NormalizedResult; readonly outputHash: string }
  | { readonly ok: false; readonly reason: 'tool_error' | 'output_too_large' };

function isTextBlock(block: unknown): block is { type: 'text'; text: string } {
  if (block === null || typeof block !== 'object') return false;
  const b = block as { type?: unknown; text?: unknown };
  return b.type === 'text' && typeof b.text === 'string';
}

export function normalizeResult(
  result: { content?: unknown; isError?: unknown },
  maxOutputBytes: number,
): NormalizeOutcome {
  if (result.isError === true) return { ok: false, reason: 'tool_error' };
  const blocks = Array.isArray(result.content) ? result.content : [];
  if (Buffer.byteLength(JSON.stringify(blocks), 'utf8') > maxOutputBytes) {
    return { ok: false, reason: 'output_too_large' };
  }
  const text = blocks.filter(isTextBlock).map((b) => ({ type: 'text' as const, text: b.text }));
  return {
    ok: true,
    value: { content: text, omittedBlocks: blocks.length - text.length },
    outputHash: digestOf(blocks),
  };
}
