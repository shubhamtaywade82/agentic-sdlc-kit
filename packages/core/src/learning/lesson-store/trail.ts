// packages/core/src/learning/lesson-store/trail.ts
//
// The append-only decisions trail (decisions.jsonl). A trail line is a claim.
// Injection trusts it only when the protected-lessons journal records the same
// human transition: a file that says 'active' without that proof is forged.

import { promises as fs } from 'node:fs';
import {
  Errors,
  LessonDecisionSchema,
  err,
  ok,
  type JournalEvent,
  type LessonDecision,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { journalPath, readJournal, verifyJournal } from '../../workflows/journal.js';
import { decisionsPath } from './paths.js';
import { LESSON_JOURNAL_CHAIN } from './transition.js';

const TRANSITION_KINDS = new Set(['lesson.activated', 'lesson.encoded', 'lesson.rejected']);

export async function readDecisions(
  projectRoot: string,
  env: NodeJS.ProcessEnv,
): Promise<Result<LessonDecision[]>> {
  let text: string;
  try {
    text = await fs.readFile(decisionsPath(projectRoot, env), 'utf8');
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return ok([]);
    return err(Errors.internal('cannot read the lesson decisions trail', {}, cause));
  }
  const out: LessonDecision[] = [];
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    let json: unknown;
    try {
      json = JSON.parse(line);
    } catch {
      return err(Errors.contractInvalid('the lesson decisions trail has a line that is not JSON', {}));
    }
    const parsed = LessonDecisionSchema.safeParse(json);
    if (!parsed.success) {
      return err(Errors.contractInvalid('the lesson decisions trail has an invalid line', {}));
    }
    out.push(parsed.data);
  }
  return ok(out);
}

/** The latest decision per lesson id. */
export async function latestDecisions(
  projectRoot: string,
  env: NodeJS.ProcessEnv,
): Promise<Result<Map<string, LessonDecision>>> {
  const res = await readDecisions(projectRoot, env);
  if (!res.ok) return res;
  const map = new Map<string, LessonDecision>();
  for (const d of res.value) map.set(d.id, d); // later lines win
  return ok(map);
}

/** True when the trail's latest decision for the lesson is a human 'active': the only proof a file's 'active' status honours. */
export function hasHumanActivation(trail: ReadonlyMap<string, LessonDecision>, id: string): boolean {
  const decision = trail.get(id);
  return decision !== undefined && decision.status === 'active' && decision.by === 'human';
}

/** Trail decisions that a verified human journal event still corroborates. */
export async function verifiedDecisions(
  projectRoot: string,
  env: NodeJS.ProcessEnv,
): Promise<Result<Map<string, LessonDecision>>> {
  const decisions = await latestDecisions(projectRoot, env);
  if (!decisions.ok) return decisions;
  const events = await verifiedLessonEvents(projectRoot);
  if (!events.ok) return events;
  return ok(decisionsProvenByJournal(decisions.value, events.value));
}

async function verifiedLessonEvents(projectRoot: string): Promise<Result<JournalEvent[]>> {
  const present = await lessonJournalPresent(projectRoot);
  if (!present.ok) return present;
  if (!present.value) return ok([]);
  const verified = await verifyJournal(projectRoot, LESSON_JOURNAL_CHAIN);
  if (!verified.ok) return verified;
  if (verified.value.anchor !== 'match') {
    return err(Errors.contractInvalid('the protected-lessons journal has no matching tail anchor', {}));
  }
  return readJournal(projectRoot, LESSON_JOURNAL_CHAIN);
}

async function lessonJournalPresent(projectRoot: string): Promise<Result<boolean>> {
  try {
    await fs.access(journalPath(projectRoot, LESSON_JOURNAL_CHAIN));
    return ok(true);
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return ok(false);
    return err(Errors.internal('cannot access the protected-lessons journal', {}, cause));
  }
}

function decisionsProvenByJournal(
  decisions: Map<string, LessonDecision>,
  events: readonly JournalEvent[],
): Map<string, LessonDecision> {
  const proof = journalProof(events);
  return new Map([...decisions].filter(([id, decision]) => decisionProven(decision, proof.get(id))));
}

function journalProof(events: readonly JournalEvent[]): Map<string, { status: string; actor: string }> {
  const proof = new Map<string, { status: string; actor: string }>();
  for (const event of events) {
    const entry = transitionProof(event);
    if (entry !== undefined) proof.set(entry.id, entry.proof);
  }
  return proof;
}

function transitionProof(event: JournalEvent): { id: string; proof: { status: string; actor: string } } | undefined {
  if (!TRANSITION_KINDS.has(event.kind)) return undefined;
  const id = event.payload['lessonId'];
  const status = event.payload['to'];
  if (typeof id !== 'string' || typeof status !== 'string') return undefined;
  return { id, proof: { status, actor: event.actor.kind } };
}

function decisionProven(decision: LessonDecision, proof: { status: string; actor: string } | undefined): boolean {
  return decision.by === 'human' && proof?.actor === 'human' && proof.status === decision.status;
}
