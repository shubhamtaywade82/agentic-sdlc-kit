// packages/core/src/project-profile/serializer/sections/verification.ts
//
// `verification:` block (ADR-0022, PORT-3). Strict: every key must be known and every value
// must be a valid scalar. A typo'd key is a HARD ERROR so a misconfigured strength gate is
// visible immediately, never silently ignored (fail closed — the same rule as commands).
//   verification:
//     strength:
//       enabled: true | false
//       threshold: <int>
//       budgetMs: <int>
//       scope: diff | suite
//       gateMode: warn | enforce
//     quickChecks:
//       - pattern: '<regex>'
//         command: ['<argv0>', '<argv1>']

import type {
  ProjectProfile,
  StrengthGateMode,
  StrengthScope,
  StrengthSettings,
} from '@agentic-sdlc-kit/contracts';
import {
  type BlockLine,
  parseFlowArray,
  parseStrictBoolean,
  ProfileParseError,
  scanBlock,
  type SectionLine,
} from '../shared.js';

type Verification = NonNullable<ProjectProfile['verification']>;
type RuleDraft = { pattern?: string; command?: string[] };
type StrengthDraft = Partial<Record<keyof StrengthSettings, unknown>>;

interface VerificationDraft {
  readonly strength: StrengthDraft;
  inStrength: boolean;
  readonly quickChecks: RuleDraft[];
  current: RuleDraft | null;
  inQuickChecks: boolean;
}

interface KeyLine {
  readonly key: string;
  readonly rest: string;
  readonly lineNo: number;
  readonly indent: number;
}

const STRENGTH_SETTINGS_KEYS = new Set(['enabled', 'threshold', 'budgetMs', 'scope', 'gateMode']);
const STRENGTH_SCOPES = new Set<StrengthScope>(['diff', 'suite']);
const STRENGTH_GATE_MODES = new Set<StrengthGateMode>(['warn', 'enforce']);
const KEY_LINE = /^([A-Za-z][\w-]*):(?:\s+(.*))?$/;
const QUICK_CHECK_ITEM = /^-\s+(.*)$/;

/**
 * Parse the `verification:` block body. A rule with a pattern but no command (or the reverse)
 * is left to the Zod schema, which rejects it, so a half-written rule is never silently dropped.
 */
export function parseVerificationSection(lines: readonly SectionLine[]): {
  verification: Verification;
  next: number;
} {
  const { items, next } = scanBlock(lines);
  const draft = createDraft();
  for (const item of items) readVerificationLine(draft, item);
  return { verification: assembleVerification(draft), next };
}

function createDraft(): VerificationDraft {
  return { strength: {}, inStrength: false, quickChecks: [], current: null, inQuickChecks: false };
}

function readVerificationLine(draft: VerificationDraft, item: BlockLine): void {
  const { line, lineNo, indent } = item;
  // A `- ...` item line inside quickChecks starts a new rule.
  const itemMatch = draft.inQuickChecks && indent >= 2 ? QUICK_CHECK_ITEM.exec(line) : null;
  const itemText = itemMatch?.[1];
  if (itemText) {
    readQuickCheckItem(draft, itemText, lineNo);
    return;
  }
  const kv = KEY_LINE.exec(line);
  if (!kv || !kv[1]) {
    throw new ProfileParseError(`line ${lineNo}: cannot parse "${line}" under verification:`);
  }
  readKeyLine(draft, { key: kv[1], rest: kv[2]?.trim() ?? '', lineNo, indent });
}

function readKeyLine(draft: VerificationDraft, entry: KeyLine): void {
  if (entry.key === 'quickChecks') {
    readQuickChecksHeader(draft, entry.rest, entry.lineNo);
    return;
  }
  if (draft.inQuickChecks && (entry.key === 'pattern' || entry.key === 'command')) {
    readQuickCheckField(draft, entry);
    return;
  }
  if (!draft.inStrength) {
    readStrengthHeader(draft, entry);
    return;
  }
  readStrengthSetting(draft, entry);
}

function flushCurrent(draft: VerificationDraft): void {
  if (!draft.current) return;
  draft.quickChecks.push(draft.current);
  draft.current = null;
}

function readQuickChecksHeader(draft: VerificationDraft, rest: string, lineNo: number): void {
  if (draft.inQuickChecks) {
    throw new ProfileParseError(`line ${lineNo}: duplicate quickChecks key under verification:`);
  }
  flushCurrent(draft);
  if (rest) {
    throw new ProfileParseError(`line ${lineNo}: quickChecks must be a list, got "${rest}"`);
  }
  draft.inQuickChecks = true;
}

function readQuickCheckItem(draft: VerificationDraft, text: string, lineNo: number): void {
  flushCurrent(draft);
  const rule: RuleDraft = {};
  draft.current = rule;
  const itemKv = KEY_LINE.exec(text);
  if (!itemKv || itemKv[1] !== 'pattern') {
    throw new ProfileParseError(
      `line ${lineNo}: quickChecks rules must start with "- pattern:", got "- ${text}"`,
    );
  }
  rule.pattern = unquoteYamlScalar(itemKv[2]?.trim() ?? '', lineNo, 'quickChecks.pattern');
}

