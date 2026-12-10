// packages/cli/src/application/review/scanner-finding-helpers.ts
//
// Shared building blocks and path-escape checks for deterministic scanner parsers.

import type {
  ReviewAdjudication,
  ReviewClassification,
  ReviewFinding,
  ReviewSeverity,
  ScannerRunSummary,
} from '@agentic-sdlc-kit/contracts';
import { isOutside, relativeTo } from '../rule-adapters/linter.js';

export interface ParsedScannerOutput {
  readonly findings: ReviewFinding[];
  readonly extraRuns?: ScannerRunSummary[];
}

export interface FindingInit {
  readonly id: string;
  readonly severity: ReviewSeverity;
  readonly classification: ReviewClassification;
  readonly adjudication: ReviewAdjudication;
  readonly tool: string;
  readonly ruleId: string;
  readonly path: string;
  readonly line: number;
  readonly title: string;
  readonly scenario: string;
  readonly impact: string;
  readonly evidence: string;
  readonly action: string;
}

export function asArray(v: unknown): unknown[] | null {
  return Array.isArray(v) ? v : null;
}

export function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

export function safeRel(root: string, file: string): string | null {
  const rel = relativeTo(root, file);
  return isOutside(rel) ? null : rel;
}

export function safeLine(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
}

export function nextId(offset: number, index: number): string {
  return `F-${String(offset + index).padStart(3, '0')}`;
}

export function makeFinding(init: FindingInit): ReviewFinding {
  const loc = `${init.path}:${init.line}`;
  return {
    id: init.id,
    severity: init.severity,
    axis: 'standards',
    classification: init.classification,
    adjudication: init.adjudication,
    disposition: 'open',
    tool: init.tool,
    ruleId: init.ruleId,
    location: { path: init.path, line: init.line },
    title: init.title.slice(0, 200),
    scenario: init.scenario,
    impact: init.impact,
    evidence: init.evidence,
    evidenceRefs: [loc],
    action: init.action,
  };
}
