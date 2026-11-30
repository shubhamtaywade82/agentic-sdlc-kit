// packages/core/src/improvement/issue-key.ts
//
// Groups project findings into issues (ADR-0028 §8). One rule in one file is one issue, keyed by
// rule and path. Line and column are left out of the key, so editing a file does not open a new
// issue; the value is left out too, so the key is safe to print in an issue body.
import { createHash } from 'node:crypto';
import {
  FINDING_SCHEMA_VERSION,
  type Finding,
  type FindingGroup,
  type FindingSeverity,
} from '@agentic-sdlc-kit/contracts';

const RANK: Readonly<Record<FindingSeverity, number>> = { low: 0, medium: 1, high: 2, critical: 3 };

export function issueKey(rule: string, relPath: string): string {
  return createHash('sha256').update(`${rule}\u0000${relPath}`).digest('hex').slice(0, 16);
}

function toGroup(key: string, findings: readonly Finding[]): FindingGroup {
  const sorted = [...findings].sort((a, b) => a.line - b.line || a.column - b.column);
  const first = sorted[0]!;
  const severity = sorted.reduce(
    (s, f) => (RANK[f.severity] > RANK[s] ? f.severity : s),
    first.severity,
  );
  return {
    schemaVersion: FINDING_SCHEMA_VERSION,
    key,
    rule: first.rule,
    severity,
    path: first.path,
    count: sorted.length,
    locations: sorted.map(({ line, column }) => ({ line, column })),
  };
}

/** One group per rule and path, ordered by path, then rule. */
export function groupFindings(findings: readonly Finding[]): FindingGroup[] {
  const byKey = new Map<string, Finding[]>();
  for (const f of findings) {
    const key = issueKey(f.rule, f.path);
    byKey.set(key, [...(byKey.get(key) ?? []), f]);
  }
  return [...byKey.entries()]
    .map(([key, group]) => toGroup(key, group))
    .sort((a, b) => a.path.localeCompare(b.path) || a.rule.localeCompare(b.rule));
}
