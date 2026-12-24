// packages/cli/src/application/work/readonly.ts
//
// `kit work readonly start` and `kit work readonly verify` (UEO-001): evidence
// that read-only work changed nothing in the working tree, and that the
// explanation's citations are real. The record lives in Kit state, so it is
// evidence for an honest run only: an agent that edits the record defeats the
// check, and a lying host is out of scope (ADR-0021).

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { WorkOutcomeSchema, type WorkOutcome } from '@agentic-sdlc-kit/contracts';
import {
  checkSourceReferences,
  diffTreeDigests,
  findSourceReferences,
  kitStateRoot,
  recordTreeDigest,
  recordWorkingTreeState,
  runBaselineChecks,
  type BaselineChecks,
  type CitationReport,
  type TreeChange,
  type TreeDigest,
  type WorkingTreeState,
} from '@agentic-sdlc-kit/core';

const RECORD_NAME = 'work-readonly-baseline.json';

/** Files Git ignores are outside the record, so every report says so. */
const LIMITATIONS = ['Files that Git ignores are not covered.'];

/** The request a baseline belongs to: what an outcome record needs from its route. */
export type ReadonlyRoute = Pick<WorkOutcome, 'requestId' | 'kind' | 'maturity' | 'verification'>;

const ReadonlyRouteSchema = WorkOutcomeSchema.pick({
  requestId: true,
  kind: true,
  maturity: true,
  verification: true,
});

export interface ReadonlyBaseline {
  readonly schemaVersion: 1;
  readonly projectRoot: string;
  readonly recordedAt: string;
  readonly digest: TreeDigest;
  /** Absent only in a baseline written before existing changes were recorded. */
  readonly workingTree?: WorkingTreeState;
  /** Absent unless `--checks` recorded the starting tree's failing checks. */
  readonly checks?: BaselineChecks;
  /** Absent unless the command that recorded the baseline expects an outcome record. */
  readonly route?: ReadonlyRoute;
}

export interface VerifyReport {
  readonly schemaVersion: 1;
  readonly baseline: 'recorded' | 'missing' | 'unreadable';
  readonly headUnchanged: boolean | null;
  readonly changed: readonly TreeChange[];
  /** Null when no explanation was given: citations were not checked. */
  readonly citations: CitationReport | null;
  readonly limitations: readonly string[];
  /** Null when no outcome was recorded: the baseline has no route, or a governed one. */
  readonly outcome: WorkOutcome | null;
}

export interface Verification {
  readonly report: VerifyReport;
  /** The baseline's route, read together with the digest it belongs to. */
  readonly route?: ReadonlyRoute;
  readonly digests?: { readonly before: TreeDigest; readonly after: TreeDigest };
}

export type StartOutcome =
  | {
      readonly ok: true;
      readonly files: number;
      readonly workingTree: WorkingTreeState;
      readonly checks?: BaselineChecks;
    }
  | { readonly ok: false; readonly message: string };

export interface StartOptions {
  /** Run the configured profile checks on the starting tree and record failures. */
  readonly checks?: boolean;
  /** Stored with the baseline, so `verify` can record the outcome of this request. */
  readonly route?: ReadonlyRoute;
}

export function readonlyBaselinePath(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  return path.join(kitStateRoot(projectRoot, env), 'state', RECORD_NAME);
}

export async function startReadonly(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  options: StartOptions = {},
): Promise<StartOutcome> {
  const [recorded, workingTree] = await Promise.all([
    recordTreeDigest(projectRoot),
    recordWorkingTreeState(projectRoot),
  ]);
  if (!recorded.ok) return { ok: false, message: recorded.error.message };
  if (!workingTree.ok) return { ok: false, message: workingTree.error.message };
  const checks = options.checks === true ? await runBaselineChecks(projectRoot) : undefined;
  const baseline: ReadonlyBaseline = {
    schemaVersion: 1,
    projectRoot,
    recordedAt: new Date().toISOString(),
    digest: recorded.value,
    workingTree: workingTree.value,
    ...(checks !== undefined ? { checks } : {}),
    ...(options.route !== undefined ? { route: options.route } : {}),
  };
  const target = readonlyBaselinePath(projectRoot, env);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, `${JSON.stringify(baseline, null, 2)}\n`);
  return {
    ok: true,
    files: Object.keys(recorded.value.files).length,
    workingTree: workingTree.value,
    ...(checks !== undefined ? { checks } : {}),
  };
}

