// packages/core/src/workflows/review/review-workflow/support.ts
//
// Journal emission and the project's blocking-severity policy, shared by
// every review transition.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type {
  JournalActor,
  JournalEventKind,
  ProjectProfile,
  Result,
  ReviewSeverity,
} from '@agentic-sdlc-kit/contracts';
import { parseProfileFromYaml } from '../../../project-profile/serializer.js';
import { appendJournalEvent } from '../../journal.js';

/** The review run a journal event belongs to. */
export interface JournalScope {
  readonly projectRoot: string;
  readonly runId: string;
}

export async function emitJournal(
  scope: JournalScope,
  kind: JournalEventKind,
  payload: Record<string, unknown>,
  actor?: JournalActor,
): Promise<void> {
  const res = await appendJournalEvent(scope.projectRoot, {
    featureId: scope.runId,
    kind,
    actor: actor ?? { kind: 'human' },
    payload,
  });
  void res;
}

export async function blockSeveritiesFor(projectRoot: string): Promise<readonly ReviewSeverity[]> {
  try {
    const yaml = await fs.readFile(path.join(projectRoot, '.ai-kit', 'project.yml'), 'utf8');
    const parsed: Result<ProjectProfile> = parseProfileFromYaml(yaml);
    if (parsed.ok && parsed.value.review) return parsed.value.review.blockOn;
  } catch {
    // Missing profile falls back to conservative default blocking severities.
  }
  return ['P0', 'P1'];
}
