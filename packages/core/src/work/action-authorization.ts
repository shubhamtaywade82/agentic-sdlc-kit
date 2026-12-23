// Action authorization and exact-action approval binding (D3-POL-01, D3-APR-01).
//
// Pure: no I/O, no clock beyond the supplied `now`, no ambient state. The
// caller (a command boundary such as `kit fix`) supplies the facts and the
// resolved strictness/ceiling; this module builds the canonical action
// digest, evaluates the policy, and binds any supplied approval to that
// digest. A material change to the action, target, expected state, effects
// or access changes the digest and invalidates a prior approval.

import { createHash } from 'node:crypto';
import type { JournalActor } from '@agentic-sdlc-kit/contracts';
import type {
  AutonomyContext,
  AutonomyDecision,
  AutonomyOperation,
  AutonomyOperationKind,
  PolicyRuleId,
  RiskBand,
  StrictnessMode,
} from '@agentic-sdlc-kit/contracts';
import { decideOperation } from '../autonomy/decide.js';
import { canonicalize } from '../workflows/journal.js';
import { checkPathScope } from './path-scope.js';
import { evaluateExecutionEffects, type ExecutionEffectEvaluation } from './effect-evaluation.js';

export type ActionAuthorizationVerdict = 'ALLOW' | 'ASK' | 'DENY';

export type ActionAuthorizationReversibility =
  | 'reversible'
  | 'recoverable'
  | 'irreversible'
  | 'unknown';

export interface ActionAuthorizationEffects {
  readonly localWrites: boolean;
  readonly sharedStateChanges: boolean;
  readonly externalEffects: boolean;
  readonly destructive: boolean | 'unknown';
  readonly reversibility: ActionAuthorizationReversibility;
}

export interface ActionAuthorizationAccess {
  readonly networkDestinations?: readonly string[];
  readonly credentialClasses?: readonly string[];
  readonly subprocess?: boolean;
  readonly allowedNetworkDestinations?: readonly string[];
  readonly allowedCredentialClasses?: readonly string[];
}

export interface ActionAuthorizationApproval {
  readonly approvalId?: string;
  readonly approver: string;
  readonly rationale?: string;
  readonly expiresAt: string;
  readonly actionDigest: string;
}

export interface ActionAuthorizationRequest {
  readonly actionId?: string;
  readonly actor: JournalActor;
  readonly workId: string;
  readonly taskId?: string;
  readonly planId?: string;
  readonly planRevision?: number;
  readonly planDigest?: string;
  readonly specDigest?: string;
  readonly profileDigest?: string;
  readonly repositoryId?: string;
  readonly actionType: string;
  readonly description?: string;
  readonly riskBand?: RiskBand;
  readonly operationKind?: AutonomyOperationKind;
  readonly parameters?: unknown;
  readonly payload?: unknown;
  readonly diffDigest?: string;
  readonly artifactDigest?: string;
  readonly targetPaths?: readonly string[];
  readonly branch?: string;
  readonly externalProvider?: string;
  readonly externalResource?: string;
  readonly environment?: string;
  readonly repositoryRevision?: string;
  readonly workingTreeFingerprint?: string;
  readonly artifactVersion?: string;
  readonly resourceVersion?: string;
  readonly effects?: ActionAuthorizationEffects;
  readonly access?: ActionAuthorizationAccess;
  readonly capabilityId?: string;
  readonly capabilityVersion?: string;
  readonly providerInstanceId?: string;
  readonly descriptorDigest?: string;
  readonly requestConstraintsDigest?: string;
  readonly projectPolicyVersion?: string;
  readonly organizationPolicyVersion?: string;
  readonly strictness?: StrictnessMode;
  readonly ceiling?: RiskBand;
  readonly readOnlyProfile?: boolean;
  readonly allowedPaths?: readonly string[];
  readonly protectedPaths?: readonly string[];
  readonly execution?: {
    readonly command?: readonly string[];
    readonly env?: readonly string[];
    readonly workingDirectory?: string;
  };
  readonly withinContractPaths?: boolean;
  readonly privileged?: boolean;
  readonly guardFailed?: boolean;
  readonly evidenceFresh?: boolean;
  readonly approval?: ActionAuthorizationApproval;
  readonly spentApprovalDigests?: readonly string[];
  readonly now?: string;
}

