// packages/core/src/project-profile/serializer/shared.ts
//
// Parser primitives shared by the project.yml document reader and its section readers.

import { stripComment } from '../yaml-scalars.js';

/** One raw line of the document with its 1-based number and leading-space indent. */
export interface SectionLine {
  readonly raw: string;
  readonly lineNo: number;
  readonly indent: number;
}

/** A non-blank line of a block body, comment-stripped and trimmed. */
export interface BlockLine {
  readonly line: string;
  readonly lineNo: number;
  readonly indent: number;
}

export class ProfileParseError extends Error {}

/** Strict boolean scalar: only true/false, never a truthy string. */
export function parseStrictBoolean(value: string, lineNo: number, key: string): boolean {
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new ProfileParseError(`line ${lineNo}: ${key} must be true or false, got "${value}"`);
}

/**
 * Collect the body of a block section. Blank lines are skipped; the block ends at the first
 * unindented line, which is NOT consumed. `next` is the index of that line (or the length).
 * Scanning never throws, so validation errors still surface in source order.
 */
export function scanBlock(lines: readonly SectionLine[]): { items: BlockLine[]; next: number } {
  const items: BlockLine[] = [];
  let next = 0;
  for (; next < lines.length; next++) {
    const { raw, lineNo } = lines[next]!;
    const line = stripComment(raw).trim();
    const indent = raw.length - raw.trimStart().length;
    if (!line) continue;
    if (indent === 0) break;
    items.push({ line, lineNo, indent });
  }
  return { items, next };
}

/**
 * Parse a YAML flow-style array: `['a', 'b']`, `["a", "b"]`, `[a, b]`, `[]`.
 * Returns null when the input is not a bracketed flow sequence.
 */
export function parseFlowArray(s: string): string[] | null {
  const t = s.trim();
  if (!t.startsWith('[') || !t.endsWith(']')) return null;
  const inner = t.slice(1, -1).trim();
  if (inner === '') return [];
  return splitFlowItems(inner);
}

/** Split the body of a flow sequence on top-level commas, honouring quotes. */
function splitFlowItems(inner: string): string[] {
  const items: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (quote) {
      if (quote === "'" && ch === "'" && inner[i + 1] === "'") {
        cur += "'";
        i++;
        continue;
      }
      if (ch === quote) {
        quote = null;
        continue;
      }
      cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ',') {
      items.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim() !== '') items.push(cur.trim());
  return items;
}
