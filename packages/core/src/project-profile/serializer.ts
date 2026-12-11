// packages/core/src/project-profile/serializer.ts
//
// Deterministic YAML serializer and parser for ProjectProfile (.ai-kit/project.yml).
// Generates and parses clean YAML without external dependencies.
//
// Parser contract (strict, no silent drops):
//   - Accepts the serializer's own output (block style, single-quoted flow
//     arrays) AND the common hand-written variants: double-quoted JSON
//     arrays, unquoted plain scalars, and flow-style category values
//     (`test: ['node', '--test']`).
//   - Anything that looks like a command entry but cannot be parsed is a
//     HARD ERROR with the line number — never silently dropped. (A dropped
//     command silently turns `kit verify` into BLOCKED with zero checks.)

import {
  Errors,
  type ProjectProfile,
  type Result,
  type StrengthGateMode,
  type StrengthScope,
  type StrengthSettings,
} from '@agentic-sdlc-kit/contracts';
import { validateProfile } from './validator.js';
import { stripComment, unquote } from './yaml-scalars.js';
import {
  codeIntelligenceLines,
  parseCodeIntelligenceSection,
} from './code-intelligence-section.js';
import { parseReviewSection, reviewSectionLines } from './review-section.js';

const KNOWN_TOP_LEVEL_KEYS = new Set([
  'schemaVersion',
  'name',
  'kind',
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
]);
const COMMAND_CATEGORIES = new Set(['test', 'lint', 'typecheck', 'build']);
const STRENGTH_SETTINGS_KEYS = new Set(['enabled', 'threshold', 'budgetMs', 'scope', 'gateMode']);
const STRENGTH_SCOPES = new Set<StrengthScope>(['diff', 'suite']);
const STRENGTH_GATE_MODES = new Set<StrengthGateMode>(['warn', 'enforce']);

/** Strict boolean scalar: only true/false, never a truthy string. */
function parseStrictBoolean(value: string, lineNo: number, key: string): boolean {
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new ProfileParseError(`line ${lineNo}: ${key} must be true or false, got "${value}"`);
}

function quoteYamlSingle(s: string): string {
  // YAML single-quoted scalar: escape ' by doubling.
  return `'${s.replace(/'/g, "''")}'`;
}

/**
 * Optional top-level sections. Emitted on every path: an earlier version
 * returned before these when `commands` was empty and silently dropped them.
 */
function appendOptionalSections(lines: string[], profile: ProjectProfile): void {
  if (profile.release) {
    lines.push('release:');
    lines.push(`  channel: ${profile.release.channel}`);
  }

  if (profile.codeIntelligence) lines.push(...codeIntelligenceLines(profile.codeIntelligence));

  if (profile.review) lines.push(...reviewSectionLines(profile.review));

  if (profile.stopGate) {
    lines.push('stopGate:');
    if (profile.stopGate.build !== undefined) {
      lines.push(`  build: ${profile.stopGate.build}`);
    } else {
      // Empty overlay: emit the empty mapping explicitly so the
      // round-trip preserves it (parse accepts `stopGate: {}`).
      lines[lines.length - 1] = 'stopGate: {}';
    }
  }

  if (profile.budgets) {
    lines.push('budgets:');
    if (profile.budgets.runMinutes !== undefined) {
      lines.push(`  runMinutes: ${profile.budgets.runMinutes}`);
    } else {
      // Empty overlay: emit the empty mapping explicitly so the
      // round-trip preserves it (parse accepts `budgets: {}`).
      lines[lines.length - 1] = 'budgets: {}';
    }
  }

  if (profile.constitution) {
    lines.push('constitution:');
    lines.push(`  required: ${profile.constitution.required}`);
  }

  if (profile.reuseDecisions) {
    lines.push('reuseDecisions:');
    lines.push(`  required: ${profile.reuseDecisions.required}`);
  }

  if (profile.verification?.strength || profile.verification?.quickChecks) {
    lines.push('verification:');
    if (profile.verification?.strength) {
      const s = profile.verification.strength;
      lines.push('  strength:');
      lines.push(`    enabled: ${s.enabled}`);
      lines.push(`    threshold: ${s.threshold}`);
      lines.push(`    budgetMs: ${s.budgetMs}`);
      lines.push(`    scope: ${s.scope}`);
      lines.push(`    gateMode: ${s.gateMode}`);
    }
    if (profile.verification?.quickChecks?.length) {
      lines.push('  quickChecks:');
      for (const r of profile.verification.quickChecks) {
        lines.push(`    - pattern: ${quoteYamlSingle(r.pattern)}`);
        lines.push(`      command: [${r.command.map(quoteYamlSingle).join(', ')}]`);
      }
    }
  }
}

