// packages/core/src/workflows/tdd-run-store.ts
//
// Persistence for phase-driven feature runs (ADR-0018).
//
// The run state is the handoff boundary between workflow invocations:
// the agent writes tests and implementations between `kit feature`
// phase calls, so the evidence chain must survive process exits.
//
// State lives at .ai-kit/state/feature-runs/<featureId>.json and is
// written atomically (tmp file + rename), like all kit state.

import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import type { TddStepRecord } from '../tdd/cycle.js';
import { chainRecords } from '../tdd/record-chain.js';
import { verifyRunStateChains } from './run-state-integrity.js';
import {
  checkpointPathFor,
  readFeatureRunCheckpoint as readCheckpoint,
  writeFeatureRunCheckpoint,
  type FeatureRunCheckpoint,
} from './tdd-run-checkpoint.js';
import { kitStateRoot } from './state-root.js';

/**
 * v2 (ADR-0018 P1): step records carry task-targeted verification
 * metadata (command + failure classification). v1 files load lazily —
 * their records simply lack `verification` and are treated as
 * unclassified by the Red evidence gate (fail closed, no rewrite).
 */
export const FEATURE_RUN_SCHEMA_VERSION = 2 as const;

/** Schema versions this build can read; new saves always write the latest. */
const READABLE_SCHEMA_VERSIONS: readonly number[] = [1, FEATURE_RUN_SCHEMA_VERSION];

/** TDD phase of a single planned task within a feature run. */
export type TaskTddPhase = 'red' | 'green' | 'refactor' | 'baseline' | 'completed';

/** A human-approved exception to the Red requirement (SPEC §7.6). */
export interface RedException {
  readonly approvedBy: string;
  readonly reason: string;
  readonly recordedAt: string;
}

export interface TaskRunState {
  readonly taskId: string;
  phase: TaskTddPhase;
  records: TddStepRecord[];
  /**
   * SPEC §7.6: recorded, human-approved exceptions to the Red
   * requirement. The chain audit accepts green+refactor only when the
   * latest one exists; a qualifying red makes them inert. Appended, never
   * rewritten — the history is the audit trail.
   */
  redExceptions?: RedException[];
}

export interface FeatureRunState {
  readonly schemaVersion: typeof FEATURE_RUN_SCHEMA_VERSION;
  readonly featureId: string;
  readonly createdAt: string;
  updatedAt: string;
  tasks: Record<string, TaskRunState>;
  /**
   * Tail-truncation anchor (WF-05): seq + hash of the last journal event
   * appended during this run. `verifyJournal` compares it against the
   * journal's actual tail — a hash chain re-verifies after truncation
   * (the algorithm is public), but a mismatched anchor does not. Absent
   * on pre-WF-05 states and when journaling fails (observability must
   * never block the run); an absent anchor simply skips the check.
   */
  journalAnchor?: { seq: number; hash: string };
}

const RUN_DIR = 'state/feature-runs';

/**
 * The run's own task with this id. A plain `state.tasks[id]` also finds inherited keys: '__proto__'
 * returns Object.prototype, and writing a Red exception onto it waived the Red gate for every task.
 */
export function ownTask(state: FeatureRunState, taskId: string): TaskRunState | undefined {
  return Object.hasOwn(state.tasks, taskId) ? state.tasks[taskId] : undefined;
}

/** Feature ids become file names: keep them to safe identifier characters. */
const FEATURE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function validateFeatureId(featureId: string): Result<true> {
  if (!FEATURE_ID_PATTERN.test(featureId)) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Invalid feature id '${featureId}': expected letters, digits, '.', '_' or '-'`,
      ),
    };
  }
  return { ok: true, value: true };
}

/**
 * Refuse ids that would escape the directory they are joined into.
 * Deliberately narrower than validateFeatureId: every id that is a single
 * path segment stays valid, including ids with spaces.
 */
export function assertSafeIdSegment(id: string, label = 'feature id'): void {
  const hasSeparatorOrNul = id.includes('/') || id.includes('\\') || id.includes('\0');
  if (id === '' || id === '.' || id === '..' || hasSeparatorOrNul) {
    throw new Error(`Invalid ${label} ${JSON.stringify(id)}: must be a single non-empty path segment`);
  }
}

/** Readers list this directory, so they take it from here rather than from a placeholder feature path. */
export function featureRunsDir(projectRoot: string): string {
  return path.join(kitStateRoot(projectRoot), RUN_DIR);
}

export function featureRunPath(projectRoot: string, featureId: string): string {
  assertSafeIdSegment(featureId);
  return path.join(featureRunsDir(projectRoot), `${featureId}.json`);
}

export async function saveFeatureRunState(
  projectRoot: string,
  state: FeatureRunState,
): Promise<void> {
  const target = featureRunPath(projectRoot, state.featureId);
  await fs.mkdir(path.dirname(target), { recursive: true });
  // A v1 file loaded lazily and re-saved after a new phase attempt is
  // written in the current (v2) format; pre-existing v1 records are kept
  // verbatim and remain subject to the fail-closed Red gate.
  const normalized: FeatureRunState = { ...state, schemaVersion: FEATURE_RUN_SCHEMA_VERSION };
  // WF-01(a): hash-chain every task's records before writing, so the
  // authority surface (the state that decides phases) is tamper-evident.
  // Idempotent over already-chained histories.
  const tasks: Record<string, TaskRunState> = {};
  for (const [id, task] of Object.entries(normalized.tasks)) {
    tasks[id] = { ...task, records: chainRecords(task.records) };
  }
  const chained: FeatureRunState = { ...normalized, tasks };
  const tmp = `${target}.${process.pid}.${randomUUID()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(chained, null, 2) + '\n', 'utf8');
  await fs.rename(tmp, target);
  // SPEC §13.4: the checkpoint mirrors the exact state that landed.
  // Written after the authority file so a checkpoint never describes a
  // state the authoritative file does not contain.
  await writeFeatureRunCheckpoint(target, chained);
}

