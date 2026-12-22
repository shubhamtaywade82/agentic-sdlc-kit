// packages/cli/src/application/work/adopt-existing-work-request.ts
//
// Application-layer wrapper for adoptExistingWork that integrates
// with the orchestration pipeline. Discovers existing work and
// reports what was adopted.

import { adoptExistingWork, type AdoptedWork } from '@agentic-sdlc-kit/core';

export async function adoptExistingWorkForRequest(
  projectRoot: string,
): Promise<AdoptedWork> {
  return adoptExistingWork(projectRoot);
}

export function formatAdoptedWork(adopted: AdoptedWork): string {
  const lines: string[] = [];
  lines.push('=== Existing Work Adoption ===');
  lines.push('');
  lines.push(adopted.summary);
  if (adopted.featureRunId) {
    lines.push(`  Feature run: ${adopted.featureRunId}`);
  }
  if (adopted.adoptedSpecs.length > 0) {
    lines.push(`  Specs adopted: ${adopted.adoptedSpecs.length}`);
  }
  if (adopted.adoptedPlans.length > 0) {
    lines.push(`  Plans adopted: ${adopted.adoptedPlans.length}`);
  }
  if (adopted.adoptedAdrs.length > 0) {
    lines.push(`  ADRs adopted: ${adopted.adoptedAdrs.length}`);
  }
  if (adopted.adoptedTasks.length > 0) {
    lines.push(`  Tasks adopted: ${adopted.adoptedTasks.length}`);
  }
  if (adopted.limitations.length > 0) {
    lines.push('');
    lines.push('Limitations:');
    for (const lim of adopted.limitations) {
      lines.push(`  - ${lim}`);
    }
  }
  return lines.join('\n');
}
