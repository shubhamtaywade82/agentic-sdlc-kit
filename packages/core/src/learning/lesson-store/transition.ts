// packages/core/src/learning/lesson-store/transition.ts
//
// The ONLY status change: trail-first, journaled, and recorded under the actor who
// made it. An agent may activate and reject; only a human may encode. The decision is
// appended to decisions.jsonl, then the file is rewritten, then the transition
// is journaled. A journal failure after the write reports "not audited", exactly
// like the graduation store. Every refusal before step 1 leaves nothing changed.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  Errors,
  ProtectedLessonSchema,
  err,
  ok,
  type LessonDecision,
  type LessonStatus,
  type ProtectedLesson,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { automaticRefusal, decidesItself } from '../../approval/automatic.js';
import { appendJournalEvent } from '../../workflows/journal.js';
import { rewriteField } from './front-matter.js';
import { loadLessons, type LoadedLessons } from './load.js';
import { decisionsPath } from './paths.js';

/** The journal chain that records lesson transitions (one per repository). */
export const LESSON_JOURNAL_CHAIN = 'protected-lessons';

export interface TransitionInput {
  readonly id: string;
  readonly to: LessonStatus;
  /** The DECLARED actor (ADR-0021). */
  readonly actor: { kind: 'human' } | { kind: 'agent'; host: string } | { kind: 'kit' };
  readonly by: string;
  readonly encodedRef?: string;
  readonly reason?: string;
  readonly now?: Date;
  /** Recorded in the journal. Required, and checked again, when the actor is the kit. */
  readonly authorization?: object;
}

const ALLOWED: Record<string, ReadonlyArray<LessonStatus>> = {
  active: ['proposed'],
  encoded: ['active'],
  rejected: ['proposed', 'active'],
};

/** An activation can be undone with `kit lesson reject`, and a rejection only takes guidance away (ADR-0060 Amendment 4). */
const AGENT_TARGETS: ReadonlyArray<LessonStatus> = ['active', 'rejected'];

function mayTransition({ actor, to }: TransitionInput): boolean {
  return actor.kind === 'human' || (actor.kind === 'agent' && AGENT_TARGETS.includes(to));
}

/** Refusals that need no I/O: only an actor who may make this transition, and only to a known target. */
function preflight(input: TransitionInput, covered: boolean): Result<ReadonlyArray<LessonStatus>> {
  if (!covered && !mayTransition(input)) {
    return err(
      Errors.contractInvalid(`HUMAN_ONLY: moving a lesson to '${input.to}' is a human decision (ADR-0038); the invocation is not declared as a human`, {
        id: input.id,
        to: input.to,
      }),
    );
  }
  const allowedFrom = ALLOWED[input.to];
  if (allowedFrom === undefined) {
    return err(Errors.contractInvalid(`'${input.to}' is not a transition target`, { id: input.id }));
  }
  return ok(allowedFrom);
}

/** The lesson's current status must be one the target allows, and an encoding must name its artifact. */
function checkMove(input: TransitionInput, lesson: ProtectedLesson, allowedFrom: ReadonlyArray<LessonStatus>): Result<true> {
  if (!allowedFrom.includes(lesson.status)) {
    return err(
      Errors.contractInvalid(`lesson is '${lesson.status}'; ${input.to} needs ${allowedFrom.join(' or ')}`, { id: input.id }),
    );
  }
  if (input.to === 'encoded' && (input.encodedRef ?? '').length === 0) {
    return err(Errors.contractInvalid('encoding a lesson needs --ref <the artifact that now carries it>', { id: input.id }));
  }
  return ok(true);
}

/** Step 1: the decision goes to the trail first. It is the proof; the file is the claim. */
async function appendDecision(projectRoot: string, env: NodeJS.ProcessEnv, decision: LessonDecision): Promise<Result<true>> {
  try {
    await fs.mkdir(path.dirname(decisionsPath(projectRoot, env)), { recursive: true });
    await fs.appendFile(decisionsPath(projectRoot, env), `${JSON.stringify(decision)}\n`, 'utf8');
  } catch (cause) {
    return err(Errors.internal('cannot append to the decisions trail; nothing was changed', { id: decision.id }, cause));
  }
  return ok(true);
}