export async function loadFeatureRunState(
  projectRoot: string,
  featureId: string,
): Promise<Result<FeatureRunState>> {
  const target = featureRunPath(projectRoot, featureId);
  try {
    const raw = JSON.parse(await fs.readFile(target, 'utf8')) as FeatureRunState;
    if (
      !READABLE_SCHEMA_VERSIONS.includes(raw.schemaVersion) ||
      typeof raw.tasks !== 'object' ||
      raw.tasks === null
    ) {
      return {
        ok: false,
        error: Errors.contractInvalid(`Corrupted feature run state at ${target}`),
      };
    }
    // WF-01(a): every task whose records carry hashes must re-verify
    // its chain — the state is the AUTHORITY for phase decisions, so a
    // forged/spliced/reordered record list fails closed here, before
    // any gate reads it. A task with NO hashes at all is legacy
    // (pre-WF-01a) and loads as-is, like v1 records.
    const chains = verifyRunStateChains(raw, featureId, target);
    if (!chains.ok) return chains;
    return { ok: true, value: raw };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return {
        ok: false,
        error: Errors.contractInvalid(
          `No feature run state found for ${featureId} at ${target} — ` +
            `start one with \`kit feature ${featureId} start\``,
        ),
      };
    }
    return {
      ok: false,
      error: Errors.internal(`Corrupted feature run state at ${target}: ${(err as Error).message}`),
    };
  }
}

export type { FeatureRunCheckpoint } from './tdd-run-checkpoint.js';

export function featureRunCheckpointPath(projectRoot: string, featureId: string): string {
  return checkpointPathFor(featureRunPath(projectRoot, featureId));
}

export async function readFeatureRunCheckpoint(
  projectRoot: string,
  featureId: string,
): Promise<Result<FeatureRunCheckpoint>> {
  return readCheckpoint(featureRunPath(projectRoot, featureId), featureId);
}

export interface ControlPlaneDigests {
  readonly spec: string;
  readonly plan: string;
  readonly profile: string;
  runState: string;
}

function controlPlaneTargets(projectRoot: string, featureId: string): Record<keyof ControlPlaneDigests, string> {
  assertSafeIdSegment(featureId);
  return {
    spec: path.join(projectRoot, 'docs', 'specifications', 'features', featureId, 'SPEC.md'),
    plan: path.join(projectRoot, 'docs', 'plans', featureId, 'plan.json'),
    profile: path.join(projectRoot, '.ai-kit', 'project.yml'),
    runState: featureRunPath(projectRoot, featureId),
  };
}

async function digestControlFile(absPath: string, allowAbsent: boolean): Promise<Result<string>> {
  try {
    const stat = await fs.lstat(absPath);
    if (stat.isSymbolicLink()) {
      return { ok: false, error: Errors.verificationFailed(`Control-plane symlink refused: ${absPath}`) };
    }
    const data = await fs.readFile(absPath);
    return { ok: true, value: createHash('sha256').update(data).digest('hex') };
  } catch (err) {
    if (allowAbsent && (err as NodeJS.ErrnoException).code === 'ENOENT') {
      return { ok: true, value: 'ABSENT' };
    }
    return { ok: false, error: Errors.verificationFailed(`Control-plane read failed (${absPath}): ${(err as Error).message}`) };
  }
}

export async function captureRunStateDigest(projectRoot: string, featureId: string): Promise<Result<string>> {
  return digestControlFile(featureRunPath(projectRoot, featureId), false);
}

export async function captureControlPlaneDigests(
  projectRoot: string,
  featureId: string,
): Promise<Result<ControlPlaneDigests>> {
  const targets = controlPlaneTargets(projectRoot, featureId);
  const spec = await digestControlFile(targets.spec, false);
  if (!spec.ok) return spec;
  const plan = await digestControlFile(targets.plan, false);
  if (!plan.ok) return plan;
  const profile = await digestControlFile(targets.profile, true);
  if (!profile.ok) return profile;
  const runState = await digestControlFile(targets.runState, false);
  if (!runState.ok) return runState;
  return { ok: true, value: { spec: spec.value, plan: plan.value, profile: profile.value, runState: runState.value } };
}

export async function verifyControlPlaneDigests(
  projectRoot: string,
  featureId: string,
  expected: ControlPlaneDigests,
): Promise<Result<true>> {
  const actual = await captureControlPlaneDigests(projectRoot, featureId);
  if (!actual.ok) return actual;
  for (const key of ['spec', 'plan', 'profile', 'runState'] as const) {
    if (actual.value[key] !== expected[key]) {
      return {
        ok: false,
        error: Errors.verificationFailed(
          `Control-plane tampering detected: '${key}' changed outside Kit transitions`,
        ),
      };
    }
  }
  return { ok: true, value: true };
}
