// packages/core/src/workflows/review/review-run-store.ts
//
// Atomic persistence for first-class review runs and generated reports.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  Errors,
  ReviewRunStateSchema,
  type Result,
  type ReviewReport,
  type ReviewRunState,
} from '@agentic-sdlc-kit/contracts';
import { kitStateRoot } from '../state-root.js';
import { assertSafeIdSegment, validateFeatureId } from '../tdd-run-store.js';

/** The directory holding review-run state files; a reader that lists runs needs it without a run id. */
export function reviewRunsDir(projectRoot: string): string {
  return path.join(kitStateRoot(projectRoot), 'state', 'review-runs');
}

export function reviewRunPath(projectRoot: string, runId: string): string {
  assertSafeIdSegment(runId, 'run id');
  return path.join(reviewRunsDir(projectRoot), `${runId}.json`);
}

export function reviewReportPaths(
  projectRoot: string,
  runId: string,
): { readonly json: string; readonly markdown: string } {
  assertSafeIdSegment(runId, 'run id');
  const dir = path.join(kitStateRoot(projectRoot), 'reports', 'reviews');
  return {
    json: path.join(dir, `${runId}.json`),
    markdown: path.join(dir, `${runId}.md`),
  };
}

async function writeAtomic(target: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.tmp`;
  await fs.writeFile(tmp, content, 'utf8');
  await fs.rename(tmp, target);
}

export async function loadReviewRunState(
  projectRoot: string,
  runId: string,
): Promise<Result<ReviewRunState>> {
  const idCheck = validateFeatureId(runId);
  if (!idCheck.ok) return idCheck;
  const file = reviewRunPath(projectRoot, runId);
  let raw: string;
  try {
    raw = await fs.readFile(file, 'utf8');
  } catch {
    return { ok: false, error: Errors.contractInvalid(`Review run '${runId}' has not been started`) };
  }
  try {
    const parsed = ReviewRunStateSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return { ok: false, error: Errors.contractInvalid(`Invalid review state: ${parsed.error.message}`) };
    }
    return { ok: true, value: parsed.data };
  } catch (err) {
    return {
      ok: false,
      error: Errors.contractInvalid(`Corrupt review state for '${runId}': ${(err as Error).message}`),
    };
  }
}

export async function saveReviewRunState(
  projectRoot: string,
  state: ReviewRunState,
): Promise<void> {
  const validated = ReviewRunStateSchema.parse(state);
  await writeAtomic(reviewRunPath(projectRoot, state.runId), JSON.stringify(validated, null, 2) + '\n');
}

export async function saveReviewReportFiles(
  projectRoot: string,
  report: ReviewReport,
  markdown: string,
): Promise<void> {
  const paths = reviewReportPaths(projectRoot, report.runId);
  await writeAtomic(paths.json, JSON.stringify(report, null, 2) + '\n');
  await writeAtomic(paths.markdown, markdown);
}
