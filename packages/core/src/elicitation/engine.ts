// packages/core/src/elicitation/engine.ts
//
// Pure elicitation state: which questions apply, which are answered, and
// whether the gate for advancing the spec is open. Persistence lives in the CLI.
// Supports both v1 (bank-era, legacy) and v2 (agent-derived, evidence-gated) records.

import type { Question, QuestionStack } from './legacy-question-bank.js';
import { canonicalAnswer, optionsProblem } from './recommendation.js';
import type {
  ClarificationQuestion as V2Question,
} from '@agentic-sdlc-kit/contracts';

// Re-export for backward compat
export type AnswerSource = 'user' | 'assumption';

export interface Answer {
  questionId: string;
  value: string;
  source: AnswerSource;
  answeredAt: string;
  /** The host whose assistant passed the user's answer on (ADR-0060 Amendment 6). Absent when Kit got it from the user. */
  relayedBy?: string;
  /** Taken from the assistant's recommendation: picked for this question, or applied unasked. */
  fromRecommendation?: 'picked' | 'unasked';
}

export interface ElicitationRecord {
  schemaVersion: 1 | 2;
  featureId: string;
  answers: Answer[];
  // v2 fields (optional for v1 compat)
  proposal?: {
    proposedBy: { kind: 'agent' | 'human'; host?: string };
    proposedAt: string;
    questions: V2Question[];
    basis: string[];
  };
}

export type ElicitationError =
  | { kind: 'unknown-question'; questionId: string }
  | { kind: 'invalid-option'; questionId: string; allowed: readonly string[] }
  | { kind: 'empty-answer'; questionId: string }
  | { kind: 'assumption-not-allowed'; questionId: string }
  | { kind: 'answered-by-user'; questionId: string }
  | { kind: 'invalid-proposal'; reason: string };

export function emptyRecord(featureId: string): ElicitationRecord {
  return { schemaVersion: 1, featureId, answers: [] };
}

export function emptyRecordV2(featureId: string): ElicitationRecord {
  return {
    schemaVersion: 2,
    featureId,
    answers: [],
    proposal: {
      proposedBy: { kind: 'agent' },
      proposedAt: new Date().toISOString(),
      questions: [],
      basis: [],
    },
  };
}

const acceptsAssumption = (q: { blocking: boolean; draftable?: true } | V2Question): boolean => {
  if (!q.blocking) return true;
  if ('draftable' in q && (q as { draftable?: true }).draftable === true) return true;
  return false;
};

export function answeredByUser(record: ElicitationRecord, questionId: string): boolean {
  return record.answers.some((a) => a.questionId === questionId && a.source === 'user');
}

/** Get the questions from a v2 record's proposal, or empty for v1. */
export function recordQuestions(record: ElicitationRecord): (Question | V2Question)[] {
  if (record.schemaVersion === 2 && record.proposal) {
    return record.proposal.questions as (Question | V2Question)[];
  }
  return [];
}

/** Validates an answer against the question and returns the new record. */
export function recordAnswer(
  record: ElicitationRecord,
  questions: readonly (Question | V2Question)[],
  questionId: string,
  value: string,
  source: AnswerSource,
  now: Date,
  relayedBy?: string,
  fromRecommendation?: Answer['fromRecommendation'],
): { ok: true; record: ElicitationRecord } | { ok: false; error: ElicitationError } {
  const question = questions.find((q) => q.id === questionId);
  if (question === undefined) return { ok: false, error: { kind: 'unknown-question', questionId } };
  const trimmed = value.trim();
  if (trimmed === '') return { ok: false, error: { kind: 'empty-answer', questionId } };
  const canonical = canonicalAnswer(question, trimmed);
  if (canonical === null) {
    return { ok: false, error: { kind: 'invalid-option', questionId, allowed: question.options } };
  }
  if (source === 'assumption') {
    if (!acceptsAssumption(question)) return { ok: false, error: { kind: 'assumption-not-allowed', questionId } };
    if (answeredByUser(record, questionId)) return { ok: false, error: { kind: 'answered-by-user', questionId } };
  }
  const answer: Answer = {
    questionId,
    value: canonical,
    source,
    answeredAt: now.toISOString(),
    ...(relayedBy ? { relayedBy } : {}),
    ...(fromRecommendation ? { fromRecommendation } : {}),
  };
  const answers = record.answers.filter((a) => a.questionId !== questionId).concat(answer);
  return { ok: true, record: { ...record, answers } };
}

/** Applicable questions with no answer yet, blocking ones first. */
export function unanswered(
  applicable: readonly (Question | V2Question)[],
  record: ElicitationRecord,
): (Question | V2Question)[] {
  const answered = new Set(record.answers.map((a) => a.questionId));
  return applicable
    .filter((q) => !answered.has(q.id))
    .sort((a, b) => Number(b.blocking) - Number(a.blocking));
}

/** The gate: open only when the user, or a draft where one is allowed, answers every applicable blocking question. */
export function gateStatus(
  applicable: readonly (Question | V2Question)[],
  record: ElicitationRecord,
): { open: boolean; missingBlocking: string[] } {
  const drafted = new Set(record.answers.filter((a) => a.source === 'assumption').map((a) => a.questionId));
  const missingBlocking = applicable
    .filter((q) => q.blocking && !answeredByUser(record, q.id) && !((q as { draftable?: true }).draftable === true && drafted.has(q.id)))
    .map((q) => q.id);
  return { open: missingBlocking.length === 0, missingBlocking };
}

/** Applicable questions from the bank (v1 legacy). */
export function applicableQuestions(
  bank: readonly Question[],
  stacks: readonly QuestionStack[],
): Question[] {
  return bank.filter((q) => q.stacks === undefined || q.stacks.some((s) => stacks.includes(s)));
}

/** Validate a proposal: each question must have ≥1 evidence ref. */
export function validateProposal(questions: V2Question[]): { ok: true } | { ok: false; reason: string } {
  for (const q of questions) {
    if (!q.evidence || q.evidence.length === 0) {
      return { ok: false, reason: `Question '${q.id}' has no evidence refs` };
    }
    const problem = optionsProblem(q.id, q);
    if (problem !== null) return { ok: false, reason: problem };
  }
  const ids = new Set<string>();
  for (const q of questions) {
    if (ids.has(q.id)) return { ok: false, reason: `Duplicate question id '${q.id}'` };
    ids.add(q.id);
  }
  return { ok: true };
}