export interface ActionAuthorizationDecision {
  readonly verdict: ActionAuthorizationVerdict;
  readonly risk: RiskBand;
  readonly ruleIds: readonly PolicyRuleId[];
  readonly auditLine: string;
  readonly actionDigest: string;
  readonly approvalDigest?: string;
  readonly approvalGap?:
    | 'approval_required'
    | 'approval_expired'
    | 'approval_reused'
    | 'approval_mismatch';
}

const DEFAULT_EFFECTS: ActionAuthorizationEffects = {
  localWrites: false,
  sharedStateChanges: false,
  externalEffects: false,
  destructive: false,
  reversibility: 'unknown',
};

/** Canonical digest of the material action identity. Excludes approvals, attempt ids and time. */
export function actionDigest(request: ActionAuthorizationRequest): string {
  const canonical = {
    work: {
      workId: request.workId,
      taskId: request.taskId ?? null,
      planId: request.planId ?? null,
      planRevision: request.planRevision ?? null,
      planDigest: request.planDigest ?? null,
      specDigest: request.specDigest ?? null,
      profileDigest: request.profileDigest ?? null,
    },
    action: {
      type: request.actionType,
      description: request.description ?? null,
      riskBand: request.riskBand ?? null,
      operationKind: request.operationKind ?? null,
      parameters: request.parameters ?? null,
      payload: request.payload ?? null,
      diffDigest: request.diffDigest ?? null,
      artifactDigest: request.artifactDigest ?? null,
    },
    target: {
      repositoryId: request.repositoryId ?? null,
      paths: [...(request.targetPaths ?? [])].sort(),
      branch: request.branch ?? null,
      externalProvider: request.externalProvider ?? null,
      externalResource: request.externalResource ?? null,
      environment: request.environment ?? null,
    },
    expectedState: {
      repositoryRevision: request.repositoryRevision ?? null,
      workingTreeFingerprint: request.workingTreeFingerprint ?? null,
      artifactVersion: request.artifactVersion ?? null,
      resourceVersion: request.resourceVersion ?? null,
    },
    effects: request.effects ?? DEFAULT_EFFECTS,
    access: request.access ?? {},
    capability:
      request.capabilityId === undefined
        ? null
        : {
            capabilityId: request.capabilityId,
            version: request.capabilityVersion ?? null,
            providerInstanceId: request.providerInstanceId ?? null,
            descriptorDigest: request.descriptorDigest ?? null,
          },
    policyContext: {
      requestConstraintsDigest: request.requestConstraintsDigest ?? null,
      projectPolicyVersion: request.projectPolicyVersion ?? null,
      organizationPolicyVersion: request.organizationPolicyVersion ?? null,
    },
  };
  return createHash('sha256').update(canonicalize(canonical), 'utf8').digest('hex');
}

function approvalDigest(approval: ActionAuthorizationApproval): string {
  return createHash('sha256').update(canonicalize(approval), 'utf8').digest('hex');
}

function decisionContext(request: ActionAuthorizationRequest): AutonomyContext {
  const strictness: StrictnessMode = request.strictness ?? 'enforced';
  const ceiling: RiskBand = request.ceiling ?? 'R1';
  return {
    strictness,
    ceiling,
    readOnlyProfile: request.readOnlyProfile ?? false,
  };
}

function autonomyOperation(request: ActionAuthorizationRequest): AutonomyOperation {
  const effects = request.effects ?? DEFAULT_EFFECTS;
  return {
    kind: request.operationKind ?? 'write',
    withinContractPaths: request.withinContractPaths ?? true,
    forcePushToProtectedBranch: false,
    payloadContainsSecret: false,
    privilegedMutation: request.privileged === true || effects.externalEffects === true,
    hostAllowlisted: true,
    evidenceFresh: request.evidenceFresh ?? true,
    readOnlyProfile: request.readOnlyProfile ?? false,
    guardFailed: request.guardFailed === true,
    approvalRecorded: true,
    ownershipConflicts: false,
  } as AutonomyOperation;
}

