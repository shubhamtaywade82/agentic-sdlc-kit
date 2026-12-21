// packages/cli/src/commands/feature/lifecycle.ts
//
// Run lifecycle actions: start, status, recover, and the no-argument `auto`
// that starts a run when none exists and shows status otherwise.

import {
  getFeatureRunState,
  readCriteriaLock,
  recoverFeatureRunState,
  staleCompletedTaskIds,
  startFeatureRun,
} from '@agentic-sdlc-kit/core';
import type { CommandResult } from '../types.js';
import { startMessage, statusText } from './formats.js';
import { fail } from './output.js';
import type { Invocation } from './types.js';

/**
 * The grooming lock (ADR-0033) is a headline fact of the run: surface its
 * hash so drift refusals later are legible. Best effort — a missing or
 * unreadable lock never hides a started run; it yields no line.
 */
async function criteriaLockLine(root: string, featureId: string): Promise<string> {
  const lockRes = await readCriteriaLock(root, featureId);
  if (!lockRes.ok || !lockRes.value) return '';
  return (
    `Acceptance criteria locked (${lockRes.value.entries.length} task(s), hash ` +
    `${lockRes.value.lockHash.slice(0, 8)}…) — editing them mid-run requires ` +
    `\`kit accept-changes ${featureId}\` (human-only).`
  );
}

export async function runStart(inv: Invocation): Promise<CommandResult> {
  const { ctx, root, featureId, isJson, actor } = inv;
  const res = await startFeatureRun({ featureId, projectRoot: root, actor });
  if (!res.ok) return fail(ctx, res.error.message);
  const lockLine = await criteriaLockLine(root, featureId);
  if (isJson) {
    ctx.stdout(JSON.stringify(res.value, null, 2) + '\n');
    if (lockLine) ctx.stderr(lockLine + '\n');
    return { exitCode: 0 };
  }
  ctx.stdout(startMessage(featureId, Object.keys(res.value.tasks), lockLine));
  return { exitCode: 0 };
}

export async function runStatus(inv: Invocation): Promise<CommandResult> {
  const { ctx, root, featureId, isJson } = inv;
  const res = await getFeatureRunState(root, featureId);
  if (!res.ok) {
    return fail(
      ctx,
      `${res.error.message}\nIf the state file is corrupt, recover it from its verified checkpoint: ` +
        `kit feature ${featureId} recover`,
    );
  }
  if (isJson) {
    ctx.stdout(JSON.stringify(res.value, null, 2) + '\n');
    return { exitCode: 0 };
  }
  const stale = await staleCompletedTaskIds(root, featureId);
  if (!stale.ok) return fail(ctx, stale.error.message);
  ctx.stdout(statusText(featureId, Object.values(res.value.tasks), stale.value));
  return { exitCode: 0 };
}

/**
 * `kit feature <id> recover` (SPEC §13.3): restore a corrupt run state
 * from its digest-verified checkpoint, preserving the corrupt bytes. When
 * no verified checkpoint exists it refuses and changes nothing.
 */
export async function runRecover(inv: Invocation): Promise<CommandResult> {
  const { ctx, root, featureId, isJson } = inv;
  const res = await recoverFeatureRunState(root, featureId);
  if (!res.ok) return fail(ctx, res.error.message);
  if (isJson) {
    ctx.stdout(JSON.stringify(res.value, null, 2) + '\n');
    return { exitCode: 0 };
  }
  if (res.value.archivedPath === null) {
    ctx.stdout(`Feature run ${featureId} is healthy; nothing to recover.\n`);
    return { exitCode: 0 };
  }
  ctx.stdout(
    [
      `Recovered ${featureId} from its verified checkpoint.`,
      `Corrupt state preserved at ${res.value.archivedPath}.`,
      `Continue with: kit feature ${featureId} status`,
      '',
    ].join('\n'),
  );
  return { exitCode: 0 };
}

/** No action given: start a run when none exists, otherwise show its status. */
export async function runAuto(inv: Invocation): Promise<CommandResult> {
  const state = await getFeatureRunState(inv.root, inv.featureId);
  return state.ok ? runStatus(inv) : runStart(inv);
}