/** The lesson file with the transition's fields rewritten, in their fixed order. */
function transitionedText(text: string, input: TransitionInput, now: string): string {
  let updated = rewriteField(text, 'status', input.to);
  updated = rewriteField(updated, 'decidedBy', input.by);
  updated = rewriteField(updated, 'decidedAt', now);
  if (input.to === 'encoded' && input.encodedRef !== undefined) {
    updated = rewriteField(updated, 'encodedRef', input.encodedRef);
  }
  if (input.to === 'rejected' && input.reason !== undefined) {
    updated = rewriteField(updated, 'rejectReason', input.reason);
  }
  return updated;
}

/** Step 2: rewrite the lesson file. A failure here leaves the decision recorded and the claim stale, reported for a re-run. */
async function rewriteLessonFile(file: string, input: TransitionInput, now: string): Promise<Result<true>> {
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (cause) {
    return err(Errors.internal('the decision is recorded but the lesson file is unreadable; re-run after fixing it', { id: input.id }, cause));
  }
  const updated = transitionedText(text, input, now);
  try {
    await fs.writeFile(file, updated, 'utf8');
  } catch (cause) {
    return err(Errors.internal('the decision is recorded but the lesson file was not rewritten; re-run after fixing it', { id: input.id }, cause));
  }
  return ok(true);
}

function auditKind(to: LessonStatus): 'lesson.activated' | 'lesson.encoded' | 'lesson.rejected' {
  return to === 'active' ? 'lesson.activated' : to === 'encoded' ? 'lesson.encoded' : 'lesson.rejected';
}

/** Step 3: journal the transition. A failure here does not undo the change, and is reported as not audited. */
async function journalTransition(projectRoot: string, input: TransitionInput, lesson: ProtectedLesson): Promise<Result<true>> {
  const journaled = await appendJournalEvent(projectRoot, {
    featureId: LESSON_JOURNAL_CHAIN,
    kind: auditKind(input.to),
    actor: input.actor,
    payload: {
      lessonId: input.id,
      from: lesson.status,
      to: input.to,
      by: input.by,
      ...(input.encodedRef !== undefined ? { encodedRef: input.encodedRef } : {}),
      ...(input.reason !== undefined ? { reason: input.reason } : {}),
      ...(input.authorization !== undefined ? { authorization: input.authorization } : {}),
    },
  });
  if (!journaled.ok) {
    return err(Errors.internal(`${input.id} moved to ${input.to} but the transition is not journaled: ${journaled.error.message}`, { id: input.id }));
  }
  return ok(true);
}

/** The lesson as it reads after the transition. */
function settledLesson(lesson: ProtectedLesson, input: TransitionInput, now: string): ProtectedLesson {
  return ProtectedLessonSchema.parse({
    ...lesson,
    status: input.to,
    decidedBy: input.by,
    decidedAt: now,
    ...(input.to === 'encoded' && input.encodedRef !== undefined ? { encodedRef: input.encodedRef } : {}),
    ...(input.to === 'rejected' && input.reason !== undefined ? { rejectReason: input.reason } : {}),
  });
}

/** The loaded lesson and its file path, or a refusal when the id is unknown. */
function locate(loaded: LoadedLessons, id: string): Result<{ lesson: ProtectedLesson; file: string }> {
  const lesson = loaded.lessons.find((l) => l.id === id);
  const file = loaded.paths.get(id);
  if (lesson === undefined || file === undefined) {
    return err(Errors.contractInvalid('no lesson has that id', { id }));
  }
  return ok({ lesson, file });
}

export async function transitionLesson(
  projectRoot: string,
  input: TransitionInput,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Result<ProtectedLesson>> {
  const covered = input.actor.kind === 'kit' && input.to === 'encoded' && decidesItself(projectRoot, 'lesson:encode');
  const pre = preflight(input, covered);
  if (!pre.ok) return pre;
  if (covered) {
    const unsupported = await automaticRefusal(projectRoot, 'lesson:encode', input.authorization);
    if (unsupported) return unsupported;
  }
  const loaded = await loadLessons(projectRoot, env);
  if (!loaded.ok) return loaded;
  const found = locate(loaded.value, input.id);
  if (!found.ok) return found;
  const { lesson, file } = found.value;
  const move = checkMove(input, lesson, pre.value);
  if (!move.ok) return move;
  const now = (input.now ?? new Date()).toISOString();
  const trail = await appendDecision(projectRoot, env, { id: input.id, status: input.to, by: input.actor.kind, at: now });
  if (!trail.ok) return trail;
  const rewritten = await rewriteLessonFile(file, input, now);
  if (!rewritten.ok) return rewritten;
  const journaled = await journalTransition(projectRoot, input, lesson);
  if (!journaled.ok) return journaled;
  return ok(settledLesson(lesson, input, now));
}