/** Evaluate and bind. Pure. */
export function authorizeAction(request: ActionAuthorizationRequest): ActionAuthorizationDecision {
  const digest = actionDigest(request);
  if (request.withinContractPaths === false) {
    return {
      verdict: 'DENY',
      risk: request.riskBand ?? 'R1',
      ruleIds: ['POL-02'],
      auditLine: `verdict=DENY risk=${request.riskBand ?? 'R1'} rules=POL-02 kind=${request.actionType} — action is outside contract paths`,
      actionDigest: digest,
    };
  }
  const scope = checkPathScope({
    root: request.repositoryId,
    paths: request.targetPaths ?? [],
    allowedPaths: request.allowedPaths,
    protectedPaths: request.protectedPaths,
  });
  if (!scope.ok) {
    return {
      verdict: 'DENY',
      risk: request.riskBand ?? 'R1',
      ruleIds: ['POL-02'],
      auditLine: `verdict=DENY risk=${request.riskBand ?? 'R1'} rules=POL-02 kind=${request.actionType} — path outside repository scope: ${scope.denied.map((d) => d.path).join(', ')}`,
      actionDigest: digest,
    };
  }
  const scopedRequest = { ...request, withinContractPaths: true };
  const effectEvaluation: ExecutionEffectEvaluation = evaluateExecutionEffects(scopedRequest);
  if (effectEvaluation.verdict === 'DENY') {
    return {
      verdict: 'DENY',
      risk: request.riskBand ?? 'R1',
      ruleIds: ['POL-02'],
      auditLine: `verdict=DENY risk=${request.riskBand ?? 'R1'} rules=POL-02 kind=${request.actionType} — execution effect denied: ${effectEvaluation.reasons.join('; ')}`,
      actionDigest: digest,
    };
  }
  const privileged = request.privileged === true || effectEvaluation.verdict === 'ASK';
  const effectiveRequest = { ...scopedRequest, privileged };
  const op = autonomyOperation(effectiveRequest);
  const ctx = decisionContext(request);
  const policy: AutonomyDecision = decideOperation(op, ctx);
  const now = request.now ?? new Date().toISOString();

  if (policy.verdict === 'DENY') {
    return {
      verdict: 'DENY',
      risk: policy.risk,
      ruleIds: policy.ruleIds,
      auditLine: policy.auditLine,
      actionDigest: digest,
    };
  }

  const approval = request.approval;
  if (policy.verdict === 'ALLOW') {
    if (approval !== undefined && approval.actionDigest !== digest) {
      return {
        verdict: 'DENY',
        risk: policy.risk,
        ruleIds: policy.ruleIds,
        auditLine: `${policy.auditLine}; approval does not bind to this action`,
        actionDigest: digest,
        approvalGap: 'approval_mismatch',
      };
    }
    return {
      verdict: 'ALLOW',
      risk: policy.risk,
      ruleIds: policy.ruleIds,
      auditLine: policy.auditLine,
      actionDigest: digest,
    };
  }

  // ASK: an exact, unspent, unexpired approval is required.
  if (approval === undefined) {
    return {
      verdict: 'ASK',
      risk: policy.risk,
      ruleIds: policy.ruleIds,
      auditLine: policy.auditLine,
      actionDigest: digest,
      approvalGap: 'approval_required',
    };
  }
  if (approval.actionDigest !== digest) {
    return {
      verdict: 'ASK',
      risk: policy.risk,
      ruleIds: policy.ruleIds,
      auditLine: policy.auditLine,
      actionDigest: digest,
      approvalGap: 'approval_mismatch',
    };
  }
  const expires = Date.parse(approval.expiresAt);
  if (Number.isNaN(expires) || !(expires > Date.parse(now))) {
    return {
      verdict: 'ASK',
      risk: policy.risk,
      ruleIds: policy.ruleIds,
      auditLine: policy.auditLine,
      actionDigest: digest,
      approvalGap: 'approval_expired',
    };
  }
  const digestOfApproval = approvalDigest(approval);
  if ((request.spentApprovalDigests ?? []).includes(digestOfApproval)) {
    return {
      verdict: 'ASK',
      risk: policy.risk,
      ruleIds: policy.ruleIds,
      auditLine: policy.auditLine,
      actionDigest: digest,
      approvalGap: 'approval_reused',
    };
  }
  return {
    verdict: 'ALLOW',
    risk: policy.risk,
    ruleIds: policy.ruleIds,
    auditLine: policy.auditLine,
    actionDigest: digest,
    approvalDigest: digestOfApproval,
  };
}
