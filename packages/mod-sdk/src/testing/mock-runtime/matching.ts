// packages/mod-sdk/src/testing/mock-runtime/matching.ts
//
// Matcher evaluation: which registrations accept an event, mirroring the
// host's `{ tool, command, isReadOnly }` matcher fields.

import type { Matcher } from '../../types/events.js';

function matcherFieldMatches(field: unknown, value: unknown): boolean {
  if (field instanceof RegExp) {
    return typeof value === 'string' && field.test(value);
  }
  if (Array.isArray(field)) {
    return field.some((f) => matcherFieldMatches(f, value));
  }
  return field === value;
}

export function matcherMatches(matcher: Matcher | undefined, e: unknown): boolean {
  if (!matcher) return true;
  if (matcher.tool !== undefined) {
    const tool = (e as { tool?: unknown }).tool;
    if (!matcherFieldMatches(matcher.tool, tool)) return false;
  }
  if (matcher.command !== undefined) {
    const command = (e as { command?: unknown }).command;
    if (!matcherFieldMatches(matcher.command, command)) return false;
  }
  if (matcher.isReadOnly !== undefined) {
    const isReadOnly = (e as { isReadOnly?: unknown }).isReadOnly;
    if (!matcherFieldMatches(matcher.isReadOnly, isReadOnly)) return false;
  }
  return true;
}
