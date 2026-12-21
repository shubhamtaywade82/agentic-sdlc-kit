# Universal Work Contracts

**Document status:** Draft for architecture and contract review  
**Proposed canonical owner:** `agentic-sdlc-kit`  
**Depends on:** `ECOSYSTEM_PRODUCT_VISION.md`, `UNIVERSAL_WORK_ORCHESTRATION.md`, `WORK_INTENT_TAXONOMY.md`, `CAPABILITY_DISCOVERY_AND_ROUTING.md`  
**Implementation status:** Proposed contract architecture; no schema, SDK, persistence mechanism, or integration is claimed to exist until implemented and verified  
**Normative language:** “Must,” “must not,” “should,” and “may” describe required, recommended, and optional behavior for implementations adopting these contracts

## 1. Purpose

This document defines the shared contracts through which ecosystem components describe engineering work, context, plans, capabilities, execution, evidence, and outcomes.

The contracts are intended to:

- Give every work item a stable, traceable identity.
- Support multiple engineering intents and repositories.
- Preserve existing developer work.
- Separate work status, output maturity, execution status, and verification.
- Keep governance, execution, memory, host interaction, and provider state within explicit authority boundaries.
- Allow independent components to interoperate without importing one another’s internal implementations.
- Support version negotiation, persistence, recovery, and migration.
- Prevent missing evidence from being represented as successful verification.
- Permit incremental adoption rather than requiring all contracts in the first vertical slice.

This document defines semantic requirements and representative schemas. It does not select a final programming language, database, transport, artifact store, or deployment topology.

## 2. Contract-design principles

### 2.1 Shared contracts do not imply shared state ownership

Two components may consume `WorkPlan` or `EvidenceEnvelope` without either gaining authority to modify the work lifecycle.

Ownership remains separate from serialization.

### 2.2 Start with a small public surface

The initial implementation should expose only contracts required by working vertical slices. Additional concepts should remain nested or internal until cross-component use justifies a stable top-level contract.

This avoids publishing a large, speculative API before its semantics have been tested.

### 2.3 Schemas are authoritative; generated types are derivatives

JSON Schema should be the canonical machine-readable representation unless the implementation design selects another schema system with equivalent guarantees.

TypeScript interfaces, other language types, SDKs, documentation tables, and validation fixtures should be generated or checked against the canonical schemas.

Handwritten types must not drift silently from schema validation.

### 2.4 Immutable records and mutable projections are different

- Requests, context snapshots, plan revisions, execution attempts, evidence envelopes, and outcome revisions are recorded artifacts.
- The current work view is a mutable projection owned by the governance authority.
- Events communicate facts and transitions; they are not an independent projection authority.

### 2.5 References are preferred over duplicated content

Large artifacts, repository contents, prompts, logs, memory, and evidence payloads should normally be referenced through controlled storage.

Contracts should not unnecessarily copy:

- Source files.
- Credentials.
- Full environment details.
- Entire conversation histories.
- Large logs.
- Complete memory records.
- Binary artifacts.

### 2.6 Transport is not authority

A valid JSON document delivered through CLI, SDK, HTTP, MCP, or an event transport does not become authorized merely because its schema is valid.

Authentication, policy, trust, action authorization, and evidence acceptance remain separate controls.

### 2.7 Preserve history during correction and recovery

Retries create new attempts. Replanning creates new plan revisions. Reassessment creates new outcome or claim-assessment revisions.

Systems must not rewrite history to make a task appear to have followed a cleaner path than it actually did.

## 3. Contract scope and initial profile

### 3.1 Initial core contracts

The first vertical slices should require only these top-level public contracts:

| Contract | Purpose |
|---|---|
| `WorkRequest` | Describes the requested outcome, inputs, scope, constraints, and continuation identity |
| `WorkContextSnapshot` | Captures discovered repository, artifact, standards, architecture, memory, and limitation context |
| `WorkPlan` | Describes an adaptive task graph, expected outputs, claims, budgets, and anticipated approval requirements |
| `CapabilityDescriptor` | Describes a capability version’s applicability, contracts, requested access, effects, and provenance |
| `ExecutionRequest` | Authorizes the dispatch boundary to request one bounded execution attempt |
| `ExecutionResult` | Reports actual runtime behavior, actions, artifacts, changes, errors, and side-effect certainty |
| `EvidenceEnvelope` | Associates evidence with its producer, subject, method, revision, and limitations |
| `WorkOutcome` | Reports work status, maturity, claim assessments, component outcomes, artifacts, and unresolved work |

The following may initially be nested types or internal supporting records:

- `WorkIntentAssessment`
- `RepositorySnapshot`
- `ProjectContext`
- `WorkTask`
- `VerificationProfile`
- `ApprovalRequirement`
- `WorkProgress`
- `ClaimAssessment`
- `ExecutionBudget`
- `ContextLimitation`

### 3.2 Supporting integration contracts

These contracts may become public when required by actual integration boundaries:

| Contract | Purpose |
|---|---|
| `CapabilityResolution` | Records selected capabilities, rejected candidates, runtime observations, alternatives, and limitations |
| `CapabilityRuntimeStatus` | Records time-bound provider availability and compatibility observations |
| `WorkflowRecipe` | Publishes a reusable, parameterized planning template |
| `PolicyDecision` | Records an allow, deny, or approval-required decision for an action or plan |
| `ApprovalRecord` | Records a scoped human or authorized-system decision |
| `WorkEvent` | Correlates audit, progress, and cross-process notifications |
| `WorkProgress` | Provides a read-only projection of current work and task state |

They should not be added to the first implementation merely to complete a conceptual list.

### 3.3 Contract profiles

Implementations should declare supported profiles rather than claiming universal compatibility.

| Profile | Intended use |
|---|---|
| `core-readonly` | Request intake, context discovery, capability description, planning, evidence, and explanation outcomes |
| `core-execution` | Adds bounded execution requests, results, policy references, and governed write outcomes |
| `routing` | Adds capability resolution and runtime-status records |
| `cross-process` | Adds versioned work events and recovery-correlation requirements |
| `recipe-extension` | Adds portable workflow-recipe publication |
| `legacy-adapter` | Maps existing workflow interfaces into the common work model |

A profile declaration must identify exact contract versions. Passing a profile’s acceptance fixtures is required before advertising support.

## 4. Common conventions

### 4.1 Serialization

The default interoperable representation should be UTF-8 JSON.

Requirements:

- Field names use `camelCase`.
- Canonical enum values use `snake_case`.
- Timestamps use RFC 3339 with an explicit offset; UTC is preferred.
- Durations use integer milliseconds with an explicit unit in the field name.
- Integer values must not be used where precision loss is possible in supported runtimes.
- Binary data must be referenced or encoded with an explicit media type and integrity digest.
- Absence and `null` must have distinct, documented meanings.
- Empty arrays must not substitute for unknown values.
- Unknown values must not silently default to permissive or successful states.

