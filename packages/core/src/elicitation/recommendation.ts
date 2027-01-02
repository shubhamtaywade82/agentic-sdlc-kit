// What a user can pick instead of answering a clarification question themselves, and how an answer to
// a closed question is read. Shared by the Kit tools, the CLI and proposal validation (ADR-0060 Amendment 8).

/** Take the assistant's recommendation for this question. */
export const USE_RECOMMENDATION = 'Continue with the recommendation';
/** Also take it for the questions that follow, without asking. No commas: answers are split on them. */
export const USE_FOR_FEATURE = "Use recommendations for the rest of this feature and don't ask again";
export const USE_FOR_SESSION = "Use recommendations for the rest of this session and don't ask again";

export const RECOMMENDATION_CHOICES: readonly string[] = [USE_RECOMMENDATION, USE_FOR_FEATURE, USE_FOR_SESSION];

/** The legacy bank's questions about authentication, production, the schema and data. */
const RISK_QUESTION_IDS: ReadonlySet<string> = new Set([
  'data-sensitivity',
  'auth-change',
  'production-impact',
  'schema-change',
]);

/**
 * A question "don't ask again" never answers: a bank question above, or a proposed one with `riskTags`.
 * A proposal arrives unparsed, so any tags but an empty list count.
 */
export function isRiskQuestion(question: { readonly id: string; readonly riskTags?: readonly string[] }): boolean {
  const tags: unknown = question.riskTags;
  const untagged = tags === undefined || (Array.isArray(tags) && tags.length === 0);
  return RISK_QUESTION_IDS.has(question.id) || !untagged;
}

export interface ChoiceQuestion {
  readonly options?: readonly string[];
  readonly multiSelect?: boolean;
}

/**
 * The form an answer is stored in, or null when it is not one of the options. A free-text answer is
 * trimmed; a multiple choice is joined with commas in the order of the options.
 */
export function canonicalAnswer(question: ChoiceQuestion, value: string): string | null {
  const trimmed = value.trim();
  const options = question.options ?? [];
  if (trimmed === '') return null;
  if (options.length === 0) return trimmed;
  if (question.multiSelect !== true) return options.includes(trimmed) ? trimmed : null;
  const picked = new Set(trimmed.split(',').map((part) => part.trim()).filter((part) => part !== ''));
  const known = options.filter((option) => picked.has(option));
  return picked.size > 0 && known.length === picked.size ? known.join(',') : null;
}

/** Why a proposed question's options cannot be asked, or null. */
export function optionsProblem(id: string, question: ChoiceQuestion): string | null {
  const options = question.options ?? [];
  if (options.some((option) => RECOMMENDATION_CHOICES.includes(option))) {
    return `Question '${id}' uses an option Kit reserves for its recommendation choices`;
  }
  if (question.multiSelect !== true) return null;
  if (options.length < 2) return `Question '${id}' is multiple choice and needs at least two options`;
  if (new Set(options).size !== options.length) return `Question '${id}' repeats an option`;
  const bad = options.find((option) => option.includes(',') || option !== option.trim() || option === '');
  return bad === undefined ? null : `Question '${id}': a multiple-choice option cannot be empty, padded or contain a comma`;
}