export function serializeProfileToYaml(profile: ProjectProfile): string {
  const lines: string[] = [];
  lines.push(`schemaVersion: ${profile.schemaVersion}`);
  lines.push(`name: ${profile.name}`);
  if (profile.kind !== undefined) {
    lines.push(`kind: ${profile.kind}`);
  }
  lines.push('stack:');
  for (const s of profile.stack) {
    lines.push(`  - ${s}`);
  }

  const entries = Object.entries(profile.commands).filter(([, cmds]) => cmds && cmds.length > 0);
  if (entries.length === 0) {
    lines.push('commands: {}');
    appendOptionalSections(lines, profile);
    return lines.join('\n') + '\n';
  }

  lines.push('commands:');
  for (const [category, cmds] of entries) {
    lines.push(`  ${category}:`);
    for (const cmd of cmds!) {
      lines.push(`    - [${cmd.map(quoteYamlSingle).join(', ')}]`);
    }
  }

  appendOptionalSections(lines, profile);

  return lines.join('\n') + '\n';
}

export const serializeProfileYaml = serializeProfileToYaml;

/** Strip a trailing YAML comment, respecting single/double quoted strings. */

/**
 * Parse a YAML flow-style array: `['a', 'b']`, `["a", "b"]`, `[a, b]`, `[]`.
 * Returns null when the input is not a bracketed flow sequence.
 */
function parseFlowArray(s: string): string[] | null {
  const t = s.trim();
  if (!t.startsWith('[') || !t.endsWith(']')) return null;
  const inner = t.slice(1, -1).trim();
  if (inner === '') return [];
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
  if (cur.trim() !== '' || items.length > 0) {
    if (cur.trim() !== '') items.push(cur.trim());
  }
  return items;
}

class ProfileParseError extends Error {}

/**
 * Parse a section whose only key is `required` (constitution, ADR-0023; reuseDecisions).
 * It is a strict boolean, and an unknown key is an error, so a typo cannot silently
 * weaken the policy.
 */
function parseRequiredFlagSection(
  lines: readonly { readonly raw: string; readonly lineNo: number; readonly indent: number }[],
  section: string,
): { flag: { required: boolean }; next: number } {
  let required: boolean | undefined;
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
    if (!kv || kv[1] !== 'required' || indent !== 2) {
      throw new ProfileParseError(
        `line ${lineNo}: unsupported key under ${section}: (expected required)`,
      );
    }
    required = parseStrictBoolean(kv[2] ?? '', lineNo, 'required');
    i++;
  }
  if (required === undefined) {
    throw new ProfileParseError(`${section}: must set required: true or required: false`);
  }
  return { flag: { required }, next: i };
}

/**
 * stopGate: (PORT-2, ADR-0034) — an optional overlay whose only key is
 * `build: true|false`. An empty section ({}) is valid and keeps the
 * default check set (test/lint/typecheck, no build).
 */
function parseStopGateSection(
  lines: readonly { readonly raw: string; readonly lineNo: number; readonly indent: number }[],
): { stopGate: { build?: boolean }; next: number } {
  let build: boolean | undefined;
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
    if (!kv || kv[1] !== 'build' || indent !== 2) {
      throw new ProfileParseError(
        `line ${lineNo}: unsupported key under stopGate: (expected build, got "${kv?.[1] ?? line}")`,
      );
    }
    build = parseStrictBoolean(kv[2] ?? '', lineNo, 'build');
    i++;
  }
  return { stopGate: { ...(build !== undefined ? { build } : {}) }, next: i };
}

