// packages/core/src/elicitation/clarification.ts
//
// The clarification gate (Discovery & Clarification). A feature is held until
// every BLOCKING question that applies to the project's stacks is answered
// (the answers live in docs/specifications/features/<ID>/ELICITATION.json).
// This module is the single authority: feature start, `kit next` and
// `kit elicit` all call clarificationStatus, so they cannot disagree.
//
// Fail closed for new features. A feature with no record has answered nothing,
// so it is gated. The only way out for a feature that predates the gate is a
// human exemption (CLARIFICATION-EXEMPT.json, written by `kit elicit <ID>
// --exempt --reason`). A record, once present, always governs, and an
// unreadable, foreign or malformed record or exemption refuses rather than
// passes. Only `source: "user"` answers clear a blocking question, except one
// the bank marks `draftable`, so no other hand-edited assumption opens the gate.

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
import { decidesItself } from '../approval/automatic.js';
import { parseProfileYaml } from '../project-profile/index.js';
import { assertSafeIdSegment } from '../workflows/tdd-run-store.js';
import { applicableQuestions, emptyRecord, gateStatus, type ElicitationRecord } from './engine.js';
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
  /** True while an applicable blocking question has no answer that clears it. */
  readonly blocked: boolean;
  /** The unanswered blocking questions, in question-bank order. */
  readonly missing: readonly Question[];
}

const NOT_GATED: ClarificationStatus = { enforced: false, blocked: false, missing: [] };

export function elicitationRecordPath(projectRoot: string, featureId: string): string {
  assertSafeIdSegment(featureId);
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
 * KIT-029: the feature's elicitation record for a writer to extend. An absent record is the empty record;
 * anything present that is not a valid record for this feature is an error, so no caller can mistake a
 * corrupt file for "nothing answered yet" and overwrite the answers it holds.
 */
export async function loadElicitationRecord(
  projectRoot: string,
  featureId: string,
): Promise<Result<ElicitationRecord>> {
  const raw = await readIfPresent(elicitationRecordPath(projectRoot, featureId));
  if (!raw.ok) return raw;
  if (raw.value === undefined) return { ok: true, value: emptyRecord(featureId) };
  return parseRecord(raw.value, featureId);
}

/**
 * The gate for one feature. A record, once present, governs. Without one the
 * feature is new and has answered nothing, so it is gated unless a human
 * exempted it. Returns an error (fail closed) whenever the record, exemption or
 * profile is present but cannot establish the answer.
 */
export async function clarificationStatus(
  projectRoot: string,
  featureId: string,
): Promise<Result<ClarificationStatus>> {
  const raw = await readIfPresent(elicitationRecordPath(projectRoot, featureId));
  if (!raw.ok) return raw;
  if (raw.value === undefined) return newFeatureStatus(projectRoot, featureId);
  const record = parseRecord(raw.value, featureId);
  if (!record.ok) return record;
  const applicable = await applicableFor(projectRoot, featureId);
  if (!applicable.ok) return applicable;
  return { ok: true, value: statusFor(applicable.value, record.value) };
}

/** A feature with no record has answered nothing: gated, unless a human exempted it. */
async function newFeatureStatus(projectRoot: string, featureId: string): Promise<Result<ClarificationStatus>> {
  const exempt = await isExempt(projectRoot, featureId);
  if (!exempt.ok) return exempt;
  if (exempt.value) return { ok: true, value: NOT_GATED };
  const applicable = await applicableFor(projectRoot, featureId);
  if (!applicable.ok) return applicable;
  return { ok: true, value: statusFor(applicable.value, emptyRecord(featureId)) };
}

/** The questions that apply to the project's stacks. With no profile no stack can be matched, so it fails closed. */
async function applicableFor(projectRoot: string, featureId: string): Promise<Result<Question[]>> {
  const profile = await readProfile(projectRoot);
  if (!profile.ok) return profile;
  if (profile.value === null) {
    return failure(
      `${featureId} cannot be checked: .ai-kit/project.yml is missing, so no stack can be ` +
        `matched to its questions; the gate fails closed`,
    );
  }
  return { ok: true, value: applicableQuestions(QUESTION_BANK, knownStacks(profile.value.stack)) };
}

function statusFor(applicable: readonly Question[], record: ElicitationRecord): ClarificationStatus {
  const gate = gateStatus(applicable, record);
  return {
    enforced: true,
    blocked: !gate.open,
    missing: applicable.filter((q) => gate.missingBlocking.includes(q.id)),
  };
}

/** Where a human's exemption for a feature that predates the gate is recorded. */
export function exemptionPath(projectRoot: string, featureId: string): string {
  assertSafeIdSegment(featureId);
  return path.join(projectRoot, 'docs', 'specifications', 'features', featureId, 'CLARIFICATION-EXEMPT.json');
}

/** Undefined when the file is absent; any other read failure is an error. */
async function readIfPresent(file: string): Promise<Result<string | undefined>> {
  try {
    return { ok: true, value: await fs.readFile(file, 'utf8') };
  } catch (err) {
    if (isNotFound(err)) return { ok: true, value: undefined };
    return failure(`cannot read ${file}: ${(err as Error).message}`);
  }
}

/**
 * Who recorded the exemption, when that counts: a person, or the kit on cited evidence while autonomous
 * mode still covers the repository (ADR-0062).
 */
function recordedBy(projectRoot: string, e: Record<string, unknown>): boolean {
  if (e['exemptedBy'] === 'human') return true;
  const basis = (e['authorization'] as { basis?: unknown } | undefined)?.basis;
  const cited = Array.isArray(basis) && basis.length > 0;
  return e['exemptedBy'] === 'automatic' && cited && decidesItself(projectRoot, 'elicit-exempt');
}

/** True only for a well-formed exemption with a reason, recorded by someone who may. Anything else refuses. */
async function isExempt(projectRoot: string, featureId: string): Promise<Result<boolean>> {
  const raw = await readIfPresent(exemptionPath(projectRoot, featureId));
  if (!raw.ok) return raw;
  if (raw.value === undefined) return { ok: true, value: false };
  let data: unknown;
  try {
    data = JSON.parse(raw.value);
  } catch {
    return failure(`exemption for ${featureId} is not valid JSON`);
  }
  const e = data as Record<string, unknown> | null;
  if (e === null || typeof e !== 'object' || e['schemaVersion'] !== 1 || e['featureId'] !== featureId) {
    return failure(`exemption for ${featureId} has the wrong schemaVersion or featureId`);
  }
  const reason = e['reason'];
  if (!recordedBy(projectRoot, e) || typeof reason !== 'string' || reason.trim().length < 5) {
    return failure(`exemption for ${featureId} was not recorded by a human with a reason`);
  }
  return { ok: true, value: true };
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
    nextTool: { name: 'kit_elicit', input: { featureId } },
    blockingQuestions: missing.map((q) => `${q.id}: ${q.prompt}`),
    advisoryLessons: [],
    constraints,
  };
}
