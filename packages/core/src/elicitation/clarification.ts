// packages/core/src/elicitation/clarification.ts
//
// The clarification gate (Discovery & Clarification). A feature that has an
// elicitation record (docs/specifications/features/<ID>/ELICITATION.json) is
// held until every BLOCKING question that applies to the project's stacks has
// a user answer. This module is the single authority: feature start, `kit next`
// and `kit elicit` all call clarificationStatus, so they cannot disagree.
//
// Opt-in by record. A feature with no record is not gated, which keeps existing
// features on their current flow. Once a record exists the gate is fail-closed:
// an unreadable or foreign record, or a profile that cannot say which stacks
// apply, refuses rather than passes. Only `source: "user"` answers clear a
// blocking question, so a hand-edited assumption cannot open the gate.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  Errors,
  NEXT_ACTION_SCHEMA_VERSION,
  type NextAction,
  type NextActionConstraints,
  type ProjectProfile,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { parseProfileYaml } from '../project-profile/index.js';
import { applicableQuestions, gateStatus, type ElicitationRecord } from './engine.js';
import { QUESTION_BANK, type Question, type QuestionStack } from './question-bank.js';

/**
 * Stacks the question bank scopes questions to. Derived from the bank's own
 * data, so this generic module names no technology; the knowledge stays in
 * the question bank. A stack the bank cannot scope is not a known stack.
 */
export const QUESTION_STACKS: ReadonlySet<string> = new Set<string>(
  QUESTION_BANK.flatMap((q) => q.stacks ?? []),
);

export interface ClarificationStatus {
  /** True when the feature has an elicitation record, so the gate applies. */
  readonly enforced: boolean;
  /** True while an applicable blocking question has no user answer. */
  readonly blocked: boolean;
  /** The unanswered blocking questions, in question-bank order. */
  readonly missing: readonly Question[];
}

const NOT_GATED: ClarificationStatus = { enforced: false, blocked: false, missing: [] };

export function elicitationRecordPath(projectRoot: string, featureId: string): string {
  return path.join(projectRoot, 'docs', 'specifications', 'features', featureId, 'ELICITATION.json');
}

const failure = <T>(message: string): Result<T> => ({ ok: false, error: Errors.contractInvalid(message) });

function isNotFound(err: unknown): boolean {
  return (err as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';
}

/** Profile or null when the file is absent. Any other read or parse failure is an error. */
async function readProfile(projectRoot: string): Promise<Result<ProjectProfile | null>> {
  const file = path.join(projectRoot, '.ai-kit', 'project.yml');
  let yaml: string;
  try {
    yaml = await fs.readFile(file, 'utf8');
  } catch (err) {
    if (isNotFound(err)) return { ok: true, value: null };
    return failure(`cannot read ${file}: ${(err as Error).message}`);
  }
  const parsed = parseProfileYaml(yaml);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  return { ok: true, value: parsed.value };
}

/**
 * The profile's `stack` entries that the question bank knows. Entries it does
 * not know are ignored: a stack with no stack-scoped questions is not an error.
 * A project with no profile has no stack-scoped questions either.
 */
export async function readQuestionStacks(projectRoot: string): Promise<Result<QuestionStack[]>> {
  const profile = await readProfile(projectRoot);
  if (!profile.ok) return profile;
  if (profile.value === null) return { ok: true, value: [] };
  return { ok: true, value: knownStacks(profile.value.stack) };
}

function knownStacks(stack: readonly string[]): QuestionStack[] {
  return stack.filter((s): s is QuestionStack => QUESTION_STACKS.has(s));
}

type AnswerRecord = ElicitationRecord['answers'][number];

function isAnswer(value: unknown): value is AnswerRecord {
  if (typeof value !== 'object' || value === null) return false;
  const a = value as Record<string, unknown>;
  return (
    typeof a['questionId'] === 'string' &&
    typeof a['value'] === 'string' &&
    (a['source'] === 'user' || a['source'] === 'assumption') &&
    typeof a['answeredAt'] === 'string'
  );
}

/** Parses a record and checks it belongs to this feature. Anything else is refused. */
function parseRecord(raw: string, featureId: string): Result<ElicitationRecord> {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return failure(`elicitation record for ${featureId} is not valid JSON`);
  }
  const rec = data as Partial<ElicitationRecord> | null;
  if (rec === null || typeof rec !== 'object' || rec.schemaVersion !== 1 || rec.featureId !== featureId) {
    return failure(`elicitation record for ${featureId} has the wrong schemaVersion or featureId`);
  }
  if (!Array.isArray(rec.answers) || !rec.answers.every(isAnswer)) {
    return failure(`elicitation record for ${featureId} has malformed answers`);
  }
  return { ok: true, value: rec as ElicitationRecord };
}

/**
 * The gate for one feature. Returns ok with `enforced: false` when no record
 * exists. Returns an error (fail closed) whenever the record or profile is
 * present but cannot establish the answer.
 */
export async function clarificationStatus(
  projectRoot: string,
  featureId: string,
): Promise<Result<ClarificationStatus>> {
  const file = elicitationRecordPath(projectRoot, featureId);
  let raw: string;
  try {
    raw = await fs.readFile(file, 'utf8');
  } catch (err) {
    if (isNotFound(err)) return { ok: true, value: NOT_GATED };
    return failure(`cannot read ${file}: ${(err as Error).message}`);
  }
  const record = parseRecord(raw, featureId);
  if (!record.ok) return record;
  const profile = await readProfile(projectRoot);
  if (!profile.ok) return profile;
  if (profile.value === null) {
    return failure(
      `${featureId} has an elicitation record, but .ai-kit/project.yml is missing, so no ` +
        `stack can be matched to its questions; the gate fails closed`,
    );
  }
  const applicable = applicableQuestions(QUESTION_BANK, knownStacks(profile.value.stack));
  const gate = gateStatus(applicable, record.value);
  return {
    ok: true,
    value: {
      enforced: true,
      blocked: !gate.open,
      missing: applicable.filter((q) => gate.missingBlocking.includes(q.id)),
    },
  };
}

/** The `kit next` answer while a feature is held: one human action, nothing to implement. */
export function clarificationHoldAction(
  featureId: string,
  missing: readonly Question[],
  constraints: NextActionConstraints,
): NextAction {
  return {
    schemaVersion: NEXT_ACTION_SCHEMA_VERSION,
    featureId,
    status: 'blocked',
    requiredAction: 'human.clarification',
    verificationCommand: [],
    nextInvocation: `kit elicit ${featureId}`,
    blockingQuestions: missing.map((q) => `${q.id}: ${q.prompt}`),
    advisoryLessons: [],
    constraints,
  };
}
