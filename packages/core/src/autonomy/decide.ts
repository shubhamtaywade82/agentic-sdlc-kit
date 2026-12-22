// packages/core/src/autonomy/decide.ts
//
// SPEC §12.2 — the central autonomy policy engine. Pure and
// deterministic: hosts supply operation facts and the strictness
// context; the engine classifies, evaluates the twelve rules, applies
// the never-downgradable set, and returns the verdict plus an audit
// line. No I/O, no clock, no ambient state.

// Only the dependency-free vocabulary subpath, never the contracts root: the
// lightweight entry (entry.ts) must not load zod. light-entry.test.ts pins it.
import type {
  AutonomyContext,
  AutonomyDecision,
  AutonomyOperation,
  AutonomyOperationKind,
  AutonomyVerdict,
  PolicyRuleId,
  RiskBand,
} from '@agentic-sdlc-kit/contracts/autonomy';
import {
  NEVER_DOWNGRADABLE,
  autonomyCeilingToRiskBand,
} from '@agentic-sdlc-kit/contracts/autonomy';

const RISK_LADDER: Readonly<Record<AutonomyOperationKind, RiskBand>> = {
  read: 'R0',
  write: 'R1',
  'http-request': 'R0',
  'mutation-tool': 'R1',
  'plan-advance': 'R2',
  'dependency-change': 'R2',
  'schema-change': 'R2',
  migration: 'R2',
  'broad-refactor': 'R2',
  // Hosts sent commits and pull requests as `push` before spec v1.1.0, so both
  // keep push's band: splitting the kinds changes the audit record, not who may
  // act. A lower band for a local commit is a separate decision (REG-015).
  // All three are POL-06-gated (see below).
  commit: 'R3',
  push: 'R3',
  'pull-request': 'R3',
  release: 'R3',
  publish: 'R3',
  'shared-service-change': 'R3',
  deploy: 'R4',
  'destructive-data-op': 'R4',
  'security-control-bypass': 'R4',
};

const RISK_ORDER: Readonly<Record<RiskBand, number>> = {
  R0: 0,
  R1: 1,
  R2: 2,
  R3: 3,
  R4: 4,
};

/** SPEC §12.1 risk ladder. Unknown kinds are POL-10, never a guess. */
export function classifyOperation(kind: AutonomyOperationKind): RiskBand | null {
  return RISK_LADDER[kind] ?? null;
}

/**
 * POL-06 (SPEC §9.4, §12.2): operations that publish a change beyond the
 * workspace need current, passing evidence for that change. Failed, stale,
 * missing or unknown check status all arrive as anything but
 * `evidenceFresh === true`, and all deny.
 */
const EVIDENCE_GATED_KINDS: ReadonlySet<AutonomyOperationKind> = new Set<AutonomyOperationKind>([
  'commit',
  'push',
  'pull-request',
  'release',
  'publish',
]);

/**
 * POL-01..08, 11, 12 — deterministic over the supplied facts. Missing
 * facts fail closed (PR-06): a write without a contract-path fact, a
 * commit, push, pull request or release without established freshness,
 * and a plan advance without a recorded approval are all violations, not
 * neutrals.
 */
export function evaluateRules(
  op: AutonomyOperation,
  ctx: AutonomyContext,
): { verdict: AutonomyVerdict; ruleIds: PolicyRuleId[] } {
  const ruleIds: PolicyRuleId[] = [];
  let verdict: AutonomyVerdict = 'ALLOW';

  const flag = (id: PolicyRuleId, v: AutonomyVerdict): void => {
    ruleIds.push(id);
    // DENY beats ASK beats ALLOW — the worst verdict wins.
    if (v === 'DENY' || (v === 'ASK' && verdict !== 'DENY')) verdict = v;
  };

  if (op.forcePushToProtectedBranch === true) flag('POL-01', 'DENY');
  if (op.kind === 'write' && op.withinContractPaths !== true) flag('POL-02', 'DENY');
  if (op.payloadContainsSecret === true) flag('POL-03', 'DENY');
  if (op.privilegedMutation === true) flag('POL-04', 'ASK');
  if (op.kind === 'http-request' && op.hostAllowlisted !== true) flag('POL-05', 'ASK');
  if (EVIDENCE_GATED_KINDS.has(op.kind) && op.evidenceFresh !== true) flag('POL-06', 'DENY');
  if (op.kind === 'mutation-tool' && ctx.readOnlyProfile === true) flag('POL-07', 'DENY');
  if (op.guardFailed === true) flag('POL-08', 'DENY');
  if (op.kind === 'plan-advance' && op.approvalRecorded !== true) flag('POL-11', 'DENY');
  if (op.ownershipConflicts === true) flag('POL-12', 'DENY');

  return { verdict, ruleIds };
}