/**
 * budgets: (PORT-4, ADR-0036) — an optional overlay whose only key is
 * `runMinutes: <int 5..2880>`. An empty section ({}) is valid and keeps
 * the default 120-minute run budget. The economy thresholds (70%/90%)
 * are fixed policy and deliberately not configurable here.
 */
function parseBudgetsSection(
  lines: readonly { readonly raw: string; readonly lineNo: number; readonly indent: number }[],
): { budgets: { runMinutes?: number }; next: number } {
  let runMinutes: number | undefined;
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
    if (!kv || kv[1] !== 'runMinutes' || indent !== 2) {
      throw new ProfileParseError(
        `line ${lineNo}: unsupported key under budgets: (expected runMinutes, got "${kv?.[1] ?? line}")`,
      );
    }
    const rawValue = (kv[2] ?? '').trim();
    const parsed = Number(rawValue);
    if (!/^-?\d+$/.test(rawValue) || !Number.isInteger(parsed)) {
      throw new ProfileParseError(
        `line ${lineNo}: runMinutes must be a whole number of minutes, got "${rawValue}"`,
      );
    }
    if (parsed < 5 || parsed > 2880) {
      throw new ProfileParseError(
        `line ${lineNo}: runMinutes must be between 5 and 2880 minutes, got ${parsed}`,
      );
    }
    runMinutes = parsed;
    i++;
  }
  return { budgets: { ...(runMinutes !== undefined ? { runMinutes } : {}) }, next: i };
}


/**
 * Parse the `verification:` section (ADR-0022). Strict: every key must be
 * known, every value must be a valid scalar. A typo'd key is a HARD ERROR
 * so a misconfigured strength gate is visible immediately, never silently
 * ignored (fail closed — the same rule as commands).
 */
