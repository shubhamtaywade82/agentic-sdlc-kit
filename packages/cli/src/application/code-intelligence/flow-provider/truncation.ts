// packages/cli/src/application/code-intelligence/flow-provider/truncation.ts
//
// Whether the lists of an answer are whole. The provider cuts long lists and says so; a list that lost
// the flag reads as every caller there is.

export const TRUNCATED_CAVEAT =
  "At least one list was cut at the provider's limit, so more callers, dependencies or tests exist than are shown.";

/**
 * One flag from several parts: cut when any part was, and whole only when every part said it was. Otherwise the
 * answer carries no flag, because a provider that does not report a cut has not reported a whole list either.
 */
export function truncation(parts: readonly unknown[]): { readonly truncated?: boolean } {
  if (parts.some((part) => part === true)) return { truncated: true };
  return parts.length > 0 && parts.every((part) => part === false) ? { truncated: false } : {};
}
