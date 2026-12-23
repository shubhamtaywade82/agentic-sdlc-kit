// packages/core/src/workflows/review/review-report.ts
//
// Pure summary aggregation and Markdown formatting for ReviewReport.

import type {
  ReviewFinding,
  ReviewReport,
  ReviewSeverity,
  ReviewSummary,
} from '@agentic-sdlc-kit/contracts';

export function summarizeReviewFindings(
  findings: readonly ReviewFinding[],
  blockOn: readonly ReviewSeverity[],
): ReviewSummary {
  const blockers = new Set(blockOn);
  let confirmedOpen = 0;
  let blockingOpen = 0;
  let waived = 0;
  let fixed = 0;
  let hypotheses = 0;
  for (const f of findings) {
    if (f.adjudication === 'hypothesis') hypotheses += 1;
    if (f.disposition === 'waived') waived += 1;
    if (f.disposition === 'fixed') fixed += 1;
    if (f.adjudication === 'confirmed' && f.disposition === 'open') {
      confirmedOpen += 1;
      if (blockers.has(f.severity)) blockingOpen += 1;
    }
  }
  return { confirmedOpen, blockingOpen, waived, fixed, hypotheses };
}

function formatFindingRow(f: ReviewFinding): string {
  const loc = f.location.line ? `${f.location.path}:${f.location.line}` : f.location.path;
  return `| ${f.id} | ${f.severity} | ${f.axis} | ${f.adjudication} | ${f.disposition} | \`${loc}\` | ${f.title} |`;
}

function appendFindingsSection(lines: string[], findings: readonly ReviewFinding[]): void {
  lines.push('## Findings', '');
  if (findings.length === 0) {
    lines.push('No findings recorded.', '');
    return;
  }
  lines.push('| ID | Severity | Axis | Status | Disposition | Location | Title |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  for (const f of findings) lines.push(formatFindingRow(f));
  lines.push('');
}

function appendCiEvidenceSection(lines: string[], report: ReviewReport): void {
  lines.push('## CI evidence', '');
  const ci = report.ciEvidence;
  if (!ci || ci.checks.length === 0) {
    lines.push('No CI evidence recorded.', '');
    return;
  }
  lines.push(`Provider: ${ci.provider} (observed ${ci.observedAt})`, '');
  lines.push('| Check | Status | Revision |', '| --- | --- | --- |');
  for (const check of ci.checks)
    lines.push(`| ${check.name} | ${check.status} | \`${check.revision}\` |`);
  lines.push('');
}

function appendUncertaintySection(lines: string[], report: ReviewReport): void {
  const notes = report.codeIntelProvenance?.unverifiedNotes ?? [];
  lines.push('## Remaining uncertainty', '');
  if (notes.length === 0) {
    lines.push('No unverified provenance notes recorded.', '');
    return;
  }
  for (const note of notes) lines.push(`- ${note}`);
  lines.push('');
}

export function formatReviewMarkdown(report: ReviewReport): string {
  const lines: string[] = [
    `# Review Report: ${report.runId}`,
    '',
    `- **Status:** ${report.status.toUpperCase()}`,
    `- **Range:** \`${report.baseRef}...${report.headRef}\` (revision \`${report.revision}\`)`,
    `- **Generated:** ${report.generatedAt}`,
    '',
    '## Standards assessment',
    '',
    report.standardsAssessment,
    '',
    '## Specification assessment',
    '',
    report.specificationAssessment,
    '',
  ];
  appendFindingsSection(lines, report.findings);
  appendCiEvidenceSection(lines, report);
  appendUncertaintySection(lines, report);
  return lines.join('\n');
}