Other encodings may be added only if they preserve the same schema semantics.

### 4.2 Contract envelope

A conceptual common envelope is:

```ts
interface ContractEnvelope<T> {
  kind: string;
  contractVersion: string;
  id: string;
  createdAt: string;

  producer: {
    componentId: string;
    componentVersion?: string;
    instanceId?: string;
  };

  correlation: {
    workId?: string;
    requestId?: string;
    planId?: string;
    planRevision?: number;
    taskId?: string;
    executionId?: string;
    attemptId?: string;
    correlationId?: string;
    causationId?: string;
  };

  payload: T;
  extensions?: Record<string, unknown>;
}
```

This is illustrative. Some persisted records may embed the same fields directly rather than using an envelope.

Requirements:

- `kind` and `contractVersion` are mandatory for persisted or transported records.
- Correlation fields must be populated whenever applicable.
- A producer must not claim another component’s identity.
- An envelope does not prove authenticity; authenticated transport or signed provenance may be required.
- `extensions` must use namespaced keys and must not alter core safety or authorization semantics.

### 4.3 Identifiers

Identifiers must:

- Be stable within their documented scope.
- Be unique within the owning store or namespace.
- Avoid embedding secrets or unnecessary sensitive information.
- Be treated as opaque by consumers.
- Use an agreed generation scheme, such as UUIDs or another collision-resistant format.

A recommended display convention is:

```text
wrk_<opaque-id>
req_<opaque-id>
plan_<opaque-id>
task_<opaque-id>
exe_<opaque-id>
att_<opaque-id>
evd_<opaque-id>
out_<opaque-id>
cap_<opaque-id>
```

Prefixes aid diagnostics but must not be relied upon as the sole type check.

### 4.4 Digests and content addressing

A digest string should include an algorithm identifier:

```text
sha256:<hex-or-defined-encoding>
```

A digest must identify:

- The exact bytes or canonical representation hashed.
- The canonicalization method where relevant.
- Whether the digest covers content, metadata, or both.

A Git commit ID alone does not identify an uncommitted working-tree state.

### 4.5 References

Common reference types include:

```ts
interface ArtifactReference {
  artifactId: string;
  kind: string;
  mediaType?: string;
  digest?: string;
  locator?: string;
  sizeBytes?: number;
  sensitivity?: "public" | "internal" | "sensitive" | "unknown";
}

interface CapabilityReference {
  capabilityId: string;
  version: string;
  providerInstanceId?: string;
  descriptorDigest?: string;
}

interface SourceReference {
  repositoryId: string;
  revision?: string;
  workingTreeFingerprint?: string;
  path: string;
  startLine?: number;
  endLine?: number;
  symbol?: string;
}
```

A `locator` is not automatically retrievable by every consumer. Access control and retention remain external concerns.

### 4.6 Budgets

A conceptual budget is:

```ts
interface ExecutionBudget {
  maxDurationMs?: number;
  maxExecutionAttempts?: number;
  maxPlanRevisions?: number;
  maxConcurrentTasks?: number;
  maxContextBytes?: number;
  maxCostAmount?: number;
  costCurrency?: string;
}
```

Budget behavior must be defined for partial completion and cancellation. Exceeding a budget must not trigger an unsafe fallback or silently remove required verification.

### 4.7 Limitations

```ts
interface ContextLimitation {
  code: string;
  message: string;
  affectedScope: string[];
  severity?: "info" | "warning" | "blocking";
  recoverable?: boolean;
  relatedEvidenceIds?: string[];
}
```

Machine-readable codes should be stable. Human-readable messages are not substitutes for codes.

## 5. `WorkRequest`

### 5.1 Purpose

`WorkRequest` preserves what was asked, which inputs were supplied, and which constraints apply.

It must not contain an inferred intent presented as a user-selected fact.

### 5.2 Conceptual structure

```ts
interface WorkRequest {
  requestId: string;
  workId: string;

  request: {
    text: string;
    inputs: Array<{
      inputId: string;
      role?: string;
      artifact: ArtifactReference;
    }>;
    desiredOutcome?: string;
  };

  source: {
    actorId?: string;
    hostId: string;
    submittedAt: string;
  };

  continuation?: {
    previousWorkId?: string;
    previousOutcomeId?: string;
    requestedFromState?: "latest" | "specified";
  };

  scope: {
    repositories: Array<{
      repositoryId: string;
      locator?: string;
      revision?: string;
    }>;
    paths?: string[];
    componentIds?: string[];
    existingWorkItemIds?: string[];
  };

  constraints: {
    requestedMaturity?:
      | "exploratory"
      | "experimental"
      | "validated"
      | "production_candidate"
      | "production";

    changeExpectation?:
      | "read_only"
      | "analysis_only"
      | "changes_allowed"
      | "changes_required"
      | "external_effect_requested"
      | "unknown";

    autonomyCeiling?: "R0" | "R1" | "R2" | "R3"; // Kit RiskBand; R3 ceiling is fixed, R4 is never a ceiling
    requiredStandards?: ArtifactReference[];
    budget?: ExecutionBudget;
    additionalConstraints?: string[];
  };

  idempotencyKey?: string;
  extensions?: Record<string, unknown>;
}
```

### 5.3 Semantics

- `request.text` preserves the original request.
- `desiredOutcome` may record an explicitly clarified outcome; it must not silently rewrite the original request.
- `continuation` requests discovery and reconciliation; it does not guarantee that prior evidence remains valid.
- Scope may be incomplete. Empty repository scope may mean discovery is needed, not that all repositories are authorized.
- `autonomyCeiling` limits what may be requested; it does not grant that level of authority.
- `requestedMaturity` expresses intent, not achieved maturity.
- Explicit constraints such as “do not modify” and “do not deploy” must be preserved even if intent inference suggests implementation.

### 5.4 Validation rules

- Exactly one stable `requestId` and `workId` must exist.
- Every input artifact must have a resolvable identity or an explicit unavailable-input limitation.
- Continuation references must not create unauthorized access to another work item.
- An idempotency replay must not create duplicate consequential work.
- A host must not elevate its own autonomy ceiling by modifying the serialized request.

## 6. `WorkIntentAssessment`

This is initially a supporting record associated with a work item.