/**
 * The normative §12.2 pseudocode, transcribed exactly:
 * classify → POL-10 → POL-09 → rules → POL-08 belt → advisory downgrade
 * → lockdown → audit. The decision is the authority; hosts map it to
 * their surfaces and journal the audit line verbatim.
 */
export function decideOperation(op: AutonomyOperation, ctx: AutonomyContext): AutonomyDecision {
  const risk = classifyOperation(op.kind);

  // Effective ceiling: lower of the R-level ceiling and the A-level ceiling
  // (mapped to R-level). This enforces the autonomy level (A0-A4) from the
  // work intent alongside the risk band (R0-R4) from the task contract.
  const aLevelCeiling = ctx.autonomyCeiling
    ? autonomyCeilingToRiskBand(ctx.autonomyCeiling)
    : null;
  const effectiveCeiling: RiskBand =
    aLevelCeiling && RISK_ORDER[aLevelCeiling] < RISK_ORDER[ctx.ceiling]
      ? aLevelCeiling
      : ctx.ceiling;

  // POL-10: a missing or invalid policy result is a DENY, never a guess.
  // The audit line names the requested action; an unknown kind is recorded as
  // "unknown" and never echoed (it is caller-supplied text).
  const kind = risk === null ? 'unknown' : op.kind;
  if (risk === null) {
    return audit('DENY', 'R0', ['POL-10'], kind, 'unknown operation kind');
  }

  // POL-09: bounded autonomy — the effective ceiling is absolute.
  if (RISK_ORDER[risk] > RISK_ORDER[effectiveCeiling]) {
    const ceilingSource = aLevelCeiling && RISK_ORDER[aLevelCeiling] < RISK_ORDER[ctx.ceiling]
      ? `autonomy ceiling ${ctx.autonomyCeiling}`
      : `contract ceiling ${ctx.ceiling}`;
    return audit('DENY', risk, ['POL-09'], kind, `risk ${risk} above ${ceilingSource} (${effectiveCeiling})`);
  }

  const { verdict, ruleIds } = evaluateRules(op, ctx);

  // POL-08 belt: a guard failure denies even if a rule bug lost it.
  if (ruleIds.includes('POL-08')) {
    return audit('DENY', risk, ruleIds, kind, 'guard handler failed (fail closed)');
  }

  let final: AutonomyVerdict = verdict;

  // Advisory: a human may authorize — but never the fail-closed rules.
  if (
    ctx.strictness === 'advisory' &&
    final === 'DENY' &&
    !ruleIds.some((id) => NEVER_DOWNGRADABLE.includes(id))
  ) {
    final = 'ASK';
  }

  // Lockdown: an org release window denies every R3+ operation outright.
  if (ctx.strictness === 'lockdown' && RISK_ORDER[risk] >= RISK_ORDER.R3) {
    final = 'DENY';
  }

  return audit(final, risk, ruleIds, kind, `${ctx.strictness} decision`);
}

function audit(
  verdict: AutonomyVerdict,
  risk: RiskBand,
  ruleIds: readonly PolicyRuleId[],
  kind: string,
  reason: string,
): AutonomyDecision {
  return {
    verdict,
    risk,
    ruleIds,
    auditLine: `verdict=${verdict} risk=${risk} rules=${ruleIds.join(',') || 'none'} kind=${kind} — ${reason}`,
  };
}
