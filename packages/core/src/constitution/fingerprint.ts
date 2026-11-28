// packages/core/src/constitution/fingerprint.ts
//
// Stable identity for a violation (ADR-0023 §4). Built from the rule, the
// repository path and the normalized offending snippet, never from a line
// number: unrelated edits above a violation must not change its identity.

import { createHash } from 'node:crypto';

/** Collapses whitespace so reformatting-only edits keep the same fingerprint. */
export function normalizeSnippet(snippet: string): string {
  return snippet.replace(/\s+/g, ' ').trim();
}

export function computeFingerprint(ruleId: string, repoPath: string, snippet: string): string {
  const material = [ruleId, repoPath, normalizeSnippet(snippet)].join('\u0000');
  return createHash('sha256').update(material, 'utf8').digest('hex');
}