```ts
interface WorkIntentAssessment {
  assessmentId: string;
  assessmentRevision: number;
  requestId: string;
  taxonomyVersion: string;

  hypotheses: Array<{
    intent: string;
    role:
      | "primary"
      | "prerequisite"
      | "secondary"
      | "requested_follow_up";
    objective: string;
    source: "explicit" | "inferred" | "continuation" | "discovered";
    confidence?: number;
    rationale: string;
    assumptions: string[];
    uncertainties: string[];
    dependsOn: string[];
  }>;

  changeExpectation: string;
  explicitConstraints: Array<{
    constraint: string;
    source: string;
  }>;

  clarificationRequired: boolean;
  clarificationQuestions: string[];

  assessor: {
    kind: "deterministic" | "model_assisted" | "human" | "hybrid";
    componentId: string;
    version?: string;
  };
}
```

Rules:

- Confidence is not authorization.
- Confidence must not be described as a calibrated probability without evaluation.
- Discovered objectives do not automatically expand the approved scope.
- Corrections create a new assessment revision.
- Unknown intent identifiers must not cause an automatic write-enabled fallback.

## 7. `WorkContextSnapshot`

### 7.1 Purpose

A context snapshot records what was discovered at a particular point, including incompleteness.

It is not a mutable bag into which every component writes arbitrary state.

### 7.2 Conceptual structure

```ts
interface WorkContextSnapshot {
  snapshotId: string;
  workId: string;
  requestId: string;
  capturedAt: string;

  repositoryState: RepositorySnapshot[];
  existingArtifacts: ArtifactReference[];
  projectStandards: ArtifactReference[];
  architectureContext: ArtifactReference[];
  relevantMemory: Array<{
    memoryReference: string;
    retrievedAt: string;
    relevanceRationale?: string;
    trustClassification?: string;
  }>;

  startingPoint:
    | "greenfield"
    | "existing_clean"
    | "existing_dirty"
    | "partial_implementation"
    | "existing_plan"
    | "open_pull_request"
    | "failed_ci"
    | "existing_prototype"
    | "production_incident"
    | "unknown";

  discoveryCompleteness: "complete" | "partial" | "unknown";
  limitations: ContextLimitation[];
  extensions?: Record<string, unknown>;
}
```

### 7.3 Snapshot rules

- A stored snapshot is immutable.
- New discovery creates a new snapshot.
- The snapshot records references and observations, not blanket authorization to use every referenced artifact.
- Memory references identify recalled information, not verified current facts.
- `discoveryCompleteness: "complete"` is valid only within an explicitly bounded discovery scope.
- Stale snapshots may support historical analysis but must not silently authorize execution against changed state.

## 8. `RepositorySnapshot`

### 8.1 Conceptual structure

```ts
interface RepositorySnapshot {
  repositoryId: string;
  componentIds?: string[];

  vcs?: {
    kind: "git" | "other" | "none";
    headRevision?: string;
    baseRevision?: string;
    branch?: string;
  };

  workingTree: {
    state: "clean" | "dirty" | "unknown" | "not_applicable";
    fingerprint?: string;
    fingerprintAlgorithm?: string;
    includesStaged: boolean;
    includesUnstaged: boolean;
    includesUntracked: boolean;
    includesIgnored: boolean;
    capturedAt?: string;
  };

  sourceArchiveDigest?: string;
  detectedStacks?: Array<{
    name: string;
    version?: string;
    confidence?: number;
  }>;

  limitations: ContextLimitation[];
}
```

### 8.2 Working-tree fingerprint requirements

The fingerprint design must document:

- Which file states and metadata are included.
- How paths and content are canonicalized.
- How submodules, generated files, and untracked files are treated.
- Whether ignored files are excluded and why.
- Performance and large-repository limits.
- Whether the fingerprint detects changes or merely identifies a captured state.

A fingerprint does not replace preserving the actual developer changes.

### 8.3 Revision-binding rules

Evidence and execution must distinguish:

- Head revision.
- Base revision.
- Existing dirty state.
- Changes made by the current work item.
- Changes made concurrently by the developer or another process.

An execution result must not claim that all current working-tree changes were produced by that execution.

## 9. `CapabilityDescriptor`

### 9.1 Purpose

The descriptor supports discovery and deterministic filtering. It does not prove trust, health, output correctness, or authorization.

### 9.2 Conceptual structure

```ts
interface CapabilityDescriptor {
  capabilityId: string;
  version: string;
  kind: string;
  displayName?: string;

  provider: {
    providerId: string;
    repository?: string;
    artifactDigest?: string;
  };

  support: {
    intents: string[];
    stacks?: Array<{
      name: string;
      versionRange?: string;
    }>;
    repositoryShapes?: string[];
  };

  inputs: Array<{
    name: string;
    type: string;
    required: boolean;
  }>;

  outputs: Array<{
    type: string;
    schemaRef?: string;
  }>;

  preconditions: string[];

  permissionRequests: {
    filesystemRead?: string[];
    filesystemWrite?: string[];
    subprocess?: boolean;
    network?: string;
    credentialClasses?: string[];
    externalEffects?: string[];
  };

  sideEffects: {
    persistentSourceChanges: boolean;
    externalEffects: boolean;
    description?: string;
  };

  evidenceProfile?: {
    outputTypes: string[];
    supportsRevisionBinding: boolean;
    knownLimitations?: string[];
  };

  discovery: {
    source: string;
    adapterProtocol?: string;
  };

  attestationReferences?: string[];
  fallbackHints?: string[];
  descriptorDigest?: string;
  extensions?: Record<string, unknown>;
}
```

### 9.3 Descriptor invariants

- Identity and version identify immutable metadata.
- Identical identity and version with different content is an integrity conflict.
- Permission declarations are requests or descriptions, not grants.
- Trust must be derived from recognized attestations and local policy.
- `fallbackHints` are advisory and must not bypass a new resolution and policy decision.
- Undeclared effects discovered during execution must be reported and may make results unacceptable.
- Unknown descriptors or schema versions must not be treated as safe by default.

## 10. `WorkPlan`

### 10.1 Purpose

A work plan describes the current intended approach without becoming a rigid lifecycle state machine.

### 10.2 Conceptual structure

```ts
interface WorkPlan {
  planId: string;
  planRevision: number;
  workId: string;
  requestId: string;
  contextSnapshotId: string;

  supersedes?: {
    planRevision: number;
    reason: string;
  };

  recipeReferences?: Array<{
    recipeId: string;
    version: string;
  }>;

  tasks: WorkTask[];
  verification: VerificationProfile;
  approvalRequirements: ApprovalRequirement[];
  expectedArtifacts: Array<{
    kind: string;
    required: boolean;
    description?: string;
  }>;

  budget?: ExecutionBudget;
  planningLimitations: ContextLimitation[];
  extensions?: Record<string, unknown>;
}
```

### 10.3 `WorkTask`

