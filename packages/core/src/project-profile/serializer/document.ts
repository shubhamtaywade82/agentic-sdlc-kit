// packages/core/src/project-profile/serializer/document.ts
//
// Document-level reader for project.yml. It splits the text into lines, dispatches
// top-level keys (indent 0) to their readers, and routes nested lines to the stack list
// or to the commands block. Parse errors carry the 1-based line number.

import type { ProjectProfile } from '@agentic-sdlc-kit/contracts';
import { parseCodeIntelligenceSection } from '../code-intelligence-section.js';
import { parseReviewSection } from '../review-section.js';
import { stripComment, unquote } from '../yaml-scalars.js';
import { readCommandsLine } from './commands.js';
import { parseFlowArray, ProfileParseError, type SectionLine } from './shared.js';
import {
  createParseState,
  toParsedDocument,
  type ParsedDocument,
  type ParseState,
} from './state.js';
import {
  parseBudgetsSection,
  parseReleaseSection,
  parseRequiredFlagSection,
  parseStopGateSection,
} from './sections/key-blocks.js';
import { parseApprovalsSection } from './sections/approvals.js';
import { parseRoutingSection } from './sections/routing.js';
import { parseVerificationSection } from './sections/verification.js';

const KNOWN_TOP_LEVEL_KEYS = new Set([
  'schemaVersion',
  'name',
  'kind',
  'strictness',
  'stack',
  'commands',
  'release',
  'verification',
  'constitution',
  'reuseDecisions',
  'codeIntelligence',
  'review',
  'stopGate',
  'budgets',
  'approvals',
  'routing',
]);
const TOP_LEVEL_KEY = /^([A-Za-z][\w-]*):(?:\s+(.*))?$/;

/** Accepted inline value for a block key is empty or `{}`; anything else is this error. */
const INLINE_EXPECTED: Readonly<Record<string, string>> = {
  commands: 'expected "commands:" or "commands: {}"',
  release: 'expected "release:" or "release: {}"',
  verification: 'expected "verification:" or "verification: {}"',
  codeIntelligence: 'expected "codeIntelligence:"',
  review: 'expected "review:"',
  constitution: 'expected "constitution:" or "constitution: {}"',
  reuseDecisions: 'expected "reuseDecisions:" or "reuseDecisions: {}"',
  stopGate: 'expected "stopGate:" or "stopGate: {}"',
  budgets: 'expected "budgets:" or "budgets: {}"',
  routing: 'expected "routing:" or "routing: {}"',
  approvals: 'expected "approvals:" or "approvals: {}"',
};

interface TopLevelEntry {
  readonly key: string;
  readonly rest: string;
  readonly lineNo: number;
}

interface Cursor {
  readonly lines: readonly SectionLine[];
  readonly index: number;
}

/** Reads a block section from the lines that follow its key; returns lines consumed. */
type SectionReader = (state: ParseState, following: readonly SectionLine[]) => number;

const SECTION_READERS = new Map<string, SectionReader>([
  ['release', readRelease],
  ['verification', readVerification],
  ['codeIntelligence', readCodeIntelligence],
  ['review', readReview],
  ['constitution', (state, following) => readRequiredFlag(state, 'constitution', following)],
  ['reuseDecisions', (state, following) => readRequiredFlag(state, 'reuseDecisions', following)],
  ['stopGate', readStopGate],
  ['budgets', readBudgets],
  ['approvals', readApprovals],
  ['routing', readRouting],
]);

export function parseYamlLines(yaml: string): ParsedDocument {
  const state = createParseState();
  const lines = splitSourceLines(yaml);
  for (let idx = 0; idx < lines.length; idx++) {
    const entry = lines[idx]!;
    const line = stripComment(entry.raw).trimEnd();
    if (!line.trim()) continue;
    const indent = line.length - line.trimStart().length;
    if (indent === 0) {
      idx += readTopLevelLine(state, line, entry.lineNo, { lines, index: idx });
    } else {
      readNestedLine(state, line.trim(), entry.lineNo, indent);
    }
  }
  return toParsedDocument(state);
}

function splitSourceLines(yaml: string): SectionLine[] {
  return yaml.split('\n').map((raw, idx) => ({
    raw,
    lineNo: idx + 1,
    indent: raw.length - raw.trimStart().length,
  }));
}

/** Returns the number of following lines consumed by a block section (0 for scalar keys). */
function readTopLevelLine(state: ParseState, line: string, lineNo: number, cursor: Cursor): number {
  const m = TOP_LEVEL_KEY.exec(line.trim());
  if (!m || !m[1]) {
    throw new ProfileParseError(`line ${lineNo}: cannot parse "${line.trim()}"`);
  }
  const key = m[1];
  if (!KNOWN_TOP_LEVEL_KEYS.has(key)) {
    throw new ProfileParseError(
      `line ${lineNo}: unsupported key "${key}" (expected one of: ${[...KNOWN_TOP_LEVEL_KEYS].join(', ')})`,
    );
  }
  return applyTopLevelKey(state, { key, rest: m[2]?.trim() ?? '', lineNo }, cursor);
}

