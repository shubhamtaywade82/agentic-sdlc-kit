// What one clarification question offers, as a form and as the assistant's own question, and how the
// user's pick is read back (ADR-0060 Amendment 8). A multiple choice is a box per option in a form, which
// every host that shows forms can draw.

import {
  canonicalAnswer,
  escapeControls,
  isRiskQuestion,
  RECOMMENDATION_CHOICES,
  recordAnswer,
  shellLine,
  USE_FOR_FEATURE,
  USE_FOR_SESSION,
  type ElicitationRecord,
  type InteractionQuestion,
} from '@agentic-sdlc-kit/core';
import type { ElicitField } from './elicitation-bridge.js';

export interface Askable {
  readonly id: string;
  readonly prompt: string;
  readonly options: readonly string[];
  readonly multiSelect?: boolean;
  readonly proposedAnswer?: string;
  readonly riskTags?: readonly string[];
}

export type Recommendations = Readonly<Record<string, string>>;

/**
 * The features whose remaining questions take the recommendation unasked, by feature id or
 * `EVERY_FEATURE`, with who passed that choice on. Kept in the MCP session only: a file in the project
 * could otherwise switch questions off.
 */
export type Unasked = Map<string, { readonly relayedBy?: string }>;
export const EVERY_FEATURE = '*';

/** What the assistant would pick, as it gave it for this call or in its proposal. Shown to the user. */
export function suggested(question: Askable, recommendations: Recommendations): string | undefined {
  const given = Object.hasOwn(recommendations, question.id) ? recommendations[question.id] : question.proposedAnswer;
  // A proposal arrives unparsed, so what it calls an answer may be anything.
  return typeof given === 'string' ? given : undefined;
}

/** The recommendation as an answer that can be recorded, or null. Only then can the user pick it. */
export function recommendationFor(question: Askable, recommendations: Recommendations): string | null {
  const given = suggested(question, recommendations);
  return given === undefined ? null : canonicalAnswer(question, given);
}

const isMultiple = (q: Askable): boolean => q.multiSelect === true && q.options.length > 0;

/** The form fields of one question. `text` labels the field that holds its answer. */
export function choiceFields(
  q: Askable,
  text: { readonly title: string; readonly description?: string },
  recommendation: string | null,
): Record<string, ElicitField> {
  const shortcuts = recommendation === null ? [] : [...RECOMMENDATION_CHOICES];
  if (isMultiple(q)) {
    const box = (title: string): ElicitField => ({ type: 'boolean', title, description: q.prompt });
    return Object.fromEntries([
      ...q.options.map((option, i) => [`${q.id}__${i}`, box(option)] as const),
      ...shortcuts.map((choice, i) => [`${q.id}__r${i}`, box(choice)] as const),
    ]);
  }
  const answer = { type: 'string' as const, ...text };
  if (q.options.length > 0) return { [q.id]: { ...answer, enum: [...q.options, ...shortcuts] } };
  if (shortcuts.length === 0) return { [q.id]: answer };
  return { [q.id]: answer, [`${q.id}__r`]: { type: 'string', title: 'Or', enum: shortcuts } };
}

/** The fields a form must not send back empty. Boxes and an either-or pair cannot say so in a schema. */
export function requiredFields(q: Askable, recommendation: string | null): string[] {
  if (isMultiple(q)) return [];
  return q.options.length === 0 && recommendation !== null ? [] : [q.id];
}

/** The same question for an assistant to ask with its own question tool. */
export function choiceQuestion(
  q: Askable,
  why: string,
  required: boolean,
  recommendation: string | null,
): InteractionQuestion {
  const shortcuts = recommendation === null ? [] : RECOMMENDATION_CHOICES;
  return {
    id: q.id,
    prompt: q.prompt,
    why,
    options: [...q.options, ...shortcuts],
    required,
    ...(isMultiple(q) ? { multiSelect: true } : {}),
    ...(q.options.length === 0 && shortcuts.length > 0 ? { freeText: true } : {}),
  };
}

/** Everything the user ticked or typed for one question, from a form or from a relayed answer. */
function pickedValues(q: Askable, content: Record<string, unknown>): string[] {
  const direct = content[q.id];
  const values: unknown[] = Array.isArray(direct) ? [...(direct as unknown[])] : [direct];
  const ticked = (field: string): boolean => content[field] === true;
  values.push(...q.options.filter((_, i) => ticked(`${q.id}__${i}`)));
  values.push(...RECOMMENDATION_CHOICES.filter((_, i) => ticked(`${q.id}__r${i}`)));
  values.push(content[`${q.id}__r`]);
  return values
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.trim())
    .filter((value) => value !== '');
}

export type Picked =
  | { readonly kind: 'none' }
  | { readonly kind: 'error'; readonly error: string }
  | {
      readonly kind: 'answer';
      readonly value: string;
      readonly fromRecommendation?: 'picked';
      readonly unaskedFor?: 'feature' | 'session';
    };

export function readPick(q: Askable, content: Record<string, unknown>, recommendation: string | null): Picked {
  const picked = pickedValues(q, content);
  if (picked.length === 0) return { kind: 'none' };
  const shortcut = picked.find((value) => RECOMMENDATION_CHOICES.includes(value));
  if (shortcut === undefined) return { kind: 'answer', value: picked.join(',') };
  if (recommendation === null) return { kind: 'error', error: `'${q.id}' has no recommendation to continue with` };
  if (picked.length > 1) {
    return { kind: 'error', error: `'${q.id}': give your own answer or take the recommendation, not both` };
  }
  const unaskedFor = shortcut === USE_FOR_FEATURE ? 'feature' : shortcut === USE_FOR_SESSION ? 'session' : undefined;
  return {
    kind: 'answer',
    value: recommendation,
    fromRecommendation: 'picked',
    ...(unaskedFor === undefined ? {} : { unaskedFor }),
  };
}

/**
 * The record with the recommendation for every question here that has one and is not a risk question.
 * Unchanged when there is none.
 */
export function applyUnasked(
  record: ElicitationRecord,
  bank: Parameters<typeof recordAnswer>[1],
  questions: readonly Askable[],
  recommendations: Recommendations,
  relayedBy: string | undefined,
): ElicitationRecord {
  let current = record;
  for (const q of questions) {
    const value = recommendationFor(q, recommendations);
    if (value === null || isRiskQuestion(q)) continue;
    const res = recordAnswer(current, bank, q.id, value, 'user', new Date(), relayedBy, 'unasked');
    if (res.ok) current = res.record;
  }
  return current;
}

/** Tells the user what was answered without asking them, and how to change it. */
export function unaskedNotice(record: ElicitationRecord): string | null {
  const used = record.answers.filter((answer) => answer.fromRecommendation === 'unasked');
  const first = used[0];
  if (first === undefined) return null;
  const list = used.map((answer) => `${answer.questionId} = ${escapeControls(answer.value)}`).join('; ');
  const change = shellLine(['kit', 'elicit', record.featureId, '--answer', `${first.questionId}=${first.value}`]);
  return (
    `You chose not to be asked again, so Kit used the assistant's recommendation for: ${list}. ` +
    `To change one, type \`!${escapeControls(change)}\` with your value.`
  );
}