/** The baseline's recorded failing checks, or null when no check record exists. */
export async function readBaselineChecks(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<BaselineChecks | null> {
  const baseline = await loadBaseline(projectRoot, env);
  if (baseline === 'missing' || baseline === 'unreadable') return null;
  return baseline.checks ?? null;
}

async function loadBaseline(
  projectRoot: string,
  env: NodeJS.ProcessEnv,
): Promise<ReadonlyBaseline | 'missing' | 'unreadable'> {
  const target = readonlyBaselinePath(projectRoot, env);
  let text: string;
  try {
    text = await fs.readFile(target, 'utf8');
  } catch {
    return 'missing';
  }
  try {
    const parsed = JSON.parse(text) as unknown;
    return isBaseline(parsed, projectRoot) ? parsed : 'unreadable';
  } catch {
    return 'unreadable';
  }
}

function isBaseline(value: unknown, projectRoot: string): value is ReadonlyBaseline {
  if (typeof value !== 'object' || value === null) return false;
  const b = value as Record<string, unknown>;
  return (
    b['schemaVersion'] === 1 &&
    b['projectRoot'] === projectRoot &&
    typeof b['recordedAt'] === 'string' &&
    isDigest(b['digest']) &&
    (b['checks'] === undefined || isBaselineChecks(b['checks'])) &&
    (b['route'] === undefined || ReadonlyRouteSchema.safeParse(b['route']).success)
  );
}

function isBaselineChecks(value: unknown): value is BaselineChecks {
  if (typeof value !== 'object' || value === null) return false;
  const checks = value as Record<string, unknown>;
  const failed = checks['failed'];
  const failedOk =
    failed === null || (Array.isArray(failed) && failed.every((key) => typeof key === 'string'));
  return (
    failedOk && (checks['limitation'] === undefined || typeof checks['limitation'] === 'string')
  );
}

function isDigest(value: unknown): value is TreeDigest {
  if (typeof value !== 'object' || value === null) return false;
  const digest = value as Record<string, unknown>;
  const files = digest['files'];
  return (
    typeof digest['head'] === 'string' &&
    typeof files === 'object' &&
    files !== null &&
    Object.values(files).every((hash) => typeof hash === 'string')
  );
}

async function digestNow(projectRoot: string): Promise<TreeDigest> {
  const now = await recordTreeDigest(projectRoot);
  if (!now.ok) throw new Error(now.error.message);
  return now.value;
}

function missingReport(baseline: 'missing' | 'unreadable'): VerifyReport {
  return {
    schemaVersion: 1,
    baseline,
    headUnchanged: null,
    changed: [],
    citations: null,
    limitations: LIMITATIONS,
    outcome: null,
  };
}

export async function verifyReadonly(
  projectRoot: string,
  explanation: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Verification> {
  const baseline = await loadBaseline(projectRoot, env);
  if (baseline === 'missing' || baseline === 'unreadable') {
    return { report: missingReport(baseline) };
  }
  const now = await digestNow(projectRoot);
  const diff = diffTreeDigests(baseline.digest, now);
  const report: VerifyReport = {
    schemaVersion: 1,
    baseline: 'recorded',
    headUnchanged: !diff.headChanged,
    changed: diff.changes,
    citations: await citationReport(projectRoot, explanation),
    limitations: LIMITATIONS,
    outcome: null,
  };
  return { report, route: baseline.route, digests: { before: baseline.digest, after: now } };
}

async function citationReport(
  projectRoot: string,
  explanation: string | undefined,
): Promise<CitationReport | null> {
  if (explanation === undefined) return null;
  return checkSourceReferences(projectRoot, findSourceReferences(explanation));
}

function citationsPass(citations: CitationReport | null): boolean {
  return citations === null || (citations.checked > 0 && citations.invalid.length === 0);
}

/** A verify passes only with a record, an unchanged HEAD, no changed file and valid citations. */
export function readonlyPassed(report: VerifyReport): boolean {
  return (
    report.baseline === 'recorded' &&
    report.headUnchanged === true &&
    report.changed.length === 0 &&
    citationsPass(report.citations)
  );
}

const BASELINE_LABELS: Record<VerifyReport['baseline'], string> = {
  recorded: 'recorded',
  missing: 'missing: run `kit work readonly start` first',
  unreadable: 'unreadable: the record is not valid for this repository',
};

function citationLines(citations: CitationReport | null): string[] {
  if (citations === null) return ['Citations: not checked (no --explanation given)'];
  if (citations.checked === 0) return ['Citations: no source reference found'];
  return [
    `Citations: checked ${citations.checked}, invalid ${citations.invalid.length}`,
    ...citations.invalid.map((bad) => `  ${bad.reason}: ${bad.reference}`),
  ];
}

// A pass without an explanation means the citation check never ran: missing
// evidence is reported as incomplete, never as passed.
function verifyHeadline(report: VerifyReport): string {
  if (!readonlyPassed(report)) return 'Read-only verification: FAILED';
  if (report.citations === null) {
    return 'Read-only verification: INCOMPLETE (no change found; citations not checked)';
  }
  return 'Read-only verification: PASSED';
}

export function formatVerifyReport(report: VerifyReport): string {
  const lines = [
    verifyHeadline(report),
    `Record: ${BASELINE_LABELS[report.baseline]}`,
    `HEAD unchanged: ${report.headUnchanged === null ? 'not checked' : report.headUnchanged ? 'yes' : 'no'}`,
    `Files changed since start: ${report.changed.length}`,
    ...report.changed.map((change) => `  ${change.kind}: ${change.path}`),
    ...citationLines(report.citations),
    ...report.limitations.map((limitation) => `Limitation: ${limitation}`),
    ...(report.outcome === null
      ? []
      : [`Outcome: ${report.outcome.status} (recorded as ${report.outcome.requestId})`]),
  ];
  return `${lines.join('\n')}\n`;
}
