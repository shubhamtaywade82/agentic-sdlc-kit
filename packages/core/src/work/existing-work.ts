// packages/core/src/work/existing-work.ts
//
// Universal work orchestration — existing work adoption.
//
// Discovers and adopts existing work: feature runs, specs, plans, ADRs.
// The system never assumes all tasks start from a clean repository.
// Existing work is adopted, never discarded.

import type { ArtifactReference } from '@agentic-sdlc-kit/contracts';
import { discoverArtifacts } from './artifact-discovery.js';

export interface ExistingWorkDiscovery {
  readonly featureRuns: ArtifactReference[];
  readonly specs: ArtifactReference[];
  readonly plans: ArtifactReference[];
  readonly adrs: ArtifactReference[];
  readonly tests: ArtifactReference[];
  readonly evidence: ArtifactReference[];
  readonly total: number;
}

/**
 * Discover existing work in a repository and categorize it.
 */
export async function discoverExistingWork(
  projectRoot: string,
): Promise<ExistingWorkDiscovery> {
  const artifacts = await discoverArtifacts(projectRoot);

  const featureRuns = artifacts.filter((a) => a.type === 'review' && a.path.includes('feature-runs'));
  const specs = artifacts.filter((a) => a.type === 'spec');
  const plans = artifacts.filter((a) => a.type === 'plan');
  const adrs = artifacts.filter((a) => a.type === 'adr');
  const tests = artifacts.filter((a) => a.type === 'test');
  const evidence = artifacts.filter((a) => a.type === 'evidence');

  return {
    featureRuns,
    specs,
    plans,
    adrs,
    tests,
    evidence,
    total: artifacts.length,
  };
}

/**
 * Determine if there is existing work that can be adopted.
 *
 * Returns true if there are unfinished feature runs, existing specs,
 * or existing plans that match the request.
 */
export function hasAdoptableWork(existing: ExistingWorkDiscovery): boolean {
  return (
    existing.featureRuns.length > 0 ||
    existing.specs.length > 0 ||
    existing.plans.length > 0
  );
}

/**
 * Build a summary of existing work for reporting.
 */
export function summarizeExistingWork(existing: ExistingWorkDiscovery): string {
  const parts: string[] = [];
  if (existing.featureRuns.length > 0) parts.push(`${existing.featureRuns.length} feature run(s)`);
  if (existing.specs.length > 0) parts.push(`${existing.specs.length} spec(s)`);
  if (existing.plans.length > 0) parts.push(`${existing.plans.length} plan(s)`);
  if (existing.adrs.length > 0) parts.push(`${existing.adrs.length} ADR(s)`);
  if (existing.tests.length > 0) parts.push(`${existing.tests.length} test file(s)`);
  if (existing.evidence.length > 0) parts.push(`${existing.evidence.length} evidence artifact(s)`);
  return parts.length > 0 ? parts.join(', ') : 'no existing work found';
}
