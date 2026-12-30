// packages/core/src/project-profile/serializer/sections/key-blocks.ts
//
// Block sections whose body is a fixed set of scalar keys:
//   constitution / reuseDecisions  `required: true|false`   (ADR-0023)
//   stopGate                       `build`, `preexisting`, `baseline`, `continueRun`
//                                  (PORT-2, ADR-0034; ADR-0052; ADR-0066)
//   budgets                        `runMinutes: <5..2880>`  (PORT-4, ADR-0036)
//   release                        `channel: <name>`
// Unknown keys are hard errors so a typo cannot silently weaken a policy.

import type { ProjectProfile } from '@agentic-sdlc-kit/contracts';
import { unquote } from '../../yaml-scalars.js';
import { parseStrictBoolean, ProfileParseError, scanBlock, type SectionLine } from '../shared.js';

type Release = NonNullable<ProjectProfile['release']>;

const KEY_VALUE = /^([A-Za-z][\w-]*):\s*(.*)$/;

/**
 * Parse a section whose only key is `required` (constitution, ADR-0023; reuseDecisions).
 * It is a strict boolean, and an unknown key is an error.
 */
export function parseRequiredFlagSection(
  lines: readonly SectionLine[],
  section: string,
): { flag: { required: boolean }; next: number } {
  const { items, next } = scanBlock(lines);
  let required: boolean | undefined;
  for (const { line, lineNo, indent } of items) {
    const kv = KEY_VALUE.exec(line);
    if (!kv || kv[1] !== 'required' || indent !== 2) {
      throw new ProfileParseError(
        `line ${lineNo}: unsupported key under ${section}: (expected required)`,
      );
    }
    required = parseStrictBoolean(kv[2] ?? '', lineNo, 'required');
  }
  if (required === undefined) {
    throw new ProfileParseError(`${section}: must set required: true or required: false`);
  }
  return { flag: { required }, next };
}

type StopGate = NonNullable<ProjectProfile['stopGate']>;

const PREEXISTING_MODES = ['advise', 'block'] as const;
const BASELINE_MODES = ['fingerprint', 'checks'] as const;

/**
 * stopGate: (PORT-2, ADR-0034; ADR-0052) — an optional overlay of scalar keys:
 * `build: true|false`, `preexisting: advise|block`, `baseline: fingerprint|checks`,
 * `continueRun: true|false`.
 * An empty section ({}) is valid and keeps the defaults. Every key the schema accepts
 * must parse here: a file that declares an unparsed key fails to load, and a forced
 * `kit init` re-run then loses the whole profile.
 */
export function parseStopGateSection(lines: readonly SectionLine[]): {
  stopGate: StopGate;
  next: number;
} {
  const { items, next } = scanBlock(lines);
  const stopGate: StopGate = {};
  for (const { line, lineNo, indent } of items) {
    const kv = KEY_VALUE.exec(line);
    if (!kv || indent !== 2) {
      throw new ProfileParseError(
        `line ${lineNo}: unsupported key under stopGate: (expected build, preexisting, baseline or continueRun, got "${kv?.[1] ?? line}")`,
      );
    }
    Object.assign(stopGate, parseStopGateEntry(kv[1]!, kv[2] ?? '', lineNo));
  }
  return { stopGate, next };
}

function parseStopGateEntry(key: string, raw: string, lineNo: number): StopGate {
  switch (key) {
    case 'build':
      return { build: parseStrictBoolean(raw, lineNo, 'build') };
    case 'preexisting':
      return { preexisting: parseEnumValue(raw, lineNo, key, PREEXISTING_MODES) };
    case 'baseline':
      return { baseline: parseEnumValue(raw, lineNo, key, BASELINE_MODES) };
    case 'continueRun':
      return { continueRun: parseStrictBoolean(raw, lineNo, 'continueRun') };
    default:
      throw new ProfileParseError(
        `line ${lineNo}: unsupported key under stopGate: (expected build, preexisting, baseline or continueRun, got "${key}")`,
      );
  }
}

function parseEnumValue<T extends string>(
  raw: string,
  lineNo: number,
  key: string,
  allowed: readonly T[],
): T {
  const value = unquote(raw.trim());
  if (!(allowed as readonly string[]).includes(value)) {
    throw new ProfileParseError(
      `line ${lineNo}: ${key} must be one of ${allowed.join(' | ')}, got "${value}"`,
    );
  }
  return value as T;
}

/**
 * budgets: (PORT-4, ADR-0036) — an optional overlay whose only key is
 * `runMinutes: <int 5..2880>`. An empty section ({}) is valid and keeps
 * the default 120-minute run budget. The economy thresholds (70%/90%)
 * are fixed policy and deliberately not configurable here.
 */
export function parseBudgetsSection(lines: readonly SectionLine[]): {
  budgets: { runMinutes?: number };
  next: number;
} {
  const { items, next } = scanBlock(lines);
  let runMinutes: number | undefined;
  for (const { line, lineNo, indent } of items) {
    const kv = KEY_VALUE.exec(line);
    if (!kv || kv[1] !== 'runMinutes' || indent !== 2) {
      throw new ProfileParseError(
        `line ${lineNo}: unsupported key under budgets: (expected runMinutes, got "${kv?.[1] ?? line}")`,
      );
    }
    runMinutes = parseRunMinutes(kv[2] ?? '', lineNo);
  }
  return { budgets: { ...(runMinutes !== undefined ? { runMinutes } : {}) }, next };
}

function parseRunMinutes(rawValue: string, lineNo: number): number {
  const value = rawValue.trim();
  const parsed = Number(value);
  if (!/^-?\d+$/.test(value) || !Number.isInteger(parsed)) {
    throw new ProfileParseError(
      `line ${lineNo}: runMinutes must be a whole number of minutes, got "${value}"`,
    );
  }
  if (parsed < 5 || parsed > 2880) {
    throw new ProfileParseError(
      `line ${lineNo}: runMinutes must be between 5 and 2880 minutes, got ${parsed}`,
    );
  }
  return parsed;
}

export function parseReleaseSection(lines: readonly SectionLine[]): {
  release: Release;
  next: number;
} {
  const { items, next } = scanBlock(lines);
  let channel: string | undefined;
  for (const { line, lineNo, indent } of items) {
    const kv = KEY_VALUE.exec(line);
    if (!kv || kv[1] !== 'channel' || indent !== 2) {
      throw new ProfileParseError(
        `line ${lineNo}: unsupported key under release: (expected channel)`,
      );
    }
    channel = unquote(kv[2] ?? '');
  }
  if (!channel) {
    throw new ProfileParseError('release: must set channel');
  }
  return { release: { channel: channel as Release['channel'] }, next };
}
