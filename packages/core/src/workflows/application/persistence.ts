// packages/core/src/workflows/application/persistence.ts
//
// Persistence writer for the application workflow. Writes the full
// ApplicationPersistence shape (state + context + changeLog) to
// .ai-kit/state/application-workflow.json.
//
// This is a thin wrapper over core/artifacts/writer.ts that enforces:
//   - Writes only under .ai-kit/.
//   - Atomic write: the previous file is preserved until the new one is
//     written successfully.
//   - The changeLog is append-only: a new entry is added on every save.

import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  Errors,
  type Result,
  type ApplicationPersistence,
  type ApplicationChangeLogEntry,
} from '@agentic-sdlc-kit/contracts';
import { kitStateRoot } from '../state-root.js';
import { readStateCheckpoint, writeStateCheckpoint } from '../tdd-run-checkpoint.js';

const STATE_FILE = 'state/application-workflow.json';

export async function saveApplicationWorkflow(
  projectRoot: string,
  persistence: ApplicationPersistence,
  newEntry: ApplicationChangeLogEntry,
): Promise<Result<string>> {
  const base = kitStateRoot(projectRoot);
  const target = path.resolve(base, STATE_FILE);
  const rel = path.relative(base, target);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    return {
      ok: false,
      error: Errors.artifactWriteDenied('application workflow path escapes the state root', {
        target,
      }),
    };
  }
  const nextPersistence: ApplicationPersistence = {
    ...persistence,
    changeLog: [...persistence.changeLog, newEntry],
  };
  try {
    await fs.mkdir(path.dirname(target), { recursive: true });
    // Unique tmp + rename (atomicity): the tmp name is unique per save, so
    // two concurrent kit processes can never interleave their writes into
    // one tmp path and persist a corrupt application persistence file.
    const tmp = `${target}.${process.pid}.${randomUUID()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(nextPersistence, null, 2) + '\n', 'utf8');
    await fs.rename(tmp, target);
    // SPEC §6.3 rule 5: a transition that lands without a checkpoint is
    // not a transition. The checkpoint failure fails the save even though
    // the authoritative file already moved — the next save retries both.
    try {
      await writeStateCheckpoint(target, nextPersistence);
    } catch (e) {
      return {
        ok: false,
        error: Errors.artifactWriteDenied(
          'failed to checkpoint the application workflow (transition not recorded)',
          { cause: e instanceof Error ? e.message : String(e) },
        ),
      };
    }
    return { ok: true, value: target };
  } catch (e) {
    return {
      ok: false,
      error: Errors.artifactWriteDenied(`failed to save application workflow`, {
        cause: e instanceof Error ? e.message : String(e),
      }),
    };
  }
}

export async function loadApplicationWorkflow(
  projectRoot: string,
): Promise<Result<ApplicationPersistence>> {
  const target = path.resolve(kitStateRoot(projectRoot), STATE_FILE);
  try {
    const content = await fs.readFile(target, 'utf8');
    const data = JSON.parse(content) as ApplicationPersistence;
    return { ok: true, value: data };
  } catch (e) {
    return {
      ok: false,
      error: Errors.artifactReadDenied(`failed to load application workflow`, {
        cause: e instanceof Error ? e.message : String(e),
      }),
    };
  }
}

/** Controlled recovery outcome (SPEC §13.3). */
export interface ApplicationRecovery {
  readonly persistence: ApplicationPersistence;
  /** Where the corrupt bytes were archived; null when the state was healthy. */
  readonly archivedPath: string | null;
}

function archiveStamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

/**
 * SPEC §13.3 — corrupt state is never silently reset. A healthy state
 * passes through untouched; a corrupt state is restored only from a
 * digest-verified checkpoint, with the corrupt bytes archived beside it;
 * without a verified checkpoint the refusal changes nothing.
 */
export async function recoverApplicationWorkflow(
  projectRoot: string,
): Promise<Result<ApplicationRecovery>> {
  const target = path.resolve(kitStateRoot(projectRoot), STATE_FILE);
  const healthy = await loadApplicationWorkflow(projectRoot);
  if (healthy.ok) {
    return { ok: true, value: { persistence: healthy.value, archivedPath: null } };
  }

  // A missing state is "start a workflow", not a recovery.
  const exists = await fs.access(target).then(
    () => true,
    () => false,
  );
  if (!exists) return healthy;

  const checkpoint = await readStateCheckpoint(target);
  if (!checkpoint.ok) {
    return {
      ok: false,
      error: Errors.verificationFailed(
        `Controlled recovery refused: the application workflow state at ${target} is unreadable ` +
          `and no verified checkpoint is available (${checkpoint.error.message}). ` +
          `The corrupt file was left untouched.`,
      ),
    };
  }
  const persistence = checkpoint.value.state as ApplicationPersistence;

  const archivedPath = `${target}.corrupt-${archiveStamp()}`;
  await fs.copyFile(target, archivedPath);
  const tmp = `${target}.${process.pid}.recovery.tmp`;
  await fs.writeFile(tmp, JSON.stringify(persistence, null, 2) + '\n', 'utf8');
  await fs.rename(tmp, target);
  await writeStateCheckpoint(target, persistence);
  return { ok: true, value: { persistence, archivedPath } };
}
