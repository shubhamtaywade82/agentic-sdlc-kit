// packages/cli/src/application/external-mcp/result-normalizer.ts
//
// Bounds a tool result before anything reads it. The output is untrusted input. Only text
// blocks are returned, and other block types are counted, not passed on. A result over the
// server's limit is refused whole and never truncated, because a cut-off result looks complete.
// A result that is not the protocol's shape — a `content` that is not an array, an `isError`
// that is not a boolean, or a value the kit cannot encode — is `result_malformed`, a failure.
// It is never read as an empty success, because a completed-looking call that returned nothing
// is the worst of both: unnoticed and unrecorded as a fault.

import { digestOf } from './canonical.js';

export interface NormalizedResult {
  readonly content: ReadonlyArray<{ readonly type: 'text'; readonly text: string }>;
  readonly omittedBlocks: number;
}

export type NormalizeOutcome =
  | { readonly ok: true; readonly value: NormalizedResult; readonly outputHash: string }
  | { readonly ok: false; readonly reason: 'tool_error' | 'result_malformed' | 'output_too_large' };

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
  if (result.isError !== undefined && typeof result.isError !== 'boolean') {
    return { ok: false, reason: 'result_malformed' };
  }
  if (!Array.isArray(result.content)) return { ok: false, reason: 'result_malformed' };
  const blocks = result.content;
  let encoded: string;
  try {
    // The bound is measured in UTF-8 bytes of the whole result, not its character count: a
    // text of CJK characters is more bytes than characters, and the limit is a byte limit.
    encoded = JSON.stringify(blocks);
  } catch {
    // A value that cannot be encoded (a cycle, a BigInt) cannot be bounded or digested.
    return { ok: false, reason: 'result_malformed' };
  }
  if (Buffer.byteLength(encoded, 'utf8') > maxOutputBytes) {
    return { ok: false, reason: 'output_too_large' };
  }
  const text = blocks.filter(isTextBlock).map((b) => ({ type: 'text' as const, text: b.text }));
  return {
    ok: true,
    value: { content: text, omittedBlocks: blocks.length - text.length },
    outputHash: digestOf(blocks),
  };
}
