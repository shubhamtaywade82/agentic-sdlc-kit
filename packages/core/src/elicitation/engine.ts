// packages/core/src/elicitation/engine.ts
//
// Pure elicitation state: which questions apply, which are answered, and
// whether the gate for advancing the spec is open. Persistence lives in the CLI.

import type { Question, QuestionStack } from './question-bank.js';

export type AnswerSource = 'user' | 'assumption';

export interface Answer {
  questionId: string;
  value: string;
  source: AnswerSource;
  answeredAt: string;
  /** The host whose assistant passed the user's answer on (ADR-0060 Amendment 6). Absent when Kit got it from the user. */
  relayedBy?: string;
}

export interface ElicitationRecord {
  schemaVersion: 1;
  featureId: string;
  answers: Answer[];
}

export type ElicitationError =
  | { kind: 'unknown-question'; questionId: string }
  | { kind: 'invalid-option'; questionId: string; allowed: readonly string[] }
  | { kind: 'empty-answer'; questionId: string }
  | { kind: 'assumption-not-allowed'; questionId: string }
  | { kind: 'answered-by-user'; questionId: string };

export function applicableQuestions(
  bank: readonly Question[],
  stacks: readonly QuestionStack[],
): Question[] {
  return bank.filter((q) => q.stacks === undefined || q.stacks.some((s) => stacks.includes(s)));
}

export function emptyRecord(featureId: string): ElicitationRecord {
  return { schemaVersion: 1, featureId, answers: [] };
}

const acceptsAssumption = (q: Question): boolean => !q.blocking || q.draftable === true;

export function answeredByUser(record: ElicitationRecord, questionId: string): boolean {
  return record.answers.some((a) => a.questionId === questionId && a.source === 'user');
}

/** Validates an answer against the question and returns the new record. */
export function recordAnswer(
  record: ElicitationRecord,
  bank: readonly Question[],
  questionId: string,
  value: string,
  source: AnswerSource,
  now: Date,
  relayedBy?: string,
): { ok: true; record: ElicitationRecord } | { ok: false; error: ElicitationError } {
  const question = bank.find((q) => q.id === questionId);
  if (question === undefined) return { ok: false, error: { kind: 'unknown-question', questionId } };
  const trimmed = value.trim();
  if (trimmed === '') return { ok: false, error: { kind: 'empty-answer', questionId } };
  if (question.options.length > 0 && !question.options.includes(trimmed)) {
    return { ok: false, error: { kind: 'invalid-option', questionId, allowed: question.options } };
  }
  if (source === 'assumption') {
    if (!acceptsAssumption(question)) return { ok: false, error: { kind: 'assumption-not-allowed', questionId } };
    if (answeredByUser(record, questionId)) return { ok: false, error: { kind: 'answered-by-user', questionId } };
  }
  const answer: Answer = { questionId, value: trimmed, source, answeredAt: now.toISOString(), ...(relayedBy ? { relayedBy } : {}) };
  const answers = record.answers.filter((a) => a.questionId !== questionId).concat(answer);
  return { ok: true, record: { ...record, answers } };
}

/** Applicable questions with no answer yet, blocking ones first. */
export function unanswered(
  applicable: readonly Question[],
  record: ElicitationRecord,
): Question[] {
  const answered = new Set(record.answers.map((a) => a.questionId));
  return applicable
    .filter((q) => !answered.has(q.id))
    .sort((a, b) => Number(b.blocking) - Number(a.blocking));
}

/** The gate: open only when the user, or a draft where one is allowed, answers every applicable blocking question. */
export function gateStatus(
  applicable: readonly Question[],
  record: ElicitationRecord,
): { open: boolean; missingBlocking: string[] } {
  const drafted = new Set(record.answers.filter((a) => a.source === 'assumption').map((a) => a.questionId));
  const missingBlocking = applicable
    .filter((q) => q.blocking && !answeredByUser(record, q.id) && !(q.draftable === true && drafted.has(q.id)))
    .map((q) => q.id);
  return { open: missingBlocking.length === 0, missingBlocking };
}
