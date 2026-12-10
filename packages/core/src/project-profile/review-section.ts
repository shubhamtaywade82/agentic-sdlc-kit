// packages/core/src/project-profile/review-section.ts
//
// Strict YAML parser and serializer for the optional `review:` section
// of .ai-kit/project.yml. Unsupported keys or malformed scalars fail closed.

import type { ProjectProfile } from '@agentic-sdlc-kit/contracts';
import { stripComment, unquote } from './yaml-scalars.js';

type Section = NonNullable<ProjectProfile['review']>;
type Line = { readonly raw: string; readonly lineNo: number; readonly indent: number };

const KEYS = new Set(['required', 'blockOn', 'scanners']);

function parseBoolean(value: string, lineNo: number): boolean {
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new Error(`line ${lineNo}: required must be true or false, got "${value}"`);
}

function parseFlowArray(rawValue: string, lineNo: number): string[] {
  const inner = rawValue.slice(1, -1).trim();
  if (!inner) return [];
  return inner.split(',').map((item) => {
    const cleaned = unquote(item.trim());
    if (!cleaned) throw new Error(`line ${lineNo}: empty item in review array`);
    return cleaned;
  });
}

function readBlockItems(lines: readonly Line[], start: number): { items: string[]; next: number } {
  const items: string[] = [];
  let i = start;
  while (i < lines.length) {
    const text = stripComment(lines[i]!.raw).trim();
    const indent = lines[i]!.raw.length - lines[i]!.raw.trimStart().length;
    if (!text) {
      i++;
      continue;
    }
    if (indent < 4 || !text.startsWith('- ')) break;
    items.push(unquote(text.slice(2).trim()));
    i++;
  }
  return { items, next: i };
}

function readListValue(
  lines: readonly Line[],
  idx: number,
  rest: string,
): { items: string[]; next: number } {
  const trimmed = rest.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return { items: parseFlowArray(trimmed, lines[idx]!.lineNo), next: idx + 1 };
  }
  if (trimmed === '') return readBlockItems(lines, idx + 1);
  throw new Error(`line ${lines[idx]!.lineNo}: expected list value, got "${trimmed}"`);
}

function parseReviewEntry(
  lines: readonly Line[],
  idx: number,
  section: Record<string, unknown>,
): number {
  const { raw, lineNo } = lines[idx]!;
  const line = stripComment(raw).trim();
  const indent = raw.length - raw.trimStart().length;
  const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
  if (!kv || indent !== 2 || !KEYS.has(kv[1] ?? '')) {
    throw new Error(
      `line ${lineNo}: unsupported key under review: (expected one of: ${[...KEYS].join(', ')})`,
    );
  }
  const key = kv[1]!;
  const val = kv[2] ?? '';
  if (key === 'required') {
    section.required = parseBoolean(unquote(val), lineNo);
    return idx + 1;
  }
  const parsed = readListValue(lines, idx, val);
  section[key] = parsed.items;
  return parsed.next;
}

export function parseReviewSection(lines: readonly Line[]): {
  review: Section;
  next: number;
} {
  const section: Record<string, unknown> = {};
  let i = 0;
  while (i < lines.length) {
    const { raw } = lines[i]!;
    const line = stripComment(raw).trim();
    const indent = raw.length - raw.trimStart().length;
    if (!line) {
      i++;
      continue;
    }
    if (indent === 0) break;
    i = parseReviewEntry(lines, i, section);
  }
  return { review: section as Section, next: i };
}

function quoteSingle(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}

export function reviewSectionLines(section: Section): string[] {
  const lines = ['review:', `  required: ${section.required}`];
  lines.push(`  blockOn: [${section.blockOn.map(quoteSingle).join(', ')}]`);
  if (section.scanners !== undefined) {
    lines.push(`  scanners: [${section.scanners.map(quoteSingle).join(', ')}]`);
  }
  return lines;
}
