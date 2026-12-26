// packages/core/src/work/index.ts — work intake (ADR-0052).
export { classifyWork, type WorkRequestInput } from './classify.js';
export { WORK_RECIPES, type WorkRecipe } from './recipes.js';
export {
  discoverSkillPacks,
  parseSkillPackManifest,
  skillPackSearchRoots,
  type PackSkill,
  type SkillPack,
  type SkillPackDiscovery,
  type SkillPackSearch,
} from './skill-packs.js';
export { MAX_SKILLS, packServes, platformCapabilities, selectSkills } from './capabilities.js';
export { HARD_DENIES, routeWork, type RouteWorkOptions } from './route.js';
export { WORK_BRIEF_CAP, formatWorkBrief } from './brief.js';
export { diffTreeDigests, recordTreeDigest, recordWorkingTreeState } from './tree-digest.js';
export type {
  TreeChange,
  TreeChangeKind,
  TreeDiff,
  TreeDigest,
  WorkingTreeArea,
  WorkingTreeChange,
  WorkingTreeClassification,
  WorkingTreeState,
} from './tree-digest.js';
export { checkKey, compareVerificationToBaseline, runBaselineChecks } from './baseline-checks.js';
export {
  assessRetry,
  classifyRetryFailure,
  type FailureKind,
  type RetryAssessment,
  type SideEffectCertainty as RetrySideEffectCertainty,
} from './retry-identity.js';
export {
  reconcileCheckpoint,
  type CheckpointReconciliationAction,
  type CheckpointReconciliationInput,
  type CheckpointReconciliationResult,
} from './checkpoint-reconciliation.js';
export {
  classifyTimeout,
  mayCancel,
  newAttemptId,
  reconcileInterruption,
  type AttemptStatus,
  type ReconciliationDecision,
  type SideEffectCertainty,
  type TimeoutClassification,
  type TimeoutKind,
} from './cancellation.js';
export {
  evaluateExecutionEffects,
  type EffectVerdict,
  type ExecutionEffectEvaluation,
  type ExecutionEffectInput,
} from './effect-evaluation.js';
export {
  canonicalizeWithinRoot,
  checkPathScope,
  normalizeScopedPath,
  DEFAULT_PROTECTED_PATHS,
  type PathScopeDenial,
  type PathScopeReport,
} from './path-scope.js';
export {
  actionDigest,
  authorizeAction,
  type ActionAuthorizationAccess,
  type ActionAuthorizationApproval,
  type ActionAuthorizationDecision,
  type ActionAuthorizationEffects,
  type ActionAuthorizationRequest,
  type ActionAuthorizationReversibility,
  type ActionAuthorizationVerdict,
} from './action-authorization.js';
export type {
  BaselineChecks,
  BaselineComparison,
  BaselineFailure,
  BaselineFailureOrigin,
} from './baseline-checks.js';
export { changedWorkingTreePaths } from './tree-digest.js';
export { checkSourceReferences, findSourceReferences } from './citations.js';
export type {
  CitationReport,
  InvalidReason,
  InvalidReference,
  SourceReference,
} from './citations.js';

