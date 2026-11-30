// packages/core/src/improvement/report.ts
// Summaries of a scan. Output contains rules, counts and locations only. Never matched values.
import type { Finding, ScanReport } from '@agentic-sdlc-kit/contracts';

export interface FindingSummary {
  readonly total: number;
  readonly bySeverity: Readonly<Record<string, number>>;
  readonly byRule: Readonly<Record<string, number>>;
}

export function summarize(findings: ReadonlyArray<Finding>): FindingSummary {
  const bySeverity: Record<string, number> = {};
  const byRule: Record<string, number> = {};
  for (const f of findings) {
    bySeverity[f.severity] = (bySeverity[f.severity] ?? 0) + 1;
    byRule[f.rule] = (byRule[f.rule] ?? 0) + 1;
  }
  return { total: findings.length, bySeverity, byRule };
}

export function toMarkdown(report: ScanReport): string {
  const s = summarize(report.findings);
  const head = [
    '## PII and secret scan',
    '',
    `Mode: \`${report.mode}\`. Files scanned: ${report.scannedFiles}. Skipped (binary, large or missing): ${report.skippedFiles}.`,
    '',
    `Findings: **${s.total}**`,
    '',
  ];
  if (s.total === 0) return `${head.join('\n')}No findings.\n`;

  const out = [...head, '| Rule | Severity | Count |', '| --- | --- | --- |'];
  for (const rule of Object.keys(s.byRule).sort()) {
    const sev = report.findings.find((f) => f.rule === rule)?.severity ?? '';
    out.push(`| \`${rule}\` | ${sev} | ${s.byRule[rule] ?? 0} |`);
  }
  out.push('', '| Path | Line | Rule |', '| --- | --- | --- |');
  for (const f of report.findings) out.push(`| \`${f.path}\` | ${f.line} | \`${f.rule}\` |`);
  return `${out.join('\n')}\n`;
}
