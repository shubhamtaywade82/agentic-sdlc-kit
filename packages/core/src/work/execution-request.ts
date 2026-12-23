// Bounded execution request and result correlation (D3-EXE-01).
//
// Pure. The digest covers the material execution instructions and scope, so a
// retry or provider substitution cannot silently inherit an earlier dispatch.
// Correlation checks bind a result to the exact request it claims to answer.

import { createHash } from 'node:crypto';
import { canonicalize } from '../workflows/journal.js';

export interface ExecutionRequestInput {
  readonly executionId: string;
  readonly attemptId: string;
  readonly workId: string;
  readonly taskId: string;
  readonly planId: string;
  readonly planRevision: number;
  readonly objective: string;
  readonly contextSnapshotId: string;
  readonly repositoryScopes: readonly {
    readonly repositoryId: string;
    readonly allowedPaths?: readonly string[];
    readonly expectedHeadRevision?: string;
    readonly expectedWorkingTreeFingerprint?: string;
  }[];
  readonly authorization: {
    readonly policyDecisionIds: readonly string[];
    readonly approvalIds: readonly string[];
    readonly permittedOperations: readonly string[];
    readonly deniedOperations: readonly string[];
  };
  readonly sideEffectProfile: {
    readonly localWritesAllowed: boolean;
    readonly externalEffectsAllowed: boolean;
    readonly sideEffectClass: 'none' | 'idempotent' | 'reversible' | 'consequential' | 'unknown';
  };
  readonly inputArtifacts?: readonly string[];
  readonly selectedCapabilities?: readonly string[];
  readonly expectedOutputs?: readonly { readonly type: string; readonly required: boolean }[];
  readonly budget?: Record<string, unknown>;
  readonly timeoutMs?: number;
}

export interface ExecutionResultInput {
  readonly executionId: string;
  readonly attemptId: string;
  readonly workId: string;
  readonly taskId: string;
  readonly requestDigest: string;
}

export function executionRequestDigest(request: ExecutionRequestInput): string {
  const canonical = {
    executionId: request.executionId,
    attemptId: request.attemptId,
    workId: request.workId,
    taskId: request.taskId,
    planId: request.planId,
    planRevision: request.planRevision,
    objective: request.objective,
    contextSnapshotId: request.contextSnapshotId,
    repositoryScopes: [...request.repositoryScopes]
      .map((scope) => ({
        repositoryId: scope.repositoryId,
        allowedPaths: [...(scope.allowedPaths ?? [])].sort(),
        expectedHeadRevision: scope.expectedHeadRevision ?? null,
        expectedWorkingTreeFingerprint: scope.expectedWorkingTreeFingerprint ?? null,
      }))
      .sort((a, b) => a.repositoryId.localeCompare(b.repositoryId)),
    authorization: {
      policyDecisionIds: [...request.authorization.policyDecisionIds].sort(),
      approvalIds: [...request.authorization.approvalIds].sort(),
      permittedOperations: [...request.authorization.permittedOperations].sort(),
      deniedOperations: [...request.authorization.deniedOperations].sort(),
    },
    sideEffectProfile: request.sideEffectProfile,
    inputArtifacts: [...(request.inputArtifacts ?? [])].sort(),
    selectedCapabilities: [...(request.selectedCapabilities ?? [])].sort(),
    expectedOutputs: [...(request.expectedOutputs ?? [])],
    budget: request.budget ?? null,
    timeoutMs: request.timeoutMs ?? null,
  };
  return createHash('sha256').update(canonicalize(canonical), 'utf8').digest('hex');
}

export function executionResultMatches(
  request: ExecutionRequestInput,
  result: ExecutionResultInput,
): boolean {
  return (
    result.executionId === request.executionId &&
    result.attemptId === request.attemptId &&
    result.workId === request.workId &&
    result.taskId === request.taskId &&
    result.requestDigest === executionRequestDigest(request)
  );
}

export function repositoryScopeStale(
  scope: { readonly expectedHeadRevision?: string; readonly expectedWorkingTreeFingerprint?: string },
  currentHeadRevision: string,
  currentWorkingTreeFingerprint: string,
): boolean {
  if (scope.expectedHeadRevision !== undefined && scope.expectedHeadRevision !== currentHeadRevision) return true;
  if (
    scope.expectedWorkingTreeFingerprint !== undefined &&
    scope.expectedWorkingTreeFingerprint !== currentWorkingTreeFingerprint
  ) {
    return true;
  }
  return false;
}
