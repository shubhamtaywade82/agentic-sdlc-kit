// packages/cli/src/commands/audit-summary.ts
//
// Reads the audit reports the kit's audit prompts write (docs/audits/*.md) and counts their findings. Pure: the
// command reads the files and passes their text in, so the parsing and the rendering are testable without a disk.
// A finding is a `### [ID] title` heading followed by a `Severity:` line before the next heading. A heading with no
// severity line is counted as unknown, so a malformed finding is visible rather than dropped.

export type AuditKind = 'spec' | 'tokens';
export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'unknown';

export interface FindingCounts {
  readonly critical: number;
  readonly high: number;
  readonly medium: number;
  readonly low: number;
  readonly unknown: number;
  readonly total: number;
}

export interface AuditReport {
  readonly kind: AuditKind;
  /** The date in the file name, YYYY-MM-DD. */
  readonly date: string;
  readonly file: string;
  readonly findings: FindingCounts;
}

export interface AuditStatus {
  readonly schemaVersion: 1;
  /** Every report found, newest first. */
  readonly reports: readonly AuditReport[];
  /** The newest report of each kind, or null when that audit has not been run. */
  readonly latest: { readonly spec: AuditReport | null; readonly tokens: AuditReport | null };
}

const REPORT_NAME = /^(spec-review|token-audit)-(\d{4}-\d{2}-\d{2})\.md$/;
const FINDING_HEADING = /^### \[[A-Z]+-\d+\]/;
const SEVERITY_LINE = /^Severity:\s*([A-Za-z]+)/;
const SEVERITIES: ReadonlySet<string> = new Set(['critical', 'high', 'medium', 'low']);

/** The kind and date of an audit report file name, or null for any other file. */
export function parseReportName(name: string): { kind: AuditKind; date: string } | null {
  const m = REPORT_NAME.exec(name);
  if (!m) return null;
  return { kind: m[1] === 'spec-review' ? 'spec' : 'tokens', date: m[2]! };
}

function bucket(word: string): Severity {
  const w = word.toLowerCase();
  return SEVERITIES.has(w) ? (w as Severity) : 'unknown';
}

/** Counts the findings in one audit report. */
export function parseFindings(markdown: string): FindingCounts {
  const counts = { critical: 0, high: 0, medium: 0, low: 0, unknown: 0 };
  let awaiting = false;
  for (const line of markdown.split('\n')) {
    if (FINDING_HEADING.test(line)) {
      if (awaiting) counts.unknown += 1;
      awaiting = true;
      continue;
    }
    const m = awaiting ? SEVERITY_LINE.exec(line) : null;
    if (m) {
      counts[bucket(m[1]!) as keyof typeof counts] += 1;
      awaiting = false;
    }
  }
  if (awaiting) counts.unknown += 1;
  const total = counts.critical + counts.high + counts.medium + counts.low + counts.unknown;
  return { ...counts, total };
}

/** Builds the status from the audit report files in the reports directory. */
export function buildStatus(files: ReadonlyArray<{ name: string; text: string }>): AuditStatus {
  const reports: AuditReport[] = [];
  for (const f of files) {
    const name = parseReportName(f.name);
    if (!name) continue;
    reports.push({
      kind: name.kind,
      date: name.date,
      file: f.name,
      findings: parseFindings(f.text),
    });
  }
  reports.sort((a, b) =>
    a.date === b.date ? a.file.localeCompare(b.file) : a.date < b.date ? 1 : -1,
  );
  const latestOf = (kind: AuditKind): AuditReport | null =>
    reports.find((r) => r.kind === kind) ?? null;
  return {
    schemaVersion: 1,
    reports,
    latest: { spec: latestOf('spec'), tokens: latestOf('tokens') },
  };
}

const BAR_WIDTH = 20;

/** A bar scaled to the largest count in the same report, so the shape reads at any size. */
export function bar(count: number, largest: number): string {
  if (count <= 0 || largest <= 0) return '';
  return '█'.repeat(Math.max(1, Math.round((count / largest) * BAR_WIDTH)));
}

function renderReport(label: string, report: AuditReport | null): string[] {
  if (!report) return [`${label}: not run yet`];
  const f = report.findings;
  const largest = Math.max(f.critical, f.high, f.medium, f.low, f.unknown);
  const rows: Array<[string, number]> = [
    ['critical', f.critical],
    ['high', f.high],
    ['medium', f.medium],
    ['low', f.low],
    ['unknown', f.unknown],
  ];
  return [
    `${label}: ${report.date}  (${report.file}, ${f.total} finding${f.total === 1 ? '' : 's'})`,
    ...rows.map(([name, n]) => `  ${name.padEnd(9)} ${bar(n, largest).padEnd(BAR_WIDTH)} ${n}`),
  ];
}

/** The human view: one block per audit, with a bar per severity. */
export function renderStatus(status: AuditStatus): string {
  return [
    'Kit audit status',
    '',
    ...renderReport('Specification audit', status.latest.spec),
    '',
    ...renderReport('Token audit', status.latest.tokens),
    '',
  ].join('\n');
}
