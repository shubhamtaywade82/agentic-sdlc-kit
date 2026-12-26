// packages/core/src/workflows/feature-workflow/start.ts
//
// Starts a feature run: clarification gate, plan and spec load, criteria lock and control pins,
// then the initial persisted state and the run-start journal events.

import { promises as fs } from 'node:fs';
import { Errors, type JournalActor, type Result } from '@agentic-sdlc-kit/contracts';
import { clarificationStatus } from '../../elicitation/clarification.js';
import { ensureControlPins } from '../../planning/control-pins.js';
import type { TaskTddPhase } from '../tdd-run-store.js';
import type { StoryKind } from '@agentic-sdlc-kit/contracts';
import { initialPhaseFor } from '../workflow-policy/index.js';
import { ensureCriteriaLock } from '../../planning/criteria-lock.js';
import {
  FEATURE_RUN_SCHEMA_VERSION,
  featureRunPath,
  loadFeatureRunState,
  saveFeatureRunState,
  validateFeatureId,
  type FeatureRunState,
} from '../tdd-run-store.js';
import { journal, loadFeatureContext } from './context.js';
import type { FeatureWorkflowOptions } from './types.js';

/**
 * Clarification gate (Discovery & Clarification): a gated feature cannot start while a blocking
 * question that applies to its stacks has no user answer. Checked before the plan is read, so the
 * refusal names the human decision rather than a downstream symptom.
 */
async function clarificationRefusal(opts: FeatureWorkflowOptions): Promise<Result<never> | null> {
  const clarification = await clarificationStatus(opts.projectRoot, opts.featureId);
  if (!clarification.ok) return { ok: false, error: clarification.error };
  if (!clarification.value.blocked) return null;
  const open = clarification.value.missing.map((q) => q.id).join(', ');
  return {
    ok: false,
    error: Errors.verificationFailed(
      `Clarification gate refused start for ${opts.featureId}: ${clarification.value.missing.length} ` +
        `blocking question(s) unanswered (${open}). Call the Kit tool \`kit_elicit\`, which asks the user ` +
        `in this session, or run \`kit elicit ${opts.featureId}\`. A feature that predates the gate can be ` +
        `exempted by the user: \`kit_elicit_exempt\`.`,
    ),
  };
}

/**
 * A run that already exists is never silently replaced: starting over would discard evidence. A
 * state file that exists but cannot be parsed is returned as the refusal, never overwritten.
 */
async function existingRunRefusal(opts: FeatureWorkflowOptions): Promise<Result<never> | null> {
  const existing = await loadFeatureRunState(opts.projectRoot, opts.featureId);
  if (existing.ok) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Feature run for ${opts.featureId} already exists — continue with ` +
          `\`kit feature ${opts.featureId} status\` (starting over would discard evidence)`,
      ),
    };
  }
  const hasCorruptFile = await fs
    .access(featureRunPath(opts.projectRoot, opts.featureId))
    .then(() => true, () => false);
  return hasCorruptFile ? existing : null;
}

function initialRunState(
  featureId: string,
  executionOrder: readonly string[],
  initialPhase: TaskTddPhase = 'red',
): FeatureRunState {
  const now = new Date().toISOString();
  const state: FeatureRunState = {
    schemaVersion: FEATURE_RUN_SCHEMA_VERSION,
    featureId,
    createdAt: now,
    updatedAt: now,
    tasks: {},
  };
  for (const taskId of executionOrder) {
    state.tasks[taskId] = { taskId, phase: initialPhase, records: [] };
  }
  return state;
}

async function journalRunStarted(
  opts: FeatureWorkflowOptions,
  actor: JournalActor,
  executionOrder: readonly string[],
): Promise<void> {
  await journal(opts.projectRoot, {
    featureId: opts.featureId,
    kind: 'workflow.started',
    actor,
    payload: {
      taskCount: executionOrder.length,
      executionOrder: [...executionOrder],
    },
  });
}

/**
 * The lock's own hash goes on the record the moment grooming creates it: the phase gates refuse a
 * lock whose hash the journal never saw (an unjournaled lock is exactly the rewrite only
 * `kit accept-changes` may perform).
 */
async function journalCriteriaLocked(
  opts: FeatureWorkflowOptions,
  actor: JournalActor,
  lock: {
    readonly lockHash: string;
    readonly entries: readonly { readonly criteria: readonly unknown[] }[];
  },
): Promise<void> {
  await journal(opts.projectRoot, {
    featureId: opts.featureId,
    kind: 'criteria.locked',
    actor,
    payload: {
      lockHash: lock.lockHash,
      taskCount: lock.entries.length,
      criteriaCount: lock.entries.reduce((sum, e) => sum + e.criteria.length, 0),
    },
  });
}

export async function startFeatureRun(opts: FeatureWorkflowOptions): Promise<Result<FeatureRunState>> {
  const idCheck = validateFeatureId(opts.featureId);
  if (!idCheck.ok) return idCheck;

  const clarification = await clarificationRefusal(opts);
  if (clarification) return clarification;

  const ctxRes = await loadFeatureContext(opts);
  if (!ctxRes.ok) return ctxRes;

  const existing = await existingRunRefusal(opts);
  if (existing) return existing;

  // Grooming (PORT-1, ADR-0033): lock the plan's acceptance criteria before any evidence exists.
  // A pre-existing lock is honored (idempotent start) only when it matches the plan AND the journal.
  // Control pins (B-01): the plan, spec and profile are pinned by the journal at run start.
  const actor = opts.actor ?? { kind: 'human' };
  const lockRes = await ensureCriteriaLock(opts.projectRoot, opts.featureId, ctxRes.value.plan, actor);
  if (!lockRes.ok) return lockRes;
  const pinRes = await ensureControlPins(opts.projectRoot, opts.featureId, actor);
  if (!pinRes.ok) return pinRes;

  const { executionOrder, plan } = ctxRes.value;
  const initialPhase = initialPhaseFor((plan as { storyKind?: StoryKind }).storyKind) as TaskTddPhase;
  const state = initialRunState(opts.featureId, executionOrder, initialPhase);
  await saveFeatureRunState(opts.projectRoot, state);
  await journalRunStarted(opts, actor, executionOrder);
  // `created: false` means the journal already carries the lock's hash.
  if (lockRes.value.created) await journalCriteriaLocked(opts, actor, lockRes.value.lock);
  return { ok: true, value: state };
}
