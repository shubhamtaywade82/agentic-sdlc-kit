// packages/core/src/workflows/stop-continuation.ts
//
// Whether a stopping session should be held because it leaves the feature run it
// was working on unfinished (ADR-0066). The step comes from the kit's own next
// action. Every uncertainty answers "let it stop".

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { ProjectProfile } from '@agentic-sdlc-kit/contracts';
import { readStopGateBaseline } from '../verification/stop-gate/baseline.js';
import { sha256 } from '../verification/stop-gate/digest.js';
import { STOP_GATE_MAX_ATTEMPTS } from '../verification/stop-gate/types.js';
import { decideContinuation } from './continuation.js';
import { readJournal } from './journal.js';
import { computeNextAction } from './next-action/compute.js';
import { listFeatureRunStates } from './next-action/list.js';
import { kitStateRoot } from './state-root.js';

export interface StopContinuationOptions {
  readonly env?: NodeJS.ProcessEnv;
  /** The host's session id. Without one nothing is held. */
  readonly sessionId?: string;
}

interface TouchedRun {
  readonly featureId: string;
  readonly lastEventAt: number;
  readonly events: number;
}

/** The run whose journal moved most recently since the session started, if any. */
async function latestTouchedRun(projectRoot: string, since: number): Promise<TouchedRun | null> {
  let latest: TouchedRun | null = null;
  for (const { featureId } of await listFeatureRunStates(projectRoot)) {
    const journal = await readJournal(projectRoot, featureId);
    if (!journal.ok) continue;
    const lastEventAt = Math.max(0, ...journal.value.map((event) => Date.parse(event.ts) || 0));
    if (lastEventAt < since || lastEventAt <= (latest?.lastEventAt ?? 0)) continue;
    latest = { featureId, lastEventAt, events: journal.value.length };
  }
  return latest;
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
async function pendingStep(projectRoot: string, since: number) {
  const run = await latestTouchedRun(projectRoot, since);
  if (run === null) return null;
  const next = await computeNextAction({ projectRoot, featureId: run.featureId });
  if (!next.ok) return null;
  const decision = decideContinuation(next.value);
  if (decision.kind !== 'continue') return null;
  return { run, action: next.value, invocation: decision.nextInvocation };
}

function holdReason(step: NonNullable<Awaited<ReturnType<typeof pendingStep>>>): string {
  const { taskId, requiredAction } = step.action;
  const target = taskId ? ` ${taskId}` : '';
  return (
    `kit: ${step.run.featureId} is not finished (next: ${requiredAction}${target}). ` +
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
  const step = await pendingStep(projectRoot, Date.parse(baseline.at));
  if (step === null) return null;
  const state = path.join(kitStateRoot(projectRoot, env), 'state', 'stop-gate-continuations');
  const { run, action } = step;
  const key = [run.featureId, action.taskId, action.requiredAction, run.events].join('|');
  if (!(await mayHold(path.join(state, `${sha256(baseline.sessionId)}.json`), key))) return null;
  return holdReason(step);
}