function applyTopLevelKey(state: ParseState, entry: TopLevelEntry, cursor: Cursor): number {
  switch (entry.key) {
    case 'schemaVersion':
      state.schemaVersion = parseSchemaVersion(entry.rest, entry.lineNo);
      return 0;
    case 'name':
      // No silent default: an empty name fails schema validation with a clear error
      // (the profile is a placeholder until `kit init` runs).
      state.name = unquote(entry.rest);
      return 0;
    case 'kind':
      state.kind = unquote(entry.rest) as ProjectProfile['kind'];
      return 0;
    case 'strictness':
      // Validated by the schema after parsing, so a value outside the vocabulary fails closed.
      state.strictness = unquote(entry.rest) as ProjectProfile['strictness'];
      return 0;
    case 'stack':
      readStackValue(state, entry);
      return 0;
    case 'commands':
      state.inCommands = true;
      state.currentCategory = null;
      assertInlineEmpty(entry);
      return 0;
    default:
      return readSectionBlock(state, entry, cursor);
  }
}

function parseSchemaVersion(rest: string, lineNo: number): number {
  const n = Number.parseInt(rest, 10);
  if (Number.isNaN(n)) {
    throw new ProfileParseError(`line ${lineNo}: schemaVersion must be an integer`);
  }
  return n;
}

/** Inline `stack: ['a', 'b']` form; the block form is read by readNestedLine. */
function readStackValue(state: ParseState, entry: TopLevelEntry): void {
  if (!entry.rest) return;
  const flow = parseFlowArray(entry.rest);
  if (!flow) {
    throw new ProfileParseError(`line ${entry.lineNo}: cannot parse stack value "${entry.rest}"`);
  }
  state.stack.push(...flow.map(unquote));
}

function assertInlineEmpty(entry: TopLevelEntry): void {
  if (!entry.rest || entry.rest === '{}') return;
  throw new ProfileParseError(
    `line ${entry.lineNo}: ${INLINE_EXPECTED[entry.key]} but got "${entry.rest}"`,
  );
}

function readSectionBlock(state: ParseState, entry: TopLevelEntry, cursor: Cursor): number {
  const reader = SECTION_READERS.get(entry.key);
  if (!reader) return 0;
  assertInlineEmpty(entry);
  return reader(state, cursor.lines.slice(cursor.index + 1));
}

function readRelease(state: ParseState, following: readonly SectionLine[]): number {
  const parsed = parseReleaseSection(following);
  state.release = parsed.release;
  return parsed.next;
}

function readVerification(state: ParseState, following: readonly SectionLine[]): number {
  const parsed = parseVerificationSection(following);
  state.verification = parsed.verification;
  return parsed.next;
}

function readCodeIntelligence(state: ParseState, following: readonly SectionLine[]): number {
  const parsed = parseCodeIntelligenceSection(following);
  state.codeIntelligence = parsed.codeIntelligence;
  return parsed.next;
}

function readReview(state: ParseState, following: readonly SectionLine[]): number {
  const parsed = parseReviewSection(following);
  state.review = parsed.review;
  return parsed.next;
}

function readRequiredFlag(
  state: ParseState,
  key: 'constitution' | 'reuseDecisions',
  following: readonly SectionLine[],
): number {
  const parsed = parseRequiredFlagSection(following, key);
  if (key === 'constitution') state.constitution = parsed.flag;
  else state.reuseDecisions = parsed.flag;
  return parsed.next;
}

function readStopGate(state: ParseState, following: readonly SectionLine[]): number {
  const parsed = parseStopGateSection(following);
  state.stopGate = parsed.stopGate;
  return parsed.next;
}

function readBudgets(state: ParseState, following: readonly SectionLine[]): number {
  const parsed = parseBudgetsSection(following);
  state.budgets = parsed.budgets;
  return parsed.next;
}

function readApprovals(state: ParseState, following: readonly SectionLine[]): number {
  const parsed = parseApprovalsSection(following);
  state.approvals = parsed.approvals;
  return parsed.next;
}

function readRouting(state: ParseState, following: readonly SectionLine[]): number {
  const parsed = parseRoutingSection(following);
  state.routing = parsed.routing;
  return parsed.next;
}

/** A line indented under a top-level key: a stack item, or a line of the commands block. */
function readNestedLine(state: ParseState, trimmed: string, lineNo: number, indent: number): void {
  if (trimmed === 'commands: {}') return;
  if (state.inCommands) {
    readCommandsLine(state, trimmed, lineNo, indent);
    return;
  }
  // Still in the stack section (or unknown nesting before commands).
  if (!trimmed.startsWith('- ')) {
    throw new ProfileParseError(
      `line ${lineNo}: unexpected content before "commands:" — "${trimmed}"`,
    );
  }
  state.stack.push(unquote(trimmed.slice(2)));
}