```ts
interface WorkTask {
  taskId: string;
  objective: string;
  dependsOn: string[];

  scope: {
    repositoryIds: string[];
    componentIds?: string[];
    paths?: string[];
    exclusions?: string[];
  };

  inputReferences: string[];
  expectedOutputs: Array<{
    type: string;
    required: boolean;
  }>;

  capabilityNeeds: Array<{
    outputType?: string;
    capabilityKind?: string;
    intent?: string;
    required: boolean;
  }>;

  actionCeiling: "R0" | "R1" | "R2" | "R3"; // Kit RiskBand; R3 ceiling is fixed, R4 is never a ceiling
  claimIds: string[];

  concurrencyGroup?: string;
  retryPolicy?: {
    maxAttempts: number;
    automaticRetryAllowed: boolean;
    uncertainSideEffectRetryAllowed: false;
  };
}
```

### 10.4 `VerificationProfile`

```ts
interface VerificationProfile {
  claims: Array<{
    claimId: string;
    statement: string;
    requiredForCompletion: boolean;
    acceptedEvidenceTypes: string[];
    applicability?: string;
  }>;
}
```

Claims must be concrete enough to evaluate.

Weak claim:

```text
Quality is good.
```

Stronger claim:

```text
The focused regression test exercises the reported defect and passes
against the resulting repository state.
```

### 10.5 `ApprovalRequirement`

An approval requirement in a plan is anticipated, not an approval grant.

```ts
interface ApprovalRequirement {
  requirementId: string;
  taskId?: string;
  reason: string;
  actionDescription: string;
  riskBand: "R0" | "R1" | "R2" | "R3" | "R4"; // Kit RiskBand
  policyReference?: string;
  resolution: "pending" | "satisfied" | "denied" | "not_required";
}
```

Where the exact payload or target is not yet known, the requirement must remain provisional.

### 10.6 Plan invariants

- `planRevision` increases under the single work-projection writer.
- Task IDs remain stable across plan revisions where their identity and objective remain unchanged.
- Task dependencies must form a valid graph; the initial implementation should require a directed acyclic graph.
- Dependency references must exist.
- A task may not exceed the work request’s constraints or policy ceiling.
- A skipped or removed task does not cause its claims to pass.
- Replanning must preserve execution and evidence history.
- Independent write tasks require explicit concurrency safety.
- Approval requirements must be reevaluated after material plan changes.

## 11. `ExecutionRequest`

### 11.1 Purpose

`ExecutionRequest` defines the bounded dispatch contract between orchestration and an execution provider.

It is not itself a security token. The dispatcher and executor must validate the referenced authority through trusted mechanisms.

### 11.2 Conceptual structure

```ts
interface ExecutionRequest {
  executionId: string;
  attemptId: string;
  workId: string;
  taskId: string;

  planId: string;
  planRevision: number;
  requestDigest: string;

  objective: string;
  contextSnapshotId: string;
  inputArtifacts: ArtifactReference[];

  repositoryScopes: Array<{
    repositoryId: string;
    allowedPaths?: string[];
    expectedHeadRevision?: string;
    expectedWorkingTreeFingerprint?: string;
  }>;

  selectedCapabilities: CapabilityReference[];
  resolutionId?: string;

  authorization: {
    policyDecisionIds: string[];
    approvalIds: string[];
    permittedOperations: string[];
    deniedOperations: string[];
  };

  expectedOutputs: Array<{
    type: string;
    required: boolean;
  }>;

  sideEffectProfile: {
    localWritesAllowed: boolean;
    externalEffectsAllowed: boolean;
    sideEffectClass: "none" | "idempotent" | "reversible" | "consequential" | "unknown";
  };

  idempotency?: {
    key?: string;
    knownPriorAttemptIds: string[];
  };

  checkpointRequirements?: {
    required: boolean;
    intervalMs?: number;
  };

  budget: ExecutionBudget;
  timeoutMs?: number;
}
```

### 11.3 Dispatch invariants

- The request binds to exact work, task, plan, attempt, repository, and context identities.
- `requestDigest` covers the material execution instructions and scope.
- Capabilities and permissions must be revalidated at dispatch.
- Secrets must not be embedded in ordinary context or artifact fields.
- A new retry uses a new `attemptId`.
- External effects require exact target information before authorization.
- An approval for an earlier action does not authorize a materially changed request.
- Stale repository fingerprints must cause reconciliation or replanning rather than blind execution.

## 12. `ExecutionResult`

### 12.1 Purpose

The result reports what the runtime observed and did. It does not determine governed work completion.

### 12.2 Conceptual structure

```ts
interface ExecutionResult {
  executionId: string;
  attemptId: string;
  workId: string;
  taskId: string;
  requestDigest: string;

  status:
    | "succeeded"
    | "failed"
    | "cancelled"
    | "timed_out"
    | "uncertain";

  startedAt?: string;
  finishedAt?: string;

  provider: {
    providerId: string;
    providerVersion?: string;
    providerInstanceId?: string;
  };

  capabilitiesUsed: CapabilityReference[];

  actions: Array<{
    actionId: string;
    description: string;
    effectState: "observed" | "not_performed" | "uncertain";
    targetReference?: string;
    actionDigest?: string;
  }>;

  repositoryResults: Array<{
    repositoryId: string;
    resultingHeadRevision?: string;
    resultingWorkingTreeFingerprint?: string;
    changedArtifactIds: string[];
  }>;

  artifacts: ArtifactReference[];
  evidenceIds: string[];
  checkpointReferences: string[];

  errors: Array<{
    code: string;
    message: string;
    retryable?: boolean;
  }>;

  limitations: ContextLimitation[];
  recommendedNextSteps: string[];
}
```

### 12.3 Result semantics

- `succeeded` means the provider completed its execution objective; it does not mean all work claims passed.
- `uncertain` is required when the provider cannot establish whether a material side effect occurred.
- A timed-out external operation must not automatically be reported as not performed.
- `recommendedNextSteps` are advisory.
- Evidence referenced by the result still requires schema, provenance, freshness, and applicability evaluation.
- Providers must disclose material internal capability substitutions.

## 13. `EvidenceEnvelope`

### 13.1 Purpose

`EvidenceEnvelope` preserves evidence provenance, applicability, and limitations.

It is a container for observations, not a universal assertion of success.

### 13.2 Conceptual structure

```ts
interface EvidenceEnvelope {
  evidenceId: string;
  workId?: string;
  requestId?: string;
  taskId?: string;
  executionId?: string;
  attemptId?: string;

  type: string;
  producedAt: string;

  source: {
    componentId: string;
    componentVersion?: string;
    capability?: CapabilityReference;
    actorId?: string;
  };

  subject: {
    repositoryId?: string;
    componentId?: string;
    revision?: string;
    workingTreeFingerprint?: string;
    artifact?: ArtifactReference;
    contextSnapshotId?: string;
    environmentFingerprint?: string;
  };

  method?: {
    kind: string;
    commandReference?: string;
    toolVersion?: string;
    inputArtifacts?: ArtifactReference[];
  };

  observation: {
    outcome:
      | "observed"
      | "passed"
      | "failed"
      | "inconclusive"
      | "unavailable";
    summary: string;
    resultRef?: ArtifactReference;
    inlineResult?: unknown;
  };

  validity?: {
    observedAt: string;
    validUntil?: string;
    supersedesEvidenceIds?: string[];
  };

  limitations: string[];
  integrityDigest?: string;
  extensions?: Record<string, unknown>;
}
```