// --- Universal work orchestration (ADR-0053) ---
export { inferWorkIntent } from './work-intent.js';
export { buildWorkContext } from './work-context.js';
export { buildWorkPlan } from './work-plan.js';
export { createEvidenceEnvelope, appendEvidence, finalizeEvidence } from './evidence.js';
export { orchestrateWork } from './orchestrate.js';
export { discoverCapabilities } from './capability-discovery.js';
export { enforceCapability, enforceCapabilities } from './capability-enforcement.js';
export { allKnownCapabilities, availableCapabilities } from './capability-registry.js';
export { discoverArtifacts } from './artifact-discovery.js';
export { discoverExistingWork, hasAdoptableWork, summarizeExistingWork } from './existing-work.js';
export { adoptExistingWork } from './adopt-existing-work.js';
export { discoverCatalog } from './repository-catalog.js';
export type { CatalogDiscoveryInput } from './repository-catalog.js';
export { resolveRepositoryIdentity, attachRepositoryIdentity } from './repository-identity.js';
export { buildContractRelationship, isRevisionBound } from './contract-relationship.js';
export type { ContractRelationshipInput } from './contract-relationship.js';
export { classifyScope, buildScopeAssessment } from './scope-class.js';
export type { ScopeClassificationInput, ScopeEntryInput } from './scope-class.js';
export { detectCatalogStaleness } from './stale-catalog.js';
export type { DetectStalenessInput } from './stale-catalog.js';
export { buildCrossRepoPlan, replanOnNewConsumer } from './cross-repo-plan.js';
export type { WorkstreamInput, BuildPlanInput } from './cross-repo-plan.js';
export {
  checkPermissionIsolation,
  bindApproval,
  validatePermissionSet,
} from './permission-scope.js';
export type { PermissionIsolationResult } from './permission-scope.js';
export { planComponentTasks, isStalePrecondition, preconditionDigest } from './component-task.js';
export { evaluateAggregateOutcome } from './component-outcome.js';
export { reconcileComponentCheckpoint, buildRecoveryPlan } from './recovery-checkpoint.js';
export type { ReconcileInput, ReconcileResult, BuildRecoveryPlanInput } from './recovery-checkpoint.js';
export { assertSingleWriter } from './work-projection.js';
export type { SingleWriterInput } from './work-projection.js';
export { evaluateRoutingComparison } from './routing-comparison.js';
export type { EvaluateRoutingComparisonInput } from './routing-comparison.js';
export { migrateRecord, rollbackMigration } from './migration-record.js';
export type { MigrateRecordInput, MigratedRecord } from './migration-record.js';
export { assessPortability } from './portability-profile.js';
export type { AssessPortabilityInput } from './portability-profile.js';
export { assessHardening } from './hardening-check.js';
export type { AssessHardeningInput } from './hardening-check.js';
export { assessSupport } from './support-declaration.js';
export type { AssessSupportInput } from './support-declaration.js';
export { validateCompatibility, buildCompatibilitySet } from './compatibility-validation.js';
export type { ValidateCompatibilityInput, BuildCompatibilitySetInput } from './compatibility-validation.js';
export { selectCapabilitiesForComponent, buildCapabilitySelectionSet } from './capability-selection.js';
export type { AvailableCapability, SelectCapabilitiesInput, BuildSelectionSetInput } from './capability-selection.js';
export { evaluateClaims, isComponentClaimVerified } from './verification-claim.js';
export type { EvaluateClaimsInput } from './verification-claim.js';
export { buildMultiRepoContext, summarizeMultiRepoContext } from './multi-repo.js';
export type { AdoptedWork } from './adopt-existing-work.js';
export {
  ciFindingsToEvidence,
  mergeCiIntoEvidence,
  ciFindingsToLimitations,
} from './ci-integration.js';
export type { ExistingWorkDiscovery } from './existing-work.js';
export type { MultiRepoContextInput } from './multi-repo.js';
export type { CiFinding, CiRunResult } from './ci-integration.js';
export {
  loadCapabilities,
  loadCapabilitiesFromFile,
  loadCapabilitiesFromDirectory,
} from './capability-loader.js';
export { discoverMemory } from './memory-discovery.js';
export { queryMemory } from './memory-provider.js';
export { codeStateFingerprint, computeKitCompletionVerdict } from './completion-verdict.js';
export { completionVerdictPath } from './issue-completion-verdict.js';
export type { CompletionVerdictInput } from './completion-verdict.js';
export type { CapabilityLoadResult } from './capability-loader.js';
export type { MemoryDiscoveryResult } from './memory-discovery.js';
export type { MemoryProviderResult } from './memory-provider.js';
export type { ContextDiscoveryInput } from './work-context.js';
export type { PlanConstructionInput } from './work-plan.js';
export type { EvidenceUpdateInput } from './evidence.js';
export type { OrchestrationInput, OrchestrationResult } from './orchestrate.js';
export type { CapabilityDiscoveryInput, CapabilityResolution } from './capability-discovery.js';
export type { CapabilityEnforcementResult } from './capability-enforcement.js';
export { evaluateScenario, runEvaluation } from './evaluation.js';
export type { EvaluationInput } from './evaluation.js';
export {
  createMetricsTracker,
  recordObservation,
  computePlatformMetrics,
  recordWorkCompletion,
  recordRoutingObservation,
} from './success-metrics.js';
export type { MetricsTracker } from './success-metrics.js';

export {
  executionRequestDigest,
  executionResultMatches,
  repositoryScopeStale,
  type ExecutionRequestInput,
  type ExecutionResultInput,
} from './execution-request.js';
