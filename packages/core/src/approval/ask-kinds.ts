// What kind of question each Kit operation puts to the user. Autonomous mode (ADR-0062) decides only a
// plain approval. Everything else, and anything not listed here, is still asked.

export type AskKind =
  /** A yes or no on something already worked out. Kit may decide it on cited evidence. */
  | 'approval'
  /** Something assumed or unclear, or more than one real approach: the user picks. */
  | 'choice'
  /** Credentials, the gates' own configuration, or what gets asked at all: the account owner's. */
  | 'owner-only';

const ASK_KINDS: Readonly<Record<string, AskKind>> = {
  'accept-changes': 'approval',
  'approve-red-exception': 'approval',
  'review-waive': 'approval',
  'lesson:encode': 'approval',
  'tune:apply': 'approval',
  'tune:keep': 'approval',
  elicit: 'choice',
  // Skipping the questions would leave the assumptions unconfirmed.
  'elicit-exempt': 'choice',
  'verdict-key-rotate': 'owner-only',
  bootstrap: 'owner-only',
  'config-init': 'owner-only',
  'mod-profile': 'owner-only',
  'approvals-add': 'owner-only',
};

export function askKindOf(operation: string): AskKind {
  return Object.hasOwn(ASK_KINDS, operation) ? ASK_KINDS[operation]! : 'choice';
}
