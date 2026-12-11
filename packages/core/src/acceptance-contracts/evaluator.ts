// packages/core/src/acceptance-contracts/evaluator.ts
//
// Protected acceptance-contract gate (capability spec S1).
// Evaluates whether previously accepted test files, test examples, assertions,
// and declared compatibility facts remain intact against an immutable baseCommit.

import type {
  AcceptanceContract,
  CompatibilityFact,
  ContractVerdict,
  ContractViolation,
} from '@agentic-sdlc-kit/contracts';

export interface ContractSnapshotReader {
  hasCommit(commit: string): Promise<boolean>;
  readAtCommit(commit: string, path: string): Promise<string | null>;
  readWorktree(path: string): Promise<string | null>;
  extractCompatibilityValues?(subject: string, content: string): readonly string[];
}

export interface EvaluateContractsOptions {
  readonly approvedPaths?: ReadonlySet<string>;
}

const EXAMPLE_PATTERNS: ReadonlyArray<RegExp> = [
  /^\s*(?:it|test|specify|describe|context)\s*\(?\s*(['"`])(.+?)\1/,
  /^\s*def\s+(test_[A-Za-z0-9_]+)/,
  /^\s*scenario\s*\(?\s*(['"`])(.+?)\1/,
];

const ASSERTION_LINE_RE = /\b(?:expect|assert|should|eq)\b/;

export function extractExampleNames(source: string): string[] {
  const names: string[] = [];
  for (const line of source.split('\n')) {
    for (const pattern of EXAMPLE_PATTERNS) {
      const m = pattern.exec(line);
      const hit = m?.[2] ?? m?.[1];
      if (hit) {
        names.push(hit.trim());
        break;
      }
    }
  }
  return names;
}

export function extractAssertionLines(
  source: string,
): Array<{ readonly line: number; readonly text: string }> {
  const out: Array<{ readonly line: number; readonly text: string }> = [];
  const lines = source.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = (lines[i] ?? '').trim();
    if (trimmed && ASSERTION_LINE_RE.test(trimmed)) {
      out.push({ line: i + 1, text: trimmed });
    }
  }
  return out;
}

function defaultExtractValues(content: string): readonly string[] {
  const trimmed = content.trim();
  if (!trimmed) return [];
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    // Plain line/list fallback for non-JSON subjects.
  }
  return trimmed
    .split('\n')
    .map((l) => l.trim().replace(/^-\s*/, ''))
    .filter((l) => l.length > 0 && !l.startsWith('#'));
}

async function checkProtectedFile(
  path: string,
  baseCommit: string,
  reader: ContractSnapshotReader,
  approved: ReadonlySet<string>,
): Promise<ContractViolation[]> {
  const baseText = await reader.readAtCommit(baseCommit, path);
  if (baseText === null) return [];
  const workText = await reader.readWorktree(path);
  if (workText === null) return [{ kind: 'deleted-file', path }];

  const violations: ContractViolation[] = [];
  const currentExamples = new Set(extractExampleNames(workText));
  for (const name of extractExampleNames(baseText)) {
    if (!currentExamples.has(name)) violations.push({ kind: 'deleted-example', path, name });
  }

  if (!approved.has(path)) {
    const baseAssertions = extractAssertionLines(baseText);
    const workAssertions = extractAssertionLines(workText);
    const workSet = new Set(workAssertions.map((a) => a.text));
    for (const before of baseAssertions) {
      if (!workSet.has(before.text)) {
        // 'after' must be line-aligned, never index-aligned: a deleted or
        // inserted assertion shifts every index, so workAssertions[i] would
        // be an unrelated line — an intact, shifted assertion would be
        // reported as the replacement for one that is simply gone. What
        // occupies the base line NOW (or nothing, when nothing does) is
        // the honest 'now' for a message that already names that line.
        const after = workAssertions.find((a) => a.line === before.line)?.text ?? '';
        violations.push({
          kind: 'changed-assertion',
          path,
          line: before.line,
          before: before.text,
          after,
        });
      }
    }
    if (baseText !== workText) {
      violations.push({ kind: 'unapproved-contract-edit', path });
    }
  }
  return violations;
}

async function checkCompatibilityFact(
  fact: CompatibilityFact,
  reader: ContractSnapshotReader,
): Promise<ContractViolation[]> {
  const content = (await reader.readWorktree(fact.subject)) ?? '';
  const actual = reader.extractCompatibilityValues
    ? reader.extractCompatibilityValues(fact.subject, content)
    : defaultExtractValues(content);
  const expectedSet = new Set(fact.expected);
  const actualSet = new Set(actual);
  const missing = fact.expected.filter((item) => !actualSet.has(item));
  const added = actual.filter((item) => !expectedSet.has(item));
  if (missing.length === 0 && added.length === 0) return [];
  return [{ kind: 'compatibility-changed', factId: fact.id, missing, added }];
}

function resolveStatus(violations: readonly ContractViolation[]): ContractVerdict['status'] {
  if (violations.some((v) => v.kind === 'missing-base-commit')) return 'infra_error';
  if (
    violations.some(
      (v) =>
        v.kind === 'deleted-file' ||
        v.kind === 'deleted-example' ||
        v.kind === 'compatibility-changed',
    )
  ) {
    return 'fail';
  }
  if (violations.length > 0) return 'needs-approval';
  return 'pass';
}

export async function evaluateContracts(
  contracts: readonly AcceptanceContract[],
  reader: ContractSnapshotReader,
  options: EvaluateContractsOptions = {},
): Promise<ContractVerdict> {
  const approved = options.approvedPaths ?? new Set<string>();
  const violations: ContractViolation[] = [];

  for (const contract of contracts) {
    if (!(await reader.hasCommit(contract.baseCommit))) {
      violations.push({
        kind: 'missing-base-commit',
        ticket: contract.ticket,
        baseCommit: contract.baseCommit,
      });
      continue;
    }
    for (const file of contract.protectedTests) {
      violations.push(...(await checkProtectedFile(file, contract.baseCommit, reader, approved)));
    }
    for (const fact of contract.compatibility) {
      violations.push(...(await checkCompatibilityFact(fact, reader)));
    }
  }
  return { status: resolveStatus(violations), violations };
}
