// packages/core/src/work/ci-integration.ts
//
// Universal work orchestration — CI/evidence integration.
//
// Connects CI Agent findings, PR review results, and verification
// outputs into the shared work/evidence model. CI findings become
// EvidenceRecords in the EvidenceEnvelope.

import type {
  EvidenceRecord,
  EvidenceEnvelope,
} from '@agentic-sdlc-kit/contracts';

export interface CiFinding {
  readonly id: string;
  readonly type: 'lint' | 'test' | 'typecheck' | 'build' | 'security' | 'review' | 'coverage';
  readonly severity: 'P0' | 'P1' | 'P2' | 'P3';
  readonly message: string;
  readonly path?: string;
  readonly line?: number;
  readonly remediation?: string;
}

export interface CiRunResult {
  readonly runId: string;
  readonly status: 'passed' | 'failed' | 'partial';
  readonly findings: CiFinding[];
  readonly checksRun: string[];
  readonly durationMs: number;
  readonly completedAt: string;
}

/**
 * Convert CI findings to EvidenceRecords for the EvidenceEnvelope.
 */
export function ciFindingsToEvidence(
  run: CiRunResult,
  _requestId: string,
): EvidenceRecord[] {
  const records: EvidenceRecord[] = [];

  // Overall run status
  records.push({
    id: `ci-run-${run.runId}`,
    type: 'check',
    subject: `CI run ${run.runId}`,
    result: run.status,
    supportsCompletion: run.status === 'passed',
    limitations: run.findings.length > 0
      ? [`${run.findings.length} finding(s) reported`]
      : [],
    recordedAt: run.completedAt,
  });

  // Individual findings
  for (const finding of run.findings) {
    records.push({
      id: `ci-finding-${finding.id}`,
      type: finding.type === 'security' ? 'security-scan' : 'finding',
      subject: `${finding.type}: ${finding.message.slice(0, 80)}`,
      result: finding.severity,
      supportsCompletion: finding.severity !== 'P0' && finding.severity !== 'P1',
      repository: finding.path,
      limitations: finding.remediation ? [finding.remediation] : [],
      recordedAt: run.completedAt,
    });
  }

  // Individual checks
  for (const check of run.checksRun) {
    records.push({
      id: `ci-check-${check}-${run.runId}`,
      type: 'check',
      subject: check,
      result: run.status === 'passed' ? 'pass' : 'fail',
      supportsCompletion: run.status === 'passed',
      limitations: [],
      recordedAt: run.completedAt,
    });
  }

  return records;
}

/**
 * Merge CI findings into an existing EvidenceEnvelope.
 */
export function mergeCiIntoEvidence(
  envelope: EvidenceEnvelope,
  run: CiRunResult,
): EvidenceEnvelope {
  const newRecords = ciFindingsToEvidence(run, envelope.requestId);
  const now = new Date().toISOString();

  const allRecords = [...envelope.records, ...newRecords];
  const hasFailures = run.findings.some((f) => f.severity === 'P0' || f.severity === 'P1');
  const verdict = hasFailures ? 'fail' : run.status === 'passed' ? 'pass' : 'unknown';

  return {
    ...envelope,
    records: allRecords,
    verdict,
    summary: `${envelope.summary}; CI: ${run.status} (${run.findings.length} findings)`,
    limitations: [...envelope.limitations, ...run.findings.map((f) => f.message)],
    updatedAt: now,
  };
}

/**
 * Convert CI findings to limitations for WorkContext.
 */
export function ciFindingsToLimitations(
  run: CiRunResult,
): { id: string; type: 'incomplete-context'; description: string; impact: 'minor' | 'moderate' | 'severe'; degradable: boolean }[] {
  return run.findings.map((f) => ({
    id: `ci-${f.id}`,
    type: 'incomplete-context' as const,
    description: `CI ${f.type}: ${f.message}`,
    impact: f.severity === 'P0' ? 'severe' as const : f.severity === 'P1' ? 'moderate' as const : 'minor' as const,
    degradable: f.severity !== 'P0',
  }));
}
