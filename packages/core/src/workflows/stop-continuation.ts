// packages/core/src/workflows/stop-continuation.ts
//
// Whether a stopping session should be held because it leaves the feature run it
// was working on unfinished (ADR-0066). The run is the latest one this session's
// own tool calls worked on, and the step comes from the kit's next action. Every
// uncertainty answers "let it stop".

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { ProjectProfile } from '@agentic-sdlc-kit/contracts';
import { readStopGateBaseline } from '../verification/stop-gate/baseline.js';
import { sha256 } from '../verification/stop-gate/digest.js';
import { STOP_GATE_MAX_ATTEMPTS } from '../verification/stop-gate/types.js';
import { decideContinuation } from './continuation.js';
import { readJournal } from './journal.js';
import { computeNextAction } from './next-action/compute.js';
import { readSessionRuns } from './session-runs.js';
import { kitStateRoot } from './state-root.js';

export interface StopContinuationOptions {
  readonly env?: NodeJS.ProcessEnv;
  /** The host's session id. Without one nothing is held. */
  readonly sessionId?: string;
}

/** Counts holds on one unchanged step; false once it has been asked for too often. */
async function mayHold(file: string, step: string): Promise<boolean> {
  let held = 0;
  try {
    const saved = JSON.parse(await fs.readFile(file, 'utf8')) as { step?: unknown; held?: unknown };
    if (saved.step === step && typeof saved.held === 'number') held = saved.held;
  } catch {
    held = 0;
  }
  if (held >= STOP_GATE_MAX_ATTEMPTS) return false;
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `${JSON.stringify({ step, held: held + 1 })}\n`, 'utf8');
  return true;
}

/** The next step of the session's run, when the kit says it may be taken without a person. */
async function pendingStep(projectRoot: string, featureId: string) {
  const next = await computeNextAction({ projectRoot, featureId });
  if (!next.ok) return null;
  const decision = decideContinuation(next.value);
  if (decision.kind !== 'continue') return null;
  const journal = await readJournal(projectRoot, featureId);
  if (!journal.ok) return null;
  return {
    featureId,
    action: next.value,
    invocation: decision.nextInvocation,
    events: journal.value.length,
  };
}

function holdReason(step: NonNullable<Awaited<ReturnType<typeof pendingStep>>>): string {
  const { taskId, requiredAction } = step.action;
  const target = taskId ? ` ${taskId}` : '';
  return (
    `kit: ${step.featureId} is not finished (next: ${requiredAction}${target}). ` +
    `Do the work, then run \`${step.invocation}\`. Do not ask whether to continue. ` +
    'If something only a person can decide blocks you, say what it is and stop.'
  );
}

/** Why this stop should be held, or null to let it stand. */
export async function stopContinuationReason(
  profile: ProjectProfile,
  projectRoot: string,
  opts: StopContinuationOptions = {},
): Promise<string | null> {
  if (profile.stopGate?.continueRun === false) return null;
  const env = opts.env ?? process.env;
  const baseline = await readStopGateBaseline(projectRoot, env, opts.sessionId);
  if (baseline === null) return null;
  const featureId = (await readSessionRuns(projectRoot, baseline.sessionId, env)).at(-1);
  if (featureId === undefined) return null;
  const step = await pendingStep(projectRoot, featureId);
  if (step === null) return null;
  const state = path.join(kitStateRoot(projectRoot, env), 'state', 'stop-gate-continuations');
  const { action, events } = step;
  const key = [featureId, action.taskId, action.requiredAction, events].join('|');
  if (!(await mayHold(path.join(state, `${sha256(baseline.sessionId)}.json`), key))) return null;
  return holdReason(step);
}
