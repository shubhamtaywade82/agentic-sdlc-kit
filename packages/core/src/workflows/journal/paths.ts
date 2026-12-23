import path from 'node:path';
import { kitStateRoot } from '../state-root.js';
import { assertSafeIdSegment } from '../tdd-run-store.js';

const JOURNAL_DIR = path.join('journal', 'feature-runs');

export function journalPath(projectRoot: string, featureId: string): string {
  assertSafeIdSegment(featureId);
  return path.join(kitStateRoot(projectRoot), JOURNAL_DIR, `${featureId}.jsonl`);
}

/** The sidecar anchor persisted after each successful append (WF-05). */
export function journalAnchorPath(projectRoot: string, featureId: string): string {
  assertSafeIdSegment(featureId);
  return path.join(kitStateRoot(projectRoot), JOURNAL_DIR, `${featureId}.anchor.json`);
}
