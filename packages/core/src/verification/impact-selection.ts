// packages/core/src/verification/impact-selection.ts
//
// SPEC §9.1/§9.2 — verification proportional to impact. A pure selector:
// the caller supplies candidate checks; the risk band decides which
// ladder rungs run. Manual checks ride along recorded distinctly from
// automated PASS; unknown categories fail closed into always-run.

import {
  Errors,
  VerificationPlanSchema,
  type Result,
  type RiskBand,
  type VerificationPlan,
} from '@agentic-sdlc-kit/contracts';

export const LADDER = [
  'unit',
  'lint',
  'typecheck',
  'integration',
  'regression',
  'full-suite',
  'build',
  'security',
] as const;
export type LadderCategory = (typeof LADDER)[number] | 'manual';

export interface SelectableCheck {
  readonly id: string;
  readonly argv: readonly string[];
  readonly cwd: string;
  readonly category: LadderCategory;
  readonly relevant_paths?: readonly string[];
  readonly required?: boolean;
  readonly timeout_ms?: number;
}

/** The highest rung each band reaches; lower rungs always run below it. */
const BAND_RUNG: Readonly<Record<RiskBand, number>> = {
  R0: 0,
  R1: 2,
  R2: 4,
  R3: 6,
  R4: 7,
};

const LADDER_INDEX: Readonly<Record<string, number>> = Object.fromEntries(
  LADDER.map((category, index) => [category, index]),
);

const DEFAULT_TIMEOUT_MS = 120000;

export function selectVerification(
  risk: RiskBand,
  taskId: string,
  checks: readonly SelectableCheck[],
): Result<VerificationPlan> {
  const rung = BAND_RUNG[risk];
  if (rung === undefined) {
    return { ok: false, error: Errors.contractInvalid(`unknown risk band '${String(risk)}'`) };
  }

  const selected = checks.filter((check) => {
    if (check.category === 'manual') return true;
    // Fail closed: an unknown category is always-run, never dropped.
    const index = LADDER_INDEX[check.category];
    return index === undefined || check.required === true || index <= rung;
  });

  const plan = {
    schemaVersion: 1,
    id: `VP-${taskId}`,
    taskId,
    checks: selected
      .slice()
      .sort((a, b) => ladderOrder(a) - ladderOrder(b))
      .map((check) => ({
        id: check.id,
        argv: [...check.argv],
        cwd: check.cwd,
        category: check.category,
        relevant_paths: [...(check.relevant_paths ?? [])],
        // A rung the band does not reach runs only when explicitly
        // required; manual checks are never required.
        required: check.category === 'manual' ? false : (check.required ?? true),
        timeout_ms: check.timeout_ms ?? DEFAULT_TIMEOUT_MS,
      })),
  };

  const parsed = VerificationPlanSchema.safeParse(plan);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      error: Errors.contractInvalid(
        `selection produced an invalid plan: ${first?.path.join('.')} ${first?.message ?? ''}`.trim(),
      ),
    };
  }
  return { ok: true, value: parsed.data };
}

function ladderOrder(check: SelectableCheck): number {
  if (check.category === 'manual') return LADDER.length + 1;
  return LADDER_INDEX[check.category] ?? LADDER.length;
}
