// packages/core/src/work/recipes/shared.ts
//
// The recipe shape, the work-kind split between the two recipe tables, and the two advisories
// shared by several recipes.

import type {
  GovernedRunKind,
  RiskBand,
  VerificationProfile,
  WorkKind,
  WorkMaturity,
} from '@agentic-sdlc-kit/contracts';

export interface WorkRecipe {
  readonly verification: VerificationProfile;
  readonly maturity: WorkMaturity;
  readonly ceiling: RiskBand;
  readonly governedRun: GovernedRunKind | null;
  readonly steps: readonly string[];
  /** Discipline worth saying out loud for this kind; never a block. */
  readonly advisories: readonly string[];
}

/** The kinds of inquiry and change: explore through refactor, in recipe-table order. */
export type InquiryKind =
  | 'explore'
  | 'explain'
  | 'research'
  | 'spike'
  | 'poc'
  | 'design'
  | 'architecture-review'
  | 'feature'
  | 'extend'
  | 'fix'
  | 'debug'
  | 'refactor';

/** Every other work kind: cleanup through chore. */
export type MaintenanceKind = Exclude<WorkKind, InquiryKind>;

export const READ_ONLY = 'Read-only: change no files unless the developer asks for a change.';
export const ADOPT = 'Start from the current branch and working tree; keep uncommitted changes.';
