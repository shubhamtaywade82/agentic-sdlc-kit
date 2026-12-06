// packages/core/src/project-profile/code-intelligence-section.ts
//
// The `codeIntelligence:` section of .ai-kit/project.yml. Strict like the other sections: every
// key must be known and every boolean must be written as true or false, so a typo cannot silently
// drop the provider selection. Defaults are applied by the profile schema, not here.

import type { ProjectProfile } from '@agentic-sdlc-kit/contracts';
import { stripComment, unquote } from './yaml-scalars.js';

type Section = NonNullable<ProjectProfile['codeIntelligence']>;
type Line = { readonly raw: string; readonly lineNo: number; readonly indent: number };

const KEYS = new Set(['provider', 'serverId', 'failOpen', 'requireFreshRevision']);
const BOOLEAN_KEYS = new Set(['failOpen', 'requireFreshRevision']);

function booleanValue(key: string, value: string, lineNo: number): boolean {
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new Error(`line ${lineNo}: ${key} must be true or false, got "${value}"`);
}

/** Reads the indented block under `codeIntelligence:`. Returns the keys it set and the lines it used. */
export function parseCodeIntelligenceSection(lines: readonly Line[]): {
  codeIntelligence: Section;
  next: number;
} {
  const section: Record<string, unknown> = {};
  let i = 0;
  while (i < lines.length) {
    const { raw, lineNo } = lines[i]!;
    const line = stripComment(raw).trim();
    const indent = raw.length - raw.trimStart().length;
    if (!line) {
      i++;
      continue;
    }
    if (indent === 0) break;
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (!kv || indent !== 2 || !KEYS.has(kv[1] ?? '')) {
      throw new Error(
        `line ${lineNo}: unsupported key under codeIntelligence: (expected one of: ${[...KEYS].join(', ')})`,
      );
    }
    const key = kv[1]!;
    const value = unquote(kv[2] ?? '');
    section[key] = BOOLEAN_KEYS.has(key) ? booleanValue(key, value, lineNo) : value;
    i++;
  }
  return { codeIntelligence: section as Section, next: i };
}

/** The section as YAML lines, in the order the parser reads them. */
export function codeIntelligenceLines(section: Section): string[] {
  return [
    'codeIntelligence:',
    `  provider: ${section.provider}`,
    `  serverId: ${section.serverId}`,
    `  failOpen: ${section.failOpen}`,
    `  requireFreshRevision: ${section.requireFreshRevision}`,
  ];
}