function parseVerificationSection(
  lines: readonly { readonly raw: string; readonly lineNo: number; readonly indent: number }[],
  index: number,
): { verification: NonNullable<ProjectProfile['verification']>; next: number } {
  const strength: Partial<Record<keyof StrengthSettings, unknown>> = {};
  let inStrength = false;
  // PORT-3: quickChecks list state. Each rule is a mapping started by a
  // `- pattern: ...` item line; `command` may follow on the next line.
  const quickChecks: Array<{ pattern?: string; command?: string[] }> = [];
  let current: { pattern?: string; command?: string[] } | null = null;
  let inQuickChecks = false;
  let i = index;
  while (i < lines.length) {
    const { raw, lineNo } = lines[i]!;
    const line = stripComment(raw).trim();
    const indent = raw.length - raw.trimStart().length;
    if (!line) {
      i++;
      continue;
    }
    // Indent 0: a new top-level key ends the verification section.
    if (indent === 0) break;

    // A `- ...` item line inside quickChecks starts a new rule.
    const item = inQuickChecks && indent >= 2 ? /^-\s+(.*)$/.exec(line) : null;
    if (item?.[1]) {
      if (current) quickChecks.push(current);
      current = {};
      const itemKv = /^([A-Za-z][\w-]*):(?:\s+(.*))?$/.exec(item[1]);
      if (itemKv?.[1] === 'pattern') {
        current.pattern = unquoteYamlScalar(itemKv[2]?.trim() ?? '', lineNo, 'quickChecks.pattern');
      } else {
        throw new ProfileParseError(
          `line ${lineNo}: quickChecks rules must start with "- pattern:", got "- ${item[1]}"`,
        );
      }
      i++;
      continue;
    }

    const kv = /^([A-Za-z][\w-]*):(?:\s+(.*))?$/.exec(line);
    if (!kv || !kv[1]) {
      throw new ProfileParseError(`line ${lineNo}: cannot parse "${line}" under verification:`);
    }
    const key = kv[1];
    const rest = kv[2]?.trim() ?? '';

    if (key === 'quickChecks') {
      if (inQuickChecks) {
        throw new ProfileParseError(`line ${lineNo}: duplicate quickChecks key under verification:`);
      }
      if (current) {
        quickChecks.push(current);
        current = null;
      }
      if (rest) {
        throw new ProfileParseError(`line ${lineNo}: quickChecks must be a list, got "${rest}"`);
      }
      inQuickChecks = true;
      i++;
      continue;
    }

    if (inQuickChecks && (key === 'pattern' || key === 'command')) {
      if (!current) {
        throw new ProfileParseError(
          `line ${lineNo}: "${key}" under quickChecks must follow a "- pattern:" item`,
        );
      }
      if (key === 'pattern') {
        current.pattern = unquoteYamlScalar(rest, lineNo, 'quickChecks.pattern');
      } else {
        const argv = parseFlowArray(rest);
        if (!argv || argv.length === 0) {
          throw new ProfileParseError(
            `line ${lineNo}: quickChecks.command must be a non-empty flow array, got "${rest}"`,
          );
        }
        current.command = argv;
      }
      i++;
      continue;
    }

    if (!inStrength) {
      if (key !== 'strength' || (indent !== 2 && indent !== 4)) {
        throw new ProfileParseError(
          `line ${lineNo}: unsupported key "${key}" under verification: (expected strength or quickChecks)`,
        );
      }
      if (rest) {
        throw new ProfileParseError(`line ${lineNo}: strength must be a mapping, got "${rest}"`);
      }
      inStrength = true;
      i++;
      continue;
    }

    if (!STRENGTH_SETTINGS_KEYS.has(key)) {
      throw new ProfileParseError(
        `line ${lineNo}: unknown strength setting "${key}" (expected one of: ${[...STRENGTH_SETTINGS_KEYS].join(', ')})`,
      );
    }
    if (!rest) {
      throw new ProfileParseError(`line ${lineNo}: strength setting "${key}" requires a value`);
    }
    switch (key) {
      case 'enabled':
        strength.enabled = parseStrictBoolean(rest, lineNo, 'strength.enabled');
        break;
      case 'threshold': {
        const n = Number.parseInt(rest, 10);
        if (Number.isNaN(n)) {
          throw new ProfileParseError(
            `line ${lineNo}: threshold must be an integer, got "${rest}"`,
          );
        }
        strength.threshold = n;
        break;
      }
      case 'budgetMs': {
        const n = Number.parseInt(rest, 10);
        if (Number.isNaN(n)) {
          throw new ProfileParseError(`line ${lineNo}: budgetMs must be an integer, got "${rest}"`);
        }
        strength.budgetMs = n;
        break;
      }
      case 'scope': {
        if (!STRENGTH_SCOPES.has(rest as StrengthScope)) {
          throw new ProfileParseError(`line ${lineNo}: scope must be diff or suite, got "${rest}"`);
        }
        strength.scope = rest as StrengthScope;
        break;
      }
      case 'gateMode': {
        if (!STRENGTH_GATE_MODES.has(rest as StrengthGateMode)) {
          throw new ProfileParseError(
            `line ${lineNo}: gateMode must be warn or enforce, got "${rest}"`,
          );
        }
        strength.gateMode = rest as StrengthGateMode;
        break;
      }
    }
    i++;
  }
  if (current) quickChecks.push(current);

  // Schema validation catches partial strength blocks (missing keys);
  // assembling here keeps the parse layer dumb and the schema authoritative.
  const verification: NonNullable<ProjectProfile['verification']> = {};
  if (inStrength) {
    verification.strength = {
      enabled: strength.enabled as boolean,
      threshold: strength.threshold as number,
      budgetMs: strength.budgetMs as number,
      scope: strength.scope as StrengthScope,
      gateMode: strength.gateMode as StrengthGateMode,
    };
  }
  // A rule with a pattern but no command (or vice versa) is left to the
  // Zod schema, which rejects it — a half-written rule must be visible,
  // never silently ignored.
  const rules = quickChecks
    .filter((r) => r.pattern !== undefined || r.command !== undefined)
    .map((r) => ({ pattern: r.pattern ?? '', command: r.command ?? [] }));
  if (rules.length > 0) {
    verification.quickChecks = rules;
  }
  return { verification, next: i };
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

function parseReleaseSection(
  lines: readonly { readonly raw: string; readonly lineNo: number; readonly indent: number }[],
): { release: NonNullable<ProjectProfile['release']>; next: number } {
  let channel: string | undefined;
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
    if (!kv || kv[1] !== 'channel' || indent !== 2) {
      throw new ProfileParseError(
        `line ${lineNo}: unsupported key under release: (expected channel)`,
      );
    }
    channel = unquote(kv[2] ?? '');
    i++;
  }
  if (!channel) {
    throw new ProfileParseError('release: must set channel');
  }
  return {
    release: { channel: channel as NonNullable<ProjectProfile['release']>['channel'] },
    next: i,
  };
}

