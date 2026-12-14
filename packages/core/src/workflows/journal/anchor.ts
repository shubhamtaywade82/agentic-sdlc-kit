import { promises as fs } from 'node:fs';
import type { JournalEvent } from '@agentic-sdlc-kit/contracts';
import { journalAnchorPath } from './paths.js';

/** Persist seq+hash of the last appended event. Best effort, never throws. */
export async function writeAnchor(projectRoot: string, featureId: string, event: JournalEvent): Promise<void> {
  try {
    const tmp = `${journalAnchorPath(projectRoot, featureId)}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify({ seq: event.seq, hash: event.hash }) + '\n', 'utf8');
    await fs.rename(tmp, journalAnchorPath(projectRoot, featureId));
  } catch {
    // Observability must not block the workflow: an unpersisted anchor
    // merely downgrades --verify's tail check to 'absent'.
  }
}

/** Read the persisted anchor, if any. Best effort, never throws. */
export async function readAnchor(
  projectRoot: string,
  featureId: string,
): Promise<{ seq: number; hash: string } | undefined> {
  try {
    const raw = JSON.parse(
      await fs.readFile(journalAnchorPath(projectRoot, featureId), 'utf8'),
    ) as { seq?: unknown; hash?: unknown };
    if (typeof raw.seq === 'number' && typeof raw.hash === 'string') {
      return { seq: raw.seq, hash: raw.hash };
    }
    return undefined;
  } catch {
    return undefined;
  }
}