### 13.3 Evidence rules

- A producer cannot make evidence authoritative merely by setting `outcome: "passed"`.
- The result must apply to the identified subject and revision.
- `inlineResult` must have size and sensitivity limits; large results belong in artifact storage.
- Commands must avoid including credentials or secret-bearing environment variables.
- Environment identity is required where it materially affects interpretation.
- A clean scan is evidence within scanner scope, not proof that no vulnerability exists.
- An unavailable check should normally produce a limitation or availability observation, not passing test evidence.
- Evidence remains immutable. Corrections create a new evidence record with an explicit relationship.

### 13.4 Evidence freshness

Evidence may become stale when:

- The source revision changes.
- The working tree changes in a relevant scope.
- The test environment changes.
- The artifact being assessed changes.
- The tool version materially affects compatibility.
- A previously trusted producer is revoked.
- The defined validity interval expires.

Staleness does not necessarily delete evidence; it limits which current claims it can support.

## 14. `ClaimAssessment`

```ts
interface ClaimAssessment {
  claimId: string;
  statement: string;

  state:
    | "passed"
    | "failed"
    | "not_run"
    | "inconclusive"
    | "not_applicable";

  supportingEvidenceIds: string[];
  contradictingEvidenceIds: string[];

  rationale: string;
  limitations: string[];

  assessedAt: string;
  assessedBy: {
    componentId: string;
    componentVersion?: string;
  };
}
```

Rules:

- `not_run` and `inconclusive` must not be serialized or displayed as `passed`.
- `not_applicable` requires a rationale.
- Policy-mandated claims cannot be made `not_applicable` by an executor or planner without authority.
- Conflicting evidence must be reported rather than silently selecting the favorable record.
- Claim assessment belongs to governance, although it may use deterministic evaluators and reviewer input.

## 15. `WorkOutcome`

### 15.1 Purpose

`WorkOutcome` provides the authoritative outcome revision for a work item, including partial and negative results.

### 15.2 Conceptual structure

```ts
interface WorkOutcome {
  outcomeId: string;
  outcomeRevision: number;
  workId: string;
  requestId: string;
  planId: string;
  planRevision: number;

  status:
    | "proposed"
    | "ready"
    | "active"
    | "waiting"
    | "partially_completed"
    | "completed"
    | "abandoned"
    | "failed";

  maturity:
    | "exploratory"
    | "experimental"
    | "validated"
    | "production_candidate"
    | "production"
    | "not_applicable";

  summary: string;
  artifacts: ArtifactReference[];
  claimAssessments: ClaimAssessment[];

  componentOutcomes: Array<{
    repositoryId?: string;
    componentId?: string;
    status: string;
    summary: string;
    artifactIds: string[];
    evidenceIds: string[];
    limitations: string[];
  }>;

  blockers: Array<{
    code: string;
    description: string;
    waitingOn?: string;
  }>;

  actionsNotPerformed: string[];
  limitations: ContextLimitation[];

  continuation?: {
    resumable: boolean;
    requiredInputs: string[];
    recommendedNextStep?: string;
  };

  recordedAt: string;
}
```

### 15.3 Completion invariants

An outcome may be `completed` only when:

- The requested deliverable or intended investigation result exists.
- All required completion claims are `passed` or legitimately `not_applicable`.
- No required task, approval, or component remains unresolved.
- Component outcomes support the aggregate result.
- Claimed maturity is supported by evidence.
- Remaining limitations do not invalidate the completion statement.

### 15.4 Partial and negative outcomes

- Useful artifacts with unresolved required scope produce `partially_completed`.
- An experiment that disproves its hypothesis may be `completed` at `experimental` maturity.
- An implementation with unavailable required tests is not fully verified merely because code was produced.
- `actionsNotPerformed` should identify operations such as merge, deployment, publication, or production access that were not carried out.
- `production` maturity requires authoritative delivery or operational evidence; source changes and local tests are insufficient.

## 16. Supporting integration contracts

### 16.1 `CapabilityResolution`

A resolution record should include:

- Resolution ID and work/task correlation.
- Context and resolution-request fingerprints.
- Registry, taxonomy, and resolver versions.
- Selected exact capability versions.
- Candidate rejection codes.
- Runtime-status references.
- Policy-decision references where applicable.
- Alternatives and fallback history.
- Ranker identity.
- Limitations.
- Creation and expiry times.

A resolution is an expiring selection decision, not an execution grant.

### 16.2 `CapabilityRuntimeStatus`

Required fields include:

- Capability and provider-instance identity.
- Status.
- Observation source.
- Observation time.
- Expiry.
- Supported protocol versions.
- Degraded functions.
- Non-sensitive error classification.

Health records must be separate from static descriptors.

### 16.3 `PolicyDecision`

A policy decision should identify:

```text
Decision ID
Actor and host
Requested action and digest
Repository, resource, and external target
Effect: allow, deny, or require_approval
Policy version
Constraints
Reason codes
Decision time and expiry
Relevant context or plan revision
```

Policy decisions must not be constructed by untrusted executors to authorize themselves.

### 16.4 `ApprovalRecord`

An approval record should identify:

```text
Approval ID
Approval requirement or policy decision
Approver identity and authority
Decision: granted or denied
Exact action payload or digest
Repository and resource scope
External target, where relevant
Diff or artifact digest, where relevant
Granted and expiration times
Material conditions
Revocation information
```

A materially changed action requires a new policy evaluation and may require new approval.

### 16.5 `WorkProgress`

Work progress is a derived read model containing:

- Work ID and projection revision.
- Work status.
- Current plan revision.
- Task summaries.
- Active execution attempts.
- Blockers and waiting conditions.
- Latest outcome reference.
- Update time.

Consumers must not treat a stale progress view as proof of current state.

### 16.6 `WorkEvent`

A conceptual event includes:

```ts
interface WorkEvent {
  eventId: string;
  eventType: string;
  eventVersion: string;
  occurredAt: string;

  workId: string;
  taskId?: string;
  executionId?: string;
  attemptId?: string;

  planRevision?: number;
  projectionRevision?: number;

  actorId?: string;
  producerId: string;

  correlationId: string;
  causationId?: string;

  subjectReference?: string;
  payloadReference?: ArtifactReference;
  evidenceIds?: string[];
}
```

