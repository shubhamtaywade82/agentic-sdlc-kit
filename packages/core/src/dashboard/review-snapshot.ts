// packages/core/src/dashboard/review-snapshot.ts
//
// First-class review runs as the dashboard shows them. Counts are taken
// straight from the findings: no blocking policy is applied, because which
// severities block is a project setting this read does not load.

import path from 'node:path';
import { promises as fs } from 'node:fs';
import type { ReviewFindingSnapshot, ReviewRunSnapshot, ReviewSeverity, ReviewsSnapshot, SeverityCounts } from '@agentic-sdlc-kit/contracts';
import type { ReviewRunState } from '@agentic-sdlc-kit/contracts';
import { loadReviewRunState, reviewRunPath } from '../workflows/review/review-run-store.js';

export async function collectReviewSnapshots(projectRoot: string): Promise<ReviewsSnapshot> {
  const dir = path.dirname(reviewRunPath(projectRoot, 'PROBE'));
  let entries: string[];
  try {
    entries = await fs.readdir(dir);
  } catch (err) {
    if (isNotFound(err)) return { status: 'ok', items: [] };
    return { status: 'unavailable', reason: `cannot read ${dir}: ${messageOf(err)}`, items: [] };
  }
  const items: ReviewRunSnapshot[] = [];
  const skipped: string[] = [];
  for (const file of entries.filter((e) => e.endsWith('.json'))) {
    const runId = file.slice(0, -'.json'.length);
    const loaded = await loadReviewRunState(projectRoot, runId);
    if (!loaded.ok) skipped.push(`${runId}: ${loaded.error.message}`);
    else if (loaded.value.runId !== runId) skipped.push(`${runId}: file holds run '${loaded.value.runId}'`);
    else items.push(summarizeReviewRun(loaded.value));
  }
  items.sort((a, b) => a.runId.localeCompare(b.runId));
  if (skipped.length > 0) {
    return { status: 'partial', reason: `skipped ${skipped.length} review run(s): ${skipped.join('; ')}`, items };
  }
  return { status: 'ok', items };
}

const SEVERITIES: readonly ReviewSeverity[] = ['P0', 'P1', 'P2', 'P3', 'Nit'];

export function summarizeReviewRun(state: ReviewRunState): ReviewRunSnapshot {
  const findings = state.findings;
  const confirmedOpen = findings.filter((f) => f.disposition === 'open' && f.adjudication === 'confirmed');
  const confirmedOpenBySeverity = Object.fromEntries(
    SEVERITIES.map((s) => [s, confirmedOpen.filter((f) => f.severity === s).length]),
  ) as SeverityCounts;
  return {
    runId: state.runId,
    stage: state.stage,
    revision: state.revision,
    baseRef: state.baseRef,
    headRef: state.headRef,
    counts: {
      total: findings.length,
      confirmedOpen: confirmedOpen.length,
      hypotheses: findings.filter((f) => f.adjudication === 'hypothesis').length,
      waived: findings.filter((f) => f.disposition === 'waived').length,
      fixed: findings.filter((f) => f.disposition === 'fixed').length,
    },
    confirmedOpenBySeverity,
    findings: findings.map(toFinding),
  };
}

function toFinding(f: ReviewRunState['findings'][number]): ReviewFindingSnapshot {
  return {
    id: f.id,
    severity: f.severity,
    axis: f.axis,
    disposition: f.disposition,
    adjudication: f.adjudication,
    title: f.title,
    path: f.location.path,
    line: f.location.line ?? null,
  };
}

function isNotFound(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'ENOENT';
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