function parseYamlLines(yaml: string): {
  schemaVersion: number;
  name: string;
  kind?: ProjectProfile['kind'];
  stack: string[];
  commands: ProjectProfile['commands'];
  release?: NonNullable<ProjectProfile['release']>;
  verification?: NonNullable<ProjectProfile['verification']>;
  codeIntelligence?: NonNullable<ProjectProfile['codeIntelligence']>;
  review?: NonNullable<ProjectProfile['review']>;
  stopGate?: NonNullable<ProjectProfile['stopGate']>;
  budgets?: NonNullable<ProjectProfile['budgets']>;
} {
  let schemaVersion = 1;
  let name = 'unnamed';
  let kind: ProjectProfile['kind'] | undefined;
  const stack: string[] = [];
  const commands: ProjectProfile['commands'] = {};
  let release: NonNullable<ProjectProfile['release']> | undefined;
  let verification: NonNullable<ProjectProfile['verification']> | undefined;
  let constitution: NonNullable<ProjectProfile['constitution']> | undefined;
  let reuseDecisions: NonNullable<ProjectProfile['reuseDecisions']> | undefined;
  let codeIntelligence: NonNullable<ProjectProfile['codeIntelligence']> | undefined;
  let review: NonNullable<ProjectProfile['review']> | undefined;
  let stopGate: NonNullable<ProjectProfile['stopGate']> | undefined;
  let budgets: NonNullable<ProjectProfile['budgets']> | undefined;

  let inCommands = false;
  let currentCategory: keyof ProjectProfile['commands'] | null = null;
  const rawLines = yaml.split('\n');
  const lines = rawLines.map((raw, idx) => ({
    raw,
    lineNo: idx + 1,
    indent: raw.length - raw.trimStart().length,
  }));

  for (let idx = 0; idx < lines.length; idx++) {
    const entry = lines[idx]!;
    const rawLine = stripComment(entry.raw);
    const line = rawLine.trimEnd();
    if (!line.trim()) continue;
    const lineNo = entry.lineNo;
    const indent = line.length - line.trimStart().length;

    // Top-level keys (indent 0).
    if (indent === 0) {
      const m = /^([A-Za-z][\w-]*):(?:\s+(.*))?$/.exec(line.trim());
      if (!m || !m[1]) {
        throw new ProfileParseError(`line ${lineNo}: cannot parse "${line.trim()}"`);
      }
      const key = m[1];
      const rest = m[2]?.trim() ?? '';
      if (!KNOWN_TOP_LEVEL_KEYS.has(key)) {
        throw new ProfileParseError(
          `line ${lineNo}: unsupported key "${key}" (expected one of: ${[...KNOWN_TOP_LEVEL_KEYS].join(', ')})`,
        );
      }
      if (key === 'schemaVersion') {
        const n = Number.parseInt(rest, 10);
        if (Number.isNaN(n)) {
          throw new ProfileParseError(`line ${lineNo}: schemaVersion must be an integer`);
        }
        schemaVersion = n;
      } else if (key === 'name') {
        // No silent default: an empty name fails schema validation with a
        // clear error (the profile is a placeholder until `kit init` runs).
        name = unquote(rest);
      } else if (key === 'kind') {
        kind = unquote(rest) as ProjectProfile['kind'];
      } else if (key === 'stack') {
        if (rest) {
          const flow = parseFlowArray(rest);
          if (flow) {
            stack.push(...flow.map(unquote));
          } else {
            throw new ProfileParseError(`line ${lineNo}: cannot parse stack value "${rest}"`);
          }
        }
      } else if (key === 'commands') {
        inCommands = true;
        currentCategory = null;
        if (rest && rest !== '{}') {
          throw new ProfileParseError(
            `line ${lineNo}: expected "commands:" or "commands: {}" but got "${rest}"`,
          );
        }
      } else if (key === 'release') {
        if (rest && rest !== '{}') {
          throw new ProfileParseError(
            `line ${lineNo}: expected "release:" or "release: {}" but got "${rest}"`,
          );
        }
        const parsed = parseReleaseSection(
          lines.slice(idx + 1).map((e) => ({ raw: e.raw, lineNo: e.lineNo, indent: e.indent })),
        );
        release = parsed.release;
        idx += parsed.next;
      } else if (key === 'verification') {
        if (rest && rest !== '{}') {
          throw new ProfileParseError(
            `line ${lineNo}: expected "verification:" or "verification: {}" but got "${rest}"`,
          );
        }
        const parsed = parseVerificationSection(
          lines.slice(idx + 1).map((e) => ({
            raw: e.raw,
            lineNo: e.lineNo,
            indent: e.indent,
          })),
          0,
        );
        verification = parsed.verification;
        idx += parsed.next;
      } else if (key === 'codeIntelligence') {
        if (rest && rest !== '{}') {
          throw new ProfileParseError(
            `line ${lineNo}: expected "codeIntelligence:" but got "${rest}"`,
          );
        }
        const parsed = parseCodeIntelligenceSection(
          lines.slice(idx + 1).map((e) => ({ raw: e.raw, lineNo: e.lineNo, indent: e.indent })),
        );
        codeIntelligence = parsed.codeIntelligence;
        idx += parsed.next;
      } else if (key === 'review') {
        if (rest && rest !== '{}') {
          throw new ProfileParseError(`line ${lineNo}: expected "review:" but got "${rest}"`);
        }
        const parsed = parseReviewSection(
          lines.slice(idx + 1).map((e) => ({ raw: e.raw, lineNo: e.lineNo, indent: e.indent })),
        );
        review = parsed.review;
        idx += parsed.next;
      } else if (key === 'constitution' || key === 'reuseDecisions') {
        if (rest && rest !== '{}') {
          throw new ProfileParseError(
            `line ${lineNo}: expected "${key}:" or "${key}: {}" but got "${rest}"`,
          );
        }
        const parsed = parseRequiredFlagSection(
          lines.slice(idx + 1).map((e) => ({ raw: e.raw, lineNo: e.lineNo, indent: e.indent })),
          key,
        );
        if (key === 'constitution') constitution = parsed.flag;
        else reuseDecisions = parsed.flag;
        idx += parsed.next;
      } else if (key === 'stopGate') {
        if (rest && rest !== '{}') {
          throw new ProfileParseError(
            `line ${lineNo}: expected "stopGate:" or "stopGate: {}" but got "${rest}"`,
          );
        }
        const parsed = parseStopGateSection(
          lines.slice(idx + 1).map((e) => ({ raw: e.raw, lineNo: e.lineNo, indent: e.indent })),
        );
        stopGate = parsed.stopGate;
        idx += parsed.next;
      } else if (key === 'budgets') {
        if (rest && rest !== '{}') {
          throw new ProfileParseError(
            `line ${lineNo}: expected "budgets:" or "budgets: {}" but got "${rest}"`,
          );
        }
        const parsed = parseBudgetsSection(
          lines.slice(idx + 1).map((e) => ({ raw: e.raw, lineNo: e.lineNo, indent: e.indent })),
        );
        budgets = parsed.budgets;
        idx += parsed.next;
      }
      continue;
    }

    // Nested lines (indent > 0).
    const trimmed = line.trim();
    if (trimmed === 'commands: {}') continue;

    if (!inCommands) {
      // Still in the stack section (or unknown nesting before commands).
      if (trimmed.startsWith('- ')) {
        stack.push(unquote(trimmed.slice(2)));
        continue;
      }
      throw new ProfileParseError(
        `line ${lineNo}: unexpected content before "commands:" — "${trimmed}"`,
      );
    }

    // Category line: `  test:` or `  test: ['node', '--test']` or `  test: []`.
    const catMatch = /^([A-Za-z][\w-]*):(?:\s+(.*))?$/.exec(trimmed);
    if (catMatch && catMatch[1] && indent <= 3 && !trimmed.startsWith('- ')) {
      const cat = catMatch[1];
      if (!COMMAND_CATEGORIES.has(cat)) {
        throw new ProfileParseError(
          `line ${lineNo}: unknown command category "${cat}" (expected one of: ${[...COMMAND_CATEGORIES].join(', ')})`,
        );
      }
      currentCategory = cat as keyof ProjectProfile['commands'];
      if (!commands[currentCategory]) commands[currentCategory] = [];
      const rest = catMatch[2]?.trim() ?? '';
      if (rest) {
        const flow = parseFlowArray(rest);
        if (!flow) {
          throw new ProfileParseError(
            `line ${lineNo}: cannot parse ${cat} value "${rest}" (expected a list like ['node', '--test'])`,
          );
        }
        if (flow.length > 0) {
          commands[currentCategory]!.push(flow.map(unquote));
        }
      }
      continue;
    }

    // Entry line: `    - ['node', '--test']` / `    - ["node","--test"]` /
    // `    - node --test` / `    - "node --test"`.
    if (trimmed.startsWith('- ')) {
      if (!currentCategory) {
        throw new ProfileParseError(
          `line ${lineNo}: command entry outside a category — "${trimmed}"`,
        );
      }
      const rest = trimmed.slice(2).trim();
      if (!rest) {
        throw new ProfileParseError(`line ${lineNo}: empty command entry`);
      }
      const flow = parseFlowArray(rest);
      if (flow) {
        if (flow.length === 0) {
          throw new ProfileParseError(
            `line ${lineNo}: empty command array (remove the entry or provide a command)`,
          );
        }
        commands[currentCategory]!.push(flow.map(unquote));
      } else {
        // Plain or quoted scalar: split on whitespace into an argv array.
        const argv = unquote(rest).split(/\s+/).filter(Boolean);
        if (argv.length === 0) {
          throw new ProfileParseError(`line ${lineNo}: cannot parse command entry "${rest}"`);
        }
        commands[currentCategory]!.push(argv);
      }
      continue;
    }

    throw new ProfileParseError(
      `line ${lineNo}: cannot parse "${trimmed}" under commands: (expected "<category>:" or "- <command>")`,
    );
  }

  return {
    schemaVersion,
    name,
    ...(kind !== undefined ? { kind } : {}),
    stack,
    commands,
    ...(release !== undefined ? { release } : {}),
    ...(verification !== undefined ? { verification } : {}),
    ...(constitution !== undefined ? { constitution } : {}),
    ...(reuseDecisions !== undefined ? { reuseDecisions } : {}),
    ...(codeIntelligence !== undefined ? { codeIntelligence } : {}),
    ...(review !== undefined ? { review } : {}),
    ...(stopGate !== undefined ? { stopGate } : {}),
    ...(budgets !== undefined ? { budgets } : {}),
  };
}

export function parseProfileFromYaml(yaml: string): Result<ProjectProfile> {
  try {
    const candidate = parseYamlLines(yaml);
    return validateProfile(candidate);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: Errors.profileInvalid(`Failed to parse profile YAML: ${msg}`) };
  }
}

export const parseProfileYaml = parseProfileFromYaml;