Event consumers must tolerate duplicates and replay. Transport-specific ordering guarantees must be documented rather than assumed.

### 16.7 `WorkflowRecipe`

A portable recipe should declare:

- Recipe ID, version, and schema version.
- Supported intents and starting points.
- Parameters.
- Proposed task templates.
- Required and optional outputs.
- Common claims.
- Decision points.
- Default maturity assumptions.
- Policy-neutral action requirements.
- Compatibility and deprecation information.

A recipe proposes a plan; it does not execute itself or override policy.

## 17. Versioning and compatibility

### 17.1 Versioning model

Each contract package and schema should use explicit semantic versioning with documented compatibility rules.

| Change | Expected classification |
|---|---|
| Documentation clarification without semantic change | Patch |
| Correcting examples or validation messages without changing valid data | Patch |
| Adding an optional field within agreed forward-compatibility rules | Minor |
| Adding a new optional contract or profile | Minor |
| Removing or renaming a field | Major |
| Changing a field’s meaning | Major |
| Making an optional field required | Major |
| Narrowing a type or enum in a way that rejects previously valid data | Major |
| Adding an enum value that existing consumers cannot safely handle | Major unless the contract’s unknown-value rules explicitly support it |
| Changing authorization, evidence, or completion semantics | Major and security review |

### 17.2 Version negotiation

Components should exchange:

- Supported contract kinds.
- Supported versions.
- Supported profiles.
- Required extensions.
- Protocol adapter version.

No component should silently downgrade to a contract lacking required policy, provenance, or evidence fields.

### 17.3 Unknown fields

The implementation must choose and document a consistent policy:

- Closed core objects should reject unrecognized non-namespaced fields during strict validation.
- Namespaced `extensions` may carry additional information.
- Consumers must ignore unknown optional extensions only when doing so does not change safety semantics.
- Security-critical unknown extensions must cause rejection or an explicit unsupported-contract result.

Forward compatibility must not be implemented by ignoring every validation error.

### 17.4 Unknown enum values

Unknown values must not default to:

- Allowed.
- Healthy.
- Trusted.
- Passed.
- Completed.
- Production.
- Side effect absent.

Safe behavior depends on the field:

- Unknown work status → unrecognized state requiring reconciliation.
- Unknown claim state → not established.
- Unknown capability status → unavailable or unknown for dispatch purposes.
- Unknown policy effect → deny or require authoritative review.
- Unknown maturity → no maturity claim.

### 17.5 Stored-data migration

Persisted records must retain their original contract version.

Migration tooling should:

- Read old versions explicitly.
- Produce new records without falsifying history.
- Preserve original IDs and references where possible.
- Record migration provenance.
- Avoid converting legacy success flags into verified claims automatically.
- Support rollback or document why rollback is impossible.

## 18. Validation pipeline

Every public contract boundary should apply the relevant stages:

```text
1. Syntax and size validation
2. Contract kind and version recognition
3. Schema validation
4. Identifier and reference validation
5. Cross-field invariant validation
6. Authentication and producer-identity verification
7. Trust and provenance evaluation
8. Policy and scope evaluation
9. Freshness and revision evaluation
10. Domain-specific acceptance
```

Schema validation alone is insufficient.

### 18.1 Cross-field examples

Validators should reject or flag:

- A completed outcome with a required claim `not_run`.
- A production maturity claim without delivery evidence.
- An execution result whose request digest differs from the dispatched request.
- A plan containing missing dependency references.
- A retry reusing a prior attempt ID.
- An execution result claiming capabilities that were not authorized or disclosed.
- An approval whose action digest does not match the proposed action.
- Evidence bound to a different revision without an applicability explanation.
- An aggregate completed outcome with a failed required component.
- A descriptor declaring no external effects while requesting deployment permissions.
- An intent assessment overriding an explicit read-only constraint.

## 19. Persistence and authority

### 19.1 Proposed state ownership

| Record or state | Authoritative writer |
|---|---|
| Work projection and status | Kit work-orchestration authority |
| Intent-assessment acceptance | Kit, with developer correction |
| Plan revisions | Kit |
| Execution requests | Kit dispatch boundary |
| Runtime checkpoints and process state | Execution provider |
| Execution results | Execution provider, validated by Kit |
| Evidence records | Producing provider; acceptance evaluated by Kit |
| Claim assessments and work outcomes | Kit |
| Durable memory | Agent Memory Kit |
| Host presentation state | Host adapter |
| Capability descriptors | Publishing provider after registry validation |
| Runtime health observations | Provider or runtime observer |
| Policy decisions | Designated policy authority |
| Approval records | Designated approval authority |
| Release state | Designated release authority |

### 19.2 Single-writer and concurrency requirements

The work projection needs:

- A single authoritative writer or an equivalent consensus mechanism.
- Projection revisions.
- Optimistic concurrency or transactional updates.
- Idempotency keys for repeated commands.
- Explicit stale-command handling.
- Durable recovery behavior.

Execution providers may run concurrently, but they cannot concurrently overwrite lifecycle state.

### 19.3 Event persistence

The initial implementation may use:

- Transactional work-state updates.
- An append-only local journal.
- A transactional outbox for notifications.

A distributed broker is not required for the first vertical slice.

The event stream must not be independently edited to change current work status.

## 20. Artifact and evidence storage

### 20.1 Artifact metadata

Artifacts should record, as applicable:

- Artifact ID and kind.
- Media type.
- Size.
- Digest.
- Creation time.
- Producer.
- Source revision or execution attempt.
- Sensitivity classification.
- Retention class.
- Encryption or access-control reference.

### 20.2 Storage requirements

The storage design should support:

- Content integrity.
- Access control.
- Bounded size.
- Retention and deletion policy.
- Redaction where appropriate.
- Recovery after process interruption.
- Detection of missing artifacts.
- Separation between artifact existence and evidence acceptance.

A local content-addressed store is sufficient for early slices if it satisfies these requirements.

## 21. Security and privacy

### 21.1 Sensitive information

Contracts must not require:

- Access tokens.
- Private keys.
- Session cookies.
- Unredacted credentials.
- Secret-bearing environment dumps.
- Unnecessary personal information.
- Full proprietary source in remote routing metadata.

Secret references should use a controlled provider abstraction and should be resolved only at the authorized execution boundary.

### 21.2 Untrusted data

Source files, repository instructions, memory, issue text, logs, tool descriptions, and evidence payloads may contain adversarial instructions.

Schema validation must treat them as data, not authority.

### 21.3 Error reporting

Errors should expose:

- Stable error codes.
- Safe human-readable summaries.
- Retryability where known.
- Related record IDs.

They should not expose secrets, sensitive paths, private tokens, or unnecessary stack traces across trust boundaries.

### 21.4 Integrity and authenticity

Depending on deployment risk, use:

