// mods/audit-visualizer/hooks/render.ts
//
// Pure drawing and fetching for the audit-visualizer mod. No engine calls here, so it is testable on its own.
//
// Shows the kit's audit findings in the Claude Code CLI:
//   - a status-line entry at session start and after /audit, one line per audit;
//   - the /audit command, which prints a bar per severity for each audit.
//
// The numbers come from `kit audit status --json`. This module only draws them: the report parsing lives in the
// kit, so a change to the report format is made in one place. It runs `kit` in the session's directory and needs
// `kit` on PATH. Nothing is written, and no model is called.

interface Counts {
  readonly critical: number;
  readonly high: number;
  readonly medium: number;
  readonly low: number;
  readonly unknown: number;
  readonly total: number;
}

interface Report {
  readonly kind: 'spec' | 'tokens';
  readonly date: string;
  readonly file: string;
  readonly findings: Counts;
}

interface Status {
  readonly schemaVersion: 1;
  readonly reports: readonly Report[];
  readonly latest: { readonly spec: Report | null; readonly tokens: Report | null };
}

type Run = (
  argv: readonly string[],
  init: { cwd: string; timeoutMs?: number },
) => Promise<{ exitCode: number; stdout: string; stderr: string }>;

const SEVERITIES = ['critical', 'high', 'medium', 'low', 'unknown'] as const;
const BAR_WIDTH = 20;

/** A bar scaled to the largest count of the same audit, so the shape reads at any size. */
export function bar(count: number, largest: number): string {
  if (count <= 0 || largest <= 0) return '';
  return '█'.repeat(Math.max(1, Math.round((count / largest) * BAR_WIDTH)));
}

function auditLines(label: string, report: Report | null): string[] {
  if (!report) return [`${label}: not run yet`];
  const f = report.findings;
  const largest = Math.max(...SEVERITIES.map((s) => f[s]));
  return [
    `${label}: ${report.date}  (${report.file}, ${f.total} finding${f.total === 1 ? '' : 's'})`,
    ...SEVERITIES.map((s) => `  ${s.padEnd(9)} ${bar(f[s], largest).padEnd(BAR_WIDTH)} ${f[s]}`),
  ];
}

/** The command's output: one block per audit, with a bar per severity. */
export function renderStatus(status: Status): string {
  return [
    'Kit audit status',
    '',
    ...auditLines('Specification audit', status.latest.spec),
    '',
    ...auditLines('Token audit', status.latest.tokens),
  ].join('\n');
}

/** The status-line entry: one short line. An audit that has not run reads "not run", so the gap stays visible. */
export function headline(status: Status): string {
  const part = (label: string, r: Report | null): string => {
    if (!r) return `${label} not run`;
    const f = r.findings;
    // A finding whose severity could not be read is counted, so a report of only such findings does not read as clean.
    const unknown = f.unknown > 0 ? ` ${f.unknown}?` : '';
    return `${label} ${r.date} ${f.critical}C ${f.high}H ${f.medium}M ${f.low}L${unknown}`;
  };
  return `audit: ${part('spec', status.latest.spec)} · ${part('tokens', status.latest.tokens)}`;
}

/**
 * Runs `kit audit status --json`. Returns the parsed status, or a line that says why it could not.
 * Bounded: the status is awaited at session start, so a hung `kit` must not hold the session.
 */
export async function fetchStatus(
  run: Run,
  cwd: string,
  timeoutMs = 3000,
): Promise<Status | string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<string>((resolve) => {
    timer = setTimeout(
      () => resolve(`kit audit did not answer within ${timeoutMs / 1000}s`),
      timeoutMs,
    );
  });
  try {
    return await Promise.race([readStatus(run, cwd, timeoutMs), expired]);
  } finally {
    clearTimeout(timer);
  }
}

async function readStatus(run: Run, cwd: string, timeoutMs: number): Promise<Status | string> {
  let out: { exitCode: number; stdout: string; stderr: string };
  try {
    // The engine ends the child at the same bound, so a hung kit is not left running after the session moves on.
    out = await run(['kit', 'audit', 'status', '--json'], { cwd, timeoutMs });
  } catch (err) {
    return `kit audit did not start: ${String(err)}`;
  }
  if (out.exitCode !== 0)
    return `kit audit exited ${out.exitCode}: ${out.stderr.trim().slice(0, 160)}`;
  let parsed: unknown;
  try {
    parsed = JSON.parse(out.stdout);
  } catch {
    return 'kit audit printed no status JSON';
  }
  return isStatus(parsed) ? parsed : 'kit audit printed an unexpected status schema';
}

const COUNT_KEYS = ['critical', 'high', 'medium', 'low', 'unknown', 'total'] as const;

/** Every count must be a finite number. typeof null is 'object', so a null findings must fail here, not later. */
function isCounts(value: unknown): value is Counts {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Record<string, unknown>;
  return COUNT_KEYS.every((k) => typeof c[k] === 'number' && Number.isFinite(c[k]));
}

function isReport(value: unknown): value is Report {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as { date?: unknown; file?: unknown; findings?: unknown };
  return typeof r.date === 'string' && typeof r.file === 'string' && isCounts(r.findings);
}

/** The shape the drawing reads. A different or older kit must not throw inside a hook. */
function isStatus(value: unknown): value is Status {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as { schemaVersion?: unknown; reports?: unknown; latest?: unknown };
  if (
    v.schemaVersion !== 1 ||
    !Array.isArray(v.reports) ||
    typeof v.latest !== 'object' ||
    v.latest === null
  )
    return false;
  const latest = v.latest as { spec?: unknown; tokens?: unknown };
  return [latest.spec, latest.tokens].every((r) => r === null || isReport(r));
}