function readQuickCheckField(draft: VerificationDraft, entry: KeyLine): void {
  const rule = draft.current;
  if (!rule) {
    throw new ProfileParseError(
      `line ${entry.lineNo}: "${entry.key}" under quickChecks must follow a "- pattern:" item`,
    );
  }
  if (entry.key === 'pattern') {
    rule.pattern = unquoteYamlScalar(entry.rest, entry.lineNo, 'quickChecks.pattern');
    return;
  }
  const argv = parseFlowArray(entry.rest);
  if (!argv || argv.length === 0) {
    throw new ProfileParseError(
      `line ${entry.lineNo}: quickChecks.command must be a non-empty flow array, got "${entry.rest}"`,
    );
  }
  rule.command = argv;
}

function readStrengthHeader(draft: VerificationDraft, entry: KeyLine): void {
  if (entry.key !== 'strength' || (entry.indent !== 2 && entry.indent !== 4)) {
    throw new ProfileParseError(
      `line ${entry.lineNo}: unsupported key "${entry.key}" under verification: (expected strength or quickChecks)`,
    );
  }
  if (entry.rest) {
    throw new ProfileParseError(
      `line ${entry.lineNo}: strength must be a mapping, got "${entry.rest}"`,
    );
  }
  draft.inStrength = true;
}

function readStrengthSetting(draft: VerificationDraft, entry: KeyLine): void {
  const { key, rest, lineNo } = entry;
  if (!STRENGTH_SETTINGS_KEYS.has(key)) {
    throw new ProfileParseError(
      `line ${lineNo}: unknown strength setting "${key}" (expected one of: ${[...STRENGTH_SETTINGS_KEYS].join(', ')})`,
    );
  }
  if (!rest) {
    throw new ProfileParseError(`line ${lineNo}: strength setting "${key}" requires a value`);
  }
  applyStrengthSetting(draft.strength, key, rest, lineNo);
}

function applyStrengthSetting(target: StrengthDraft, key: string, rest: string, lineNo: number): void {
  switch (key) {
    case 'enabled':
      target.enabled = parseStrictBoolean(rest, lineNo, 'strength.enabled');
      return;
    case 'threshold':
      target.threshold = parseIntegerSetting(rest, lineNo, 'threshold');
      return;
    case 'budgetMs':
      target.budgetMs = parseIntegerSetting(rest, lineNo, 'budgetMs');
      return;
    case 'scope':
      target.scope = parseScope(rest, lineNo);
      return;
    case 'gateMode':
      target.gateMode = parseGateMode(rest, lineNo);
      return;
  }
}

function parseIntegerSetting(rest: string, lineNo: number, name: string): number {
  const n = Number.parseInt(rest, 10);
  if (Number.isNaN(n)) {
    throw new ProfileParseError(`line ${lineNo}: ${name} must be an integer, got "${rest}"`);
  }
  return n;
}

function parseScope(rest: string, lineNo: number): StrengthScope {
  if (!STRENGTH_SCOPES.has(rest as StrengthScope)) {
    throw new ProfileParseError(`line ${lineNo}: scope must be diff or suite, got "${rest}"`);
  }
  return rest as StrengthScope;
}

function parseGateMode(rest: string, lineNo: number): StrengthGateMode {
  if (!STRENGTH_GATE_MODES.has(rest as StrengthGateMode)) {
    throw new ProfileParseError(`line ${lineNo}: gateMode must be warn or enforce, got "${rest}"`);
  }
  return rest as StrengthGateMode;
}

/** Schema validation catches partial strength blocks; assembling here keeps the parse layer dumb. */
function assembleVerification(draft: VerificationDraft): Verification {
  flushCurrent(draft);
  const verification: Verification = {};
  if (draft.inStrength) {
    verification.strength = {
      enabled: draft.strength.enabled as boolean,
      threshold: draft.strength.threshold as number,
      budgetMs: draft.strength.budgetMs as number,
      scope: draft.strength.scope as StrengthScope,
      gateMode: draft.strength.gateMode as StrengthGateMode,
    };
  }
  const rules = draft.quickChecks
    .filter((r) => r.pattern !== undefined || r.command !== undefined)
    .map((r) => ({ pattern: r.pattern ?? '', command: r.command ?? [] }));
  if (rules.length > 0) {
    verification.quickChecks = rules;
  }
  return verification;
}

/** Strip matching outer quotes from a YAML scalar (single or double). */
function unquoteYamlScalar(value: string, lineNo: number, key: string): string {
  const t = value.trim();
  if (!t) {
    throw new ProfileParseError(`line ${lineNo}: ${key} requires a value`);
  }
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    const inner = t.slice(1, -1);
    // '' inside a single-quoted YAML scalar is an escaped quote.
    return t.startsWith("'") ? inner.replaceAll("''", "'") : inner;
  }
  return t;
}