- Authenticated local IPC.
- TLS and authenticated service identity.
- Signed artifact or descriptor provenance.
- Content digests.
- Protected approval storage.
- Revocation and expiry checks.

An unsigned digest detects accidental mismatch but does not establish publisher authenticity by itself.

## 22. Legacy workflow compatibility

Where repository inspection confirms existing `app`, `feature`, `fix`, `refactor`, and `review` entry points, adapters may use the following conceptual mapping:

| Legacy entry point | Possible universal interpretation |
|---|---|
| `feature` | `develop.new_feature` or `develop.feature_expansion`, according to current state |
| `fix` | `develop.defect_fix`, with investigation as needed |
| `refactor` | `improve.refactoring` |
| `review` | Appropriate `review.*` activity based on the reviewed artifact |
| `app` | Composite greenfield objective; no single intent label should be assumed |

Adapter requirements:

1. Preserve explicit legacy behavior during migration.
2. Map legacy run IDs to universal work IDs.
3. Prevent two writers from owning the same lifecycle state.
4. Preserve existing artifacts and evidence references.
5. Avoid translating a legacy “done” flag directly into `completed`.
6. Reconstruct claims from available evidence or mark them unverified.
7. Preserve dirty-worktree information.
8. Provide an explicit rollback path that retains governance.

The mapping must be validated against actual source and tests before implementation.

## 23. Illustrative request and outcome

### 23.1 Request

```json
{
  "requestId": "req_01EXAMPLE",
  "workId": "wrk_01EXAMPLE",
  "request": {
    "text": "Explain how authentication works. Do not modify files.",
    "inputs": []
  },
  "source": {
    "hostId": "example-host",
    "submittedAt": "2027-01-15T10:00:00Z"
  },
  "scope": {
    "repositories": [
      {
        "repositoryId": "example-application"
      }
    ]
  },
  "constraints": {
    "requestedMaturity": "exploratory",
    "changeExpectation": "read_only",
    "autonomyCeiling": "R0"
  }
}
```

The timestamp and identifiers are illustrative only.

### 23.2 Outcome

```json
{
  "outcomeId": "out_01EXAMPLE",
  "outcomeRevision": 1,
  "workId": "wrk_01EXAMPLE",
  "requestId": "req_01EXAMPLE",
  "planId": "plan_01EXAMPLE",
  "planRevision": 1,
  "status": "completed",
  "maturity": "exploratory",
  "summary": "The authentication flow was traced through the available source and configuration.",
  "artifacts": [
    {
      "artifactId": "artifact_explanation",
      "kind": "code-explanation",
      "mediaType": "text/markdown",
      "digest": "sha256:example"
    }
  ],
  "claimAssessments": [
    {
      "claimId": "claim_source_grounding",
      "statement": "Material explanation statements are grounded in identified source or configuration.",
      "state": "passed",
      "supportingEvidenceIds": [
        "evd_source_trace"
      ],
      "contradictingEvidenceIds": [],
      "rationale": "The explanation includes source references for each material stage.",
      "limitations": [
        "Runtime-only middleware behavior was not observed."
      ],
      "assessedAt": "2027-01-15T10:02:00Z",
      "assessedBy": {
        "componentId": "kit-outcome-evaluator"
      }
    }
  ],
  "componentOutcomes": [
    {
      "repositoryId": "example-application",
      "status": "completed",
      "summary": "Read-only explanation completed.",
      "artifactIds": [
        "artifact_explanation"
      ],
      "evidenceIds": [
        "evd_source_trace"
      ],
      "limitations": []
    }
  ],
  "blockers": [],
  "actionsNotPerformed": [
    "Source modification",
    "Test execution",
    "Deployment"
  ],
  "limitations": [
    {
      "code": "runtime_behavior_not_observed",
      "message": "The explanation is based on static repository evidence.",
      "affectedScope": [
        "runtime-only behavior"
      ],
      "severity": "info"
    }
  ],
  "continuation": {
    "resumable": true
  },
  "recordedAt": "2027-01-15T10:02:00Z"
}
```

This example completes an explanation, not a software change. Test execution is correctly reported as not performed rather than passed.

## 24. Initial implementation slices

### Slice T1 — Core read-only schemas

Implement:

- Common identifiers and references.
- `WorkRequest`.
- `WorkContextSnapshot`.
- Minimal `RepositorySnapshot`.
- Minimal `WorkPlan`.
- Minimal `CapabilityDescriptor`.
- `EvidenceEnvelope`.
- `WorkOutcome`.
- JSON Schema validation.
- Typed generation or static type-conformance checks.
- Valid and invalid fixtures.

Prove:

- A read-only explanation can be represented without feature workflow fields.
- Limitations and unperformed actions remain explicit.
- A completed explanation does not imply test execution or production readiness.

### Slice T2 — Execution and outcome integrity

Implement:

- `ExecutionRequest`.
- `ExecutionResult`.
- Policy and approval references.
- Claim assessments.
- Repository-result fingerprints.
- Cross-field validators.

Prove:

- Execution success cannot automatically produce work completion.
- Missing required verification prevents unsupported completion.
- A changed action digest invalidates the prior approval binding.
- A failed required component prevents aggregate completion.

### Slice T3 — Persistence and recovery

Implement:

- Versioned work projection.
- Immutable plan and outcome revisions.
- Attempt identity.
- Idempotency protection.
- Append-only journal or outbox.
- Stored-contract version migration fixtures.

Prove:

- Duplicate commands do not create duplicate work or attempts.
- Recovery does not rewrite prior results.
- Stale projection updates are rejected.
- Uncertain external side effects remain uncertain.

### Slice T4 — Routing and cross-process contracts

Implement only when required:

- `CapabilityResolution`.
- `CapabilityRuntimeStatus`.
- `PolicyDecision`.
- `ApprovalRecord`.
- `WorkEvent`.
- `WorkProgress`.

Prove:

- Duplicate and replayed events do not corrupt state.
- Unknown health and policy values fail safely.
- Stale progress views are identifiable.
- Events do not become a competing lifecycle authority.

### Slice T5 — Legacy adapters and recipe publication

Implement:

- One audited legacy workflow adapter.
- Identity mapping.
- Evidence and outcome translation.
- Optional portable recipe contract after at least two recipes require it.

Prove:

- Existing entry points remain compatible.
- No second work-state writer appears.
- Legacy success is not automatically promoted to verified completion.
- Recipe changes do not alter policy or authorization.

## 25. Contract test suite

The acceptance suite should include:

### 25.1 Schema fixtures

- Minimum valid records.
- Complete valid records.
- Missing required fields.
- Wrong field types.
- Invalid timestamps and digests.
- Unknown contract versions.
- Unknown enum values.
- Unsupported extensions.
- Oversized inline payloads.
- Sensitive-field leakage fixtures.

