// packages/core/src/work/recipes.ts
//
// One recipe per work kind (ADR-0052): the verification that makes a
// completion claim trustworthy for that kind, the maturity its output aims
// at, the highest risk band it expects to need, the Kit state machine it fits
// (only feature and fix have one) and its steps. Recipes are guidance: they
// add no gate. A kind without a governed run is still verified — by the
// profile named here, not by Red → Green → Refactor.
//
// The tables live under ./recipes/; this file assembles them in the original key order.

import type { WorkKind } from '@agentic-sdlc-kit/contracts';
import { INQUIRY_AND_CHANGE } from './recipes/inquiry-and-change.js';
import { MAINTENANCE_AND_OPERATIONS } from './recipes/maintenance-and-operations.js';
import type { WorkRecipe } from './recipes/shared.js';

export type { WorkRecipe } from './recipes/shared.js';

export const WORK_RECIPES: Readonly<Record<WorkKind, WorkRecipe>> = {
  ...INQUIRY_AND_CHANGE,
  ...MAINTENANCE_AND_OPERATIONS,
};
