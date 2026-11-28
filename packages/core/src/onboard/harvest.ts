// packages/core/src/onboard/harvest.ts
//
// Per-format harvesters for declared standards (ADR-0023 §7). Each function
// is pure: content in, candidates out. Nothing is executed. Code-based configs
// (JS/TS) are reported as unparsed rather than evaluated.

import { createHash } from 'node:crypto';
import { parse as parseYaml } from 'yaml';

export interface CandidateDraft {
  readonly statement: string;
  readonly line?: number;
}

export interface HarvestResult {
  readonly parsed: boolean;
  readonly candidates: CandidateDraft[];
  readonly note?: string;
}

export const MAX_CANDIDATES_PER_SOURCE = 50;

const IMPERATIVE = /\b(must|never|always|do not|don't|shall|forbidden|required)\b/i;
const BULLET = /^\s*(?:[-*]|\d+\.)\s+(.+?)\s*$/;
const FENCE = /^\s*```/;

function capped(list: CandidateDraft[]): CandidateDraft[] {
  return list.slice(0, MAX_CANDIDATES_PER_SOURCE);
}

function unparsed(note: string): HarvestResult {
  return { parsed: false, candidates: [], note };
}

function safeJson(content: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Imperative bullets in markdown instructions. Fenced code is skipped. */
export function harvestInstructionBullets(content: string): HarvestResult {
  const candidates: CandidateDraft[] = [];
  let inFence = false;
  content.split('\n').forEach((line, index) => {
    if (FENCE.test(line)) {
      inFence = !inFence;
      return;
    }
    if (inFence) return;
    const bullet = BULLET.exec(line);
    const text = bullet?.[1];
    if (text !== undefined && IMPERATIVE.test(text)) {
      candidates.push({ statement: text, line: index + 1 });
    }
  });
  return { parsed: true, candidates: capped(candidates) };
}

/** Compiler options that are explicitly enabled (`true`) in tsconfig.json. */
export function harvestTsconfig(content: string): HarvestResult {
  const json = safeJson(content);
  if (!isRecord(json)) {
    return unparsed('not valid JSON (comments are not supported in v1); options not extracted');
  }
  const options = isRecord(json['compilerOptions']) ? json['compilerOptions'] : {};
  const candidates = Object.entries(options)
    .filter(([, value]) => value === true)
    .map(([key]) => ({ statement: `TypeScript compiler option ${key} is enabled` }));
  return { parsed: true, candidates: capped(candidates) };
}

/** Explicit formatter options in .prettierrc.json. */
export function harvestPrettier(content: string): HarvestResult {
  const json = safeJson(content);
  if (!isRecord(json)) return unparsed('not valid JSON; options not extracted');
  const candidates = Object.entries(json).map(([key, value]) => ({
    statement: `Prettier option ${key} is ${JSON.stringify(value)}`,
  }));
  return { parsed: true, candidates: capped(candidates) };
}

/** Per-rule severities in a legacy .eslintrc.json. */
export function harvestEslintJson(content: string): HarvestResult {
  const json = safeJson(content);
  if (!isRecord(json) || !isRecord(json['rules'])) {
    return unparsed('not valid JSON or has no rules block; rules not extracted');
  }
  const candidates: CandidateDraft[] = [];
  for (const [name, value] of Object.entries(json['rules'])) {
    const severity = Array.isArray(value) ? value[0] : value;
    if (severity === 'error' || severity === 2) {
      candidates.push({ statement: `ESLint rule ${name} is an error` });
    } else if (severity === 'off' || severity === 0) {
      candidates.push({ statement: `ESLint rule ${name} is disabled (declared exclusion)` });
    }
  }
  return { parsed: true, candidates: capped(candidates) };
}

/** Explicitly disabled cops in .rubocop.yml. */
export function harvestRubocop(content: string): HarvestResult {
  let doc: unknown;
  try {
    doc = parseYaml(content);
  } catch {
    return unparsed('not valid YAML; cops not extracted');
  }
  if (!isRecord(doc)) return unparsed('empty or non-mapping YAML; cops not extracted');
  const candidates = Object.entries(doc)
    .filter(([key, value]) => key.includes('/') && isRecord(value) && value['Enabled'] === false)
    .map(([key]) => ({ statement: `RuboCop cop ${key} is disabled (declared exclusion)` }));
  return { parsed: true, candidates: capped(candidates) };
}

/** Enabled and disabled linters in .golangci.yml. */
export function harvestGolangci(content: string): HarvestResult {
  let doc: unknown;
  try {
    doc = parseYaml(content);
  } catch {
    return unparsed('not valid YAML; linters not extracted');
  }
  const linters = isRecord(doc) && isRecord(doc['linters']) ? doc['linters'] : {};
  const listOf = (key: string): string[] =>
    Array.isArray(linters[key]) ? (linters[key] as unknown[]).filter((x): x is string => typeof x === 'string') : [];
  const candidates: CandidateDraft[] = [
    ...listOf('enable').map((name) => ({ statement: `golangci-lint enables ${name}` })),
    ...listOf('disable').map((name) => ({ statement: `golangci-lint disables ${name} (declared exclusion)` })),
  ];
  return { parsed: true, candidates: capped(candidates) };
}

/** Declared owners: the rule file exists; owner lines are counted, not interpreted. */
export function harvestCodeowners(content: string): HarvestResult {
  const rules = content
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#')).length;
  return { parsed: true, candidates: [], note: `${rules} ownership rule line(s)` };
}

export function candidateId(kindPath: string, statement: string): string {
  const digest = createHash('sha256').update(statement, 'utf8').digest('hex').slice(0, 12);
  return `declared:${kindPath}#${digest}`;
}