### 25.2 Invariant tests

- Cyclic plan dependencies.
- Missing task dependencies.
- Duplicate task IDs.
- Conflicting scope constraints.
- Attempt-ID reuse.
- Request-digest mismatch.
- Revision-mismatched evidence.
- Expired approval.
- Approval action mismatch.
- Required claim `not_run` with completed outcome.
- Production maturity without production evidence.
- Component failure hidden by aggregate completion.
- Descriptor effect and permission contradictions.

### 25.3 Compatibility tests

- Previous-version fixtures.
- Current-version round trips.
- Unknown optional extension handling.
- Unknown mandatory extension rejection.
- Legacy adapter mappings.
- Stored-record migration.
- SDK and schema type-conformance checks.

### 25.4 Property and concurrency tests

Where practical, generate records to verify:

- No valid plan contains unresolved dependency references.
- No retry mutates an earlier attempt.
- No claim state can be widened to passed without supporting assessment.
- Stale projection writes are rejected.
- Duplicate idempotent commands return a consistent result.
- Serialization and parsing preserve identifiers, timestamps, and digests.

## 26. Acceptance criteria

The contract architecture is ready for broader ecosystem adoption only when:

1. Canonical schemas and generated types cannot drift without detection.
2. Every public record has explicit contract identity and version.
3. Work, request, plan, task, execution, attempt, evidence, and outcome identities are distinguishable.
4. Work status, execution status, claim state, and maturity remain independent.
5. Context snapshots are immutable and record discovery limitations.
6. Dirty repository state can be represented without claiming ownership of existing changes.
7. Plans support multiple tasks, repositories, and proportional verification.
8. Capability descriptors do not imply health, trust, or authorization.
9. Execution requests bind exact scope, context, plan, capabilities, and authorization references.
10. Execution results report uncertain side effects honestly.
11. Evidence records include provenance, subject, revision, and limitations where relevant.
12. Claim assessments distinguish passed, failed, not run, inconclusive, and not applicable.
13. Completion cannot be derived solely from successful task execution.
14. Aggregate outcomes cannot conceal unresolved required components.
15. Experimental negative results can be represented as successful experiments.
16. Approvals bind to material action scope and become stale when that scope changes.
17. Unknown values fail safely and never default to allowed, passed, or production.
18. Stored records retain their original versions and migration provenance.
19. Events and progress views do not become competing lifecycle authorities.
20. Sensitive data is excluded from ordinary contract payloads and remote routing metadata.
21. Legacy adapters preserve compatibility without introducing another state writer.
22. All advertised profiles pass executable contract and integration fixtures.

## 27. Dependencies on other documents

| Document | Contract dependency |
|---|---|
| `UNIVERSAL_WORK_ORCHESTRATION.md` | Defines state transitions, planning, execution, recovery, and outcome semantics |
| `WORK_INTENT_TAXONOMY.md` | Supplies versioned intent identifiers and assessment semantics |
| `CAPABILITY_DISCOVERY_AND_ROUTING.md` | Defines descriptor, runtime status, resolution, and dispatch-revalidation behavior |
| `ADAPTIVE_WORKFLOW_RECIPES.md` | Defines recipe templates and required claim patterns |
| `DEVELOPER_CONTEXT_AND_REPOSITORY_CATALOG.md` | Defines repository, component, and freshness references |
| `CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md` | Defines which boundaries use SDK, CLI, events, or MCP adapters |
| `GOVERNANCE_AND_AUTONOMY_MODEL.md` | Defines policy decisions, approval binding, and authority enforcement |
| `ECOSYSTEM_MIGRATION_MAP.md` | Defines concrete legacy mappings after repository audit |
| `ACCEPTANCE_AND_EVALUATION_PLAN.md` | Defines executable schema, compatibility, and integration tests |

## 28. Open design decisions

The following require implementation experiments and repository inspection:

- Canonical schema-package name and module layout.
- Exact JSON Schema dialect and validation library.
- Identifier-generation and persistence format.
- Working-tree fingerprint algorithm and performance limits.
- Artifact-store interface and retention model.
- Work-projection storage technology.
- Transactional journal or outbox implementation.
- Canonicalization and signing requirements for approvals.
- Contract negotiation mechanism across SDK, CLI, and MCP adapters.
- Which fields are mandatory in each initial profile.
- Which legacy fields can be mapped without losing behavior.
- Data-residency and redaction requirements for external providers.
- Migration and rollback support for existing work records.

These decisions should be made after the first executable fixtures expose actual interoperability requirements.

## 29. Summary

The universal contracts provide a common language without creating shared ownership of every state.

Their most important distinctions are:

- A request is not an inferred intent.
- A context snapshot is not current authority.
- A capability descriptor is not trust or availability.
- A plan is not permission.
- An execution result is not work completion.
- Evidence is not automatically an accepted claim.
- A completed task is not necessarily a completed outcome.
- An event is not an independent lifecycle database.
- A successful experiment is not necessarily production software.
- A valid schema is not proof of authenticity or safety.

The initial implementation should publish only the contracts needed by working vertical slices, test their invariants aggressively, and expand the public surface only when real integrations require it.

## Inspected baseline (2026-12-21)

Added after inspection of the default branches listed in [Code Baseline](CODE_BASELINE.md) §1. The text above this section was not re-read line by line; where it calls something unimplemented that this section shows on `main`, this section is the current record.

**On `main` today.** Of the 18 contracts proposed here, 15 have an existing equivalent to extend or reuse; three (`CapabilityDescriptor`, `WorkProgress`, `WorkOutcome`) have none for the 21 non-governed kinds; none supports more than one repository per request. The full mapping, with file paths, is [Code Baseline](CODE_BASELINE.md) §4.

**Canonical owner.** `@agentic-sdlc-kit/contracts`.

**Dependencies.** Q5, decided 2026-12-21: only `CapabilityDescriptor`, `WorkProgress` and `WorkOutcome` are new contracts; the other 15 extend or reuse what section 4 of [Code Baseline](CODE_BASELINE.md) maps. `WP-D1-CONTRACT-FOUNDATION.md` records six schemas that were added to this branch and removed.

**Migration strategy.** Versioned additions to existing schemas (`WORK_ROUTE_SCHEMA_VERSION` 1 → 2), old readers kept; Nexum moves from its structural mirror of `OrchestrationPort` (`nexum` `src/orchestration/kit-orchestration-port.ts`) to the published package so a contract change fails its build.

**Acceptance criteria.**

1. Each new contract cites the existing schema it extends, or states why none fits.
2. A v1 `WorkRoute` still validates after any v2 change.
3. No contract duplicates `AutonomyDecision`, `ApprovalDecisionSchema` or `EvidenceCheckRecord`.
