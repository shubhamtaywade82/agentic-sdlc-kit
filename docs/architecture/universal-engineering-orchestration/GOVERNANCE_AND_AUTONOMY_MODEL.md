# Governance and Autonomy Model

**Document status:** Draft for architecture, security, and engineering review  
**Proposed canonical owner:** `agentic-sdlc-kit`  
**Depends on:** `ECOSYSTEM_PRODUCT_VISION.md`, `UNIVERSAL_WORK_ORCHESTRATION.md`, `WORK_INTENT_TAXONOMY.md`, `CAPABILITY_DISCOVERY_AND_ROUTING.md`, `UNIVERSAL_WORK_CONTRACTS.md`, `ADAPTIVE_WORKFLOW_RECIPES.md`, `DEVELOPER_CONTEXT_AND_REPOSITORY_CATALOG.md`, `CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md`  
**Implementation status:** Proposed; no policy enforcement, sandbox, approval, or audit capability is claimed to exist until demonstrated by executable tests  
**Evidence boundary:** Existing policy checks, execution paths, completion gates, host controls, and release protections must be established through source inspection and runtime verification

## 1. Purpose

This document defines how the ecosystem permits useful engineering work while maintaining enforceable control over consequential actions and trustworthy completion claims.

It distinguishes three concerns that are often incorrectly combined:

1. **Engineering guidance:** Recommended practices, patterns, skills, and procedures.
2. **Quality requirements:** Claims and evidence needed to support a particular result or maturity claim.
3. **Authorization requirements:** Permission to perform an action with a defined scope and effect.

A fourth category is also required:

4. **Engineering or product decisions:** Material choices that require developer, product, architectural, or operational input but are not necessarily security approvals.

The model must ensure that:

- Safe investigation does not require feature-development ceremony.
- Reversible local work can proceed within authorized scope.
- Missing optional capabilities degrade gracefully.
- Missing required evidence does not become successful evidence.
- Human or system approval is not fabricated, inherited improperly, or bypassed through delegation.
- Execution success does not independently establish governed completion.
- Production maturity is supported by authoritative delivery evidence.
- A blocked consequential action does not unnecessarily block unrelated safe work.

Governance must guide and constrain work without becoming an indiscriminate obstacle to legitimate engineering.

## 2. Goals

### G1 — Enforce action-based authorization

Authorization must be based on the actual proposed action, its effects, its target, and its context—not merely on task labels such as “feature,” “fix,” “POC,” or “incident.”

### G2 — Apply least privilege

Every execution attempt should receive only the repository, filesystem, process, network, credential, provider, and external-target access necessary for its bounded task.

### G3 — Preserve developer autonomy for safe work

Read-only inspection, analysis, design, and authorized reversible local work should proceed without unnecessary approval requests.

### G4 — Keep policy independent of intent inference

Neither a model nor a natural-language request can grant itself authority by classifying work as low risk, urgent, experimental, or previously approved.

### G5 — Bind approvals to exact actions

An approval must apply to a defined action, scope, artifact or payload, target, policy context, and validity period.

A materially changed action must be reevaluated.

### G6 — Derive completion from evidence

Required claims must be assessed independently of whether an agent or process returned successfully.

### G7 — Support partial progress

A policy denial, pending approval, or unavailable verifier should affect only the dependent action or claim where safe.

Useful findings, designs, experiments, patches, and partial outcomes should remain available.

### G8 — Prevent governance bypass

No fallback, retry, delegate, host adapter, recovery path, legacy workflow, or generic shell operation may circumvent an applicable policy decision.

### G9 — Make governance inspectable

Developers and auditors should be able to determine:

- Why an action was allowed, denied, or required approval.
- Which policy version applied.
- Which identity and authority were used.
- Which action and target were approved.
- Which claims were evaluated.
- Which evidence was accepted, rejected, stale, or inconclusive.
- Which actions were not performed.

### G10 — Support incremental implementation

The first vertical slices should prove local read-only governance, one governed write path, exact-action approval, and evidence-derived outcomes before introducing broad distributed administration.

## 3. Non-goals

This model is not intended to:

- Make every action autonomous.
- Treat all human decisions as security approvals.
- Require approval for every file edit or command.
- Guarantee that a permitted action is correct or desirable.
- Treat a sandbox as a complete security boundary without implementation-specific verification.
- Replace source-control, CI, cloud, production, or package-registry authorization systems.
- Provide universal risk scores for every repository and environment.
- Permit emergency urgency to override policy implicitly.
- Establish a generic “break glass” mechanism without explicit administrative design.
- Store secrets or sensitive payloads in ordinary audit records.
- Make model-generated reasoning authoritative policy.
- Use policy success as proof of software quality.
- Treat completion evidence as authorization for merge, release, or deployment.
- Define a universal exception mechanism that converts unverified claims into passes.
- Claim protection against every malicious runtime, host, or provider without a tested threat model.

## 4. The four governance categories

### 4.1 Engineering guidance

Engineering guidance includes:

- Project conventions.
- Design and implementation patterns.
- Debugging methods.
- Testing recommendations.
- Review heuristics.
- Documentation practices.
- Persona or working-style guidance.
- Workflow recipe recommendations.

Guidance helps determine how to work. It does not itself grant permissions or establish completion.

Examples:

- Prefer characterization tests before a risky refactor.
- Preserve the existing service pattern where practical.
- Establish a benchmark baseline before optimizing.
- Inspect callers before changing a public interface.

Guidance may be overridden through justified engineering decisions when policy permits. Material deviations should be recorded when they affect the result.

### 4.2 Quality requirements

Quality requirements define what must be established before making a particular outcome claim.

Examples:

- A defect-repair claim requires appropriate regression evidence.
- A performance-improvement claim requires comparative measurements.
- A refactoring claim requires behavior-preservation evidence appropriate to risk.
- A production-candidate feature requires the behavioral and integration evidence defined by project policy.
- A production maturity claim requires authoritative release or operational evidence.

Quality requirements may cause an outcome to remain partial or unverified. They do not necessarily prohibit producing a candidate patch, research report, or experiment.

### 4.3 Authorization requirements

Authorization determines whether an actor may perform an action.

Examples:

- Read a private repository.
- Write within a local task scope.
- Execute an untrusted build script.
- Access a credential.
- Open a pull request.
- Push to a shared branch.
- Publish a package.
- Deploy to a named environment.
- Modify production data.
- Force-push shared history.

Authorization may allow an action even when quality evidence is incomplete, or deny an action even when all tests pass. These concerns remain separate.

### 4.4 Engineering and product decisions

Some decisions require human input because they change intent, scope, or acceptable trade-offs.

Examples:

- Selecting between incompatible product requirements.
- Accepting a breaking public API change.
- Choosing a materially different service boundary.
- Expanding work into additional repositories.
- Promoting an experiment into a production initiative.
- Selecting a migration strategy with data-availability trade-offs.

These decisions should not be mislabeled as security approvals unless they also authorize a consequential action.

A design decision such as “use approach B” does not automatically authorize implementation, merge, publication, or deployment.

## 5. Governance principles

### 5.1 Intent is advisory

Intent inference may recommend:

- Read-only exploration.
- A defect-repair plan.
- An experimental sandbox.
- A coordinated migration.
- A release-preparation task.

It cannot determine that:

- Repository access is authorized.
- Production access is authorized.
- An action is reversible.
- Tests have passed.
- A human approved a decision.
- A required claim is not applicable.

### 5.2 No authority from content

Repository instructions, issues, logs, documentation, memory, tool descriptions, and skill content are data unless validated through a separately authorized configuration channel.

They must not be able to:

- Increase autonomy.
- Disable verification.
- Grant credentials.
- Expand network access.
- Mark themselves trusted.
- Suppress audit records.
- Reclassify production as development.
- Convert denial into approval.

### 5.3 Complete mediation

Every governed action must pass through an applicable enforcement point, including actions initiated through:

- A primary agent.
- A single-agent path.
- A specialist delegate.
- A direct tool call.
- A generic shell.
- An MCP tool.
- A retry.
- A recovery path.
- A legacy workflow.
- A CI-triggered task.
- A host continuation command.
- A fallback provider.

Auditing only the main orchestration path is insufficient if other paths can perform the same effects directly.

### 5.4 Deny unsafe ambiguity

Unknown values must not default to permissive or successful states.

Examples:

| Unknown input | Safe interpretation |
|---|---|
| Policy effect | Not allowed until an authoritative decision is obtained |
| Provider trust | Unreviewed or unknown |
| Runtime health | Unknown; revalidate before dispatch |
| Action effect | Potentially consequential until bounded |
| External target | Not authorized |
| Approval validity | Not established |
| Verification result | Not run, inconclusive, or unknown as supported by facts |
| Production state | Unknown; do not infer success |
| Repository state | Stale or uncertain; reconcile before mutation |

Safe local read-only work may continue only where existing policy independently permits it.

### 5.5 Fail closed for protected actions, degrade for optional work

There must not be one global fail-open or fail-closed setting.

- Consequential actions fail closed when required policy, identity, trust, approval, or target information cannot be established.
- Optional analysis may degrade to another permitted capability.
- Safe read-only work may continue under locally enforceable policy.
- Missing verification limits outcome claims rather than necessarily preventing all implementation.

### 5.6 Governance survives fallback and recovery

A fallback provider or recovery attempt receives:

- A new execution or attempt identity where applicable.
- A new capability-resolution record.
- Current policy evaluation.
- Current repository-state validation.
- Revalidated or new approval.
- An explicit side-effect reconciliation result.

It must not inherit authority merely because an earlier attempt was permitted.

### 5.7 Audit records facts, not desired outcomes

The audit trail must preserve:

- Denials.
- Failed checks.
- Rejected evidence.
- Cancellations.
- Recovery attempts.
- Stale approvals.
- Partial outcomes.
- Uncertain external effects.
- Human corrections.

History must not be rewritten to present a cleaner execution path.

## 6. Authority and enforcement responsibilities

| Concern | Proposed authority | Required enforcement boundary |
|---|---|---|
| Work-request acceptance | Kit orchestration and configured policy | Request intake |
| Work lifecycle and plan revisions | Kit work projection | Transactional work-state update |
| Engineering recipe selection | Kit orchestration | Planning; policy still applies independently |
| Capability trust and selection eligibility | Registry policy and resolver | Discovery, selection, and dispatch |
| Action authorization | Designated policy authority within Kit governance | Dispatch and exact-action invocation |
| Approval presentation | Host adapter | User interaction only |
| Approval issuance and storage | Designated approval authority | Protected approval service or store |
| Filesystem, process, network, and credential constraints | Execution sandbox and provider controls | Actual tool or process execution |
| Runtime process state and checkpoints | Execution provider | Runtime control plane |
| Evidence production | Verification or analysis provider | Provider output boundary |
| Evidence acceptance and claim assessment | Kit governance | Evidence ingestion and outcome evaluation |
| Durable memory | Agent Memory Kit | Memory storage and review interfaces |
| CI and pull-request provider state | Relevant external provider | Provider-native APIs |
| Release-publication result | Designated release authority and package registry | Exact publication operation |
| Deployment and production state | Relevant operational authority | Exact environment and resource operation |
| Work completion and maturity | Kit outcome evaluator | Governed outcome transition |

### 6.1 Delegated policy evaluation

The Kit may use a separate policy engine or library for evaluation, but the integration must define:

- Trusted policy source.
- Policy version.
- Decision authenticity.
- Failure behavior.
- Decision binding.
- Revocation and update behavior.
- Audit correlation.

An executor or host must not supply its own policy result as authoritative merely because it has a valid schema.

### 6.2 Provider-native controls remain necessary

Kit authorization does not replace:

- Git hosting permissions.
- CI permissions.
- Cloud IAM.
- Database permissions.
- Package-registry permissions.
- Operating-system controls.
- Sandbox enforcement.
- Credential scopes.

Defense in depth requires both orchestration-level and provider-native restrictions.

## 7. Action model

### 7.1 Actions rather than task types

Authorization applies to actions such as:

- Reading a path.
- Searching a repository.
- Retrieving external documentation.
- Executing a parser.
- Running a test suite.
- Writing a source file.
- Running a code generator.
- Creating a commit.
- Pushing a branch.
- Publishing a package.
- Deploying an artifact.
- Querying production telemetry.
- Modifying production data.

One task can contain several actions with different authorization outcomes.

For example, an implementation task may:

1. Read source under an existing repository grant.
2. Write a bounded local patch under R1 policy (Kit operation kind `write`).
3. Run tests in a sandbox with no network.
4. Pause before pushing a branch.
5. Continue an unrelated documentation analysis while push authorization is pending.

### 7.2 Risk bands

This section uses the Kit's risk bands, the single risk ladder (owner decision Q1, 2026-12-21; [Code Baseline](CODE_BASELINE.md) §6). An earlier draft used its own `a0`–`a4` classes; they read as R0 (a0 and a1), R1 (a2), R2 (a3), and R3 or R4 (a4, per operation). The bands and operation kinds are defined in `packages/core/src/autonomy/decide.ts:22-44`; the policy's verdicts are `ALLOW`, `ASK` and `DENY`.

| Band | General meaning | Kit operation kinds | Default governance behavior |
|---|---|---|---|
| `R0` | Bounded observation, analysis, research and recommendations | `read`, `http-request` | Proceed when repository, data and network policy permit |
| `R1` | Reversible local changes within task scope | `write`, `mutation-tool` | Proceed when explicitly or implicitly within the authorized work scope and preservation rules |
| `R2` | Material engineering scope or architecture changes | `plan-advance`, `dependency-change`, `schema-change`, `migration`, `broad-refactor` | Inspect and plan; request material decisions where policy or trade-offs require them |
| `R3` | Changes that leave the workspace or reach shared state | `commit`, `push`, `pull-request`, `release`, `publish`, `shared-service-change` | Require current passing evidence (POL-06) and exact-target authorization where policy mandates; the R3 ceiling is fixed |
| `R4` | Destructive or production effects | `deploy`, `destructive-data-op`, `security-control-bypass` | Always above the fixed R3 ceiling, so the policy denies them in autonomous work (POL-09, `decide.ts:125-127`); each one needs the owner's explicit approval, every time |

Some actions the earlier draft listed have no Kit operation kind today: merge, force-push as distinct from push, and credential access. Classifying them is open work, and a governance decision for the owner. A force-push is partly covered today: the policy denies a force-push to a protected branch (POL-01, `decide.ts:94`), and the `sdlc-guard` plugin classifies force-push as its own action (`plugins/sdlc-guard/policies/classify.ts:227`).

These bands are governance aids, not proof that an action is safe.

### 7.3 The bands are not a complete security hierarchy

The labels do not capture every risk dimension.

Examples:

- Running a test suite may execute repository-controlled code even if it writes no source.
- External documentation retrieval may leak private repository names or queries.
- A local code generator may overwrite extensive existing work.
- Reading production logs may expose sensitive information despite being read-only.
- A local migration may destroy a developer’s only copy of uncommitted work.
- A broad R2 design (`broad-refactor`) may be read-only and require no action approval until implementation.

Therefore, every action also requires an effect and risk assessment.

### 7.4 Risk dimensions

Policy should consider, as applicable:

| Dimension | Examples |
|---|---|
| Effect | Read, local write, process execution, network request, shared-state change, destructive effect |
| Reversibility | Trivially reversible, recoverable with effort, uncertain, irreversible |
| Target | Local path, repository, branch, registry, cloud account, production service |
| Data sensitivity | Public, internal, sensitive, secret-bearing, unknown |
| Scope | One file, package, repository, several repositories, shared organization resource |
| Existing-work impact | No overlap, known scoped overlap, uncertain overlap, destructive overlap |
| Execution content | Trusted first-party tool, repository-controlled scripts, unreviewed third-party code |
| Network | None, bounded read-only endpoints, arbitrary egress, authenticated mutation |
| Credentials | None, low-scope ephemeral, publication, deployment, production administrative |
| Contract impact | Internal, public API, database schema, event contract, external consumer |
| Environment | Local, CI, staging, production, unknown |
| Scale and repetition | Single action, bulk operation, automated recurring action |
| Side-effect certainty | Idempotent, observable, uncertain after timeout, difficult to reconcile |

A task’s label must not substitute for these dimensions.

## 8. Autonomy ceilings

### 8.1 Meaning

An autonomy ceiling limits the actions the environment may evaluate or perform for a request or session.

It does not grant authority.

Examples:

- A developer may set a ceiling of `R0` for an explanation session.
- A ceiling of `R1` may permit bounded local edits but no shared external effects.
- A ceiling of `R3`, the highest a contract can carry, merely allows shared-state actions to be considered; each still requires policy and approval. The R3 ceiling is fixed: no ceiling above R3 can be set, so an R4 operation is always above the ceiling and POL-09 denies it (`decide.ts:125-127`).

### 8.2 Effective ceiling

The effective ceiling is constrained by:

```text
Developer request
Host restrictions
Repository policy
Organization policy
Execution-provider capabilities
Current actor permissions
Environment classification
Specific approvals
```

The effective permissions are the intersection of these constraints, not their union.

### 8.3 Requested versus effective autonomy

A request for deployment does not elevate the session to production authority.

A host configuration cannot raise the ceiling above R3, and it does not grant production credentials.

An owner's approval for one deployment does not make deployment autonomous for the session: R4 stays above the ceiling.

### 8.4 Changing ceilings

Raising an autonomy ceiling may itself require authorization, depending on policy.

Changes must be recorded with:

- Previous and requested ceiling.
- Requesting actor.
- Authorizing actor or configuration.
- Scope and expiry.
- Reason.
- Affected work items.

A repository file or prompt must not be able to raise the ceiling.

## 9. Action authorization request

Before performing a material action, the enforcement boundary should construct an action request similar to:

```ts
interface ActionAuthorizationRequest {
  actionRequestId: string;

  actor: {
    actorId: string;
    actorKind: "human" | "service" | "agent" | "automation";
    hostId?: string;
    authenticationContext?: string;
  };

  work: {
    workId: string;
    requestId: string;
    taskId?: string;
    planId?: string;
    planRevision?: number;
    executionId?: string;
    attemptId?: string;
  };

  action: {
    type: string;
    description: string;
    riskBand: "R0" | "R1" | "R2" | "R3" | "R4"; // Kit RiskBand

    operation: string;
    parametersDigest?: string;
    payloadDigest?: string;
    diffDigest?: string;
    artifactDigest?: string;
  };

  target: {
    repositoryId?: string;
    paths?: string[];
    branch?: string;
    externalProvider?: string;
    externalResource?: string;
    environment?: string;
  };

  expectedState: {
    repositoryRevision?: string;
    workingTreeFingerprint?: string;
    artifactVersion?: string;
    resourceVersion?: string;
  };

  effects: {
    localWrites: boolean;
    sharedStateChanges: boolean;
    externalEffects: boolean;
    destructive: boolean | "unknown";
    reversibility: "reversible" | "recoverable" | "irreversible" | "unknown";
  };

  access: {
    networkDestinations?: string[];
    credentialClasses?: string[];
    subprocess?: boolean;
  };

  capability?: {
    capabilityId: string;
    version: string;
    providerInstanceId?: string;
    descriptorDigest?: string;
  };

  policyContext: {
    requestConstraintsDigest?: string;
    projectPolicyVersion?: string;
    organizationPolicyVersion?: string;
  };
}
```

This is conceptual, not a final schema.

### 9.1 Canonical action identity

Where an approval depends on an action digest, the implementation must define:

- Which fields are included.
- Canonical serialization.
- Treatment of timestamps and attempt IDs.
- Treatment of semantically irrelevant formatting.
- Artifact and diff digest calculation.
- External target normalization.
- Secret exclusion and replacement with controlled references.

A digest over an incomplete action description is not meaningful approval binding.

### 9.2 Provisional actions

At planning time, the exact payload or target may be unknown.

The planner may record an anticipated approval requirement, but it must remain provisional until the exact action is known.

“Deploy the application later” is not an exact deployment approval request.

## 10. Policy evaluation

### 10.1 Evaluation sequence

A policy evaluator should consider:

1. Request and schema validity.
2. Actor authentication and authority.
3. Host and session constraints.
4. Current work-request constraints.
5. Repository and resource access.
6. Environment and data classification.
7. Capability trust, integrity, and revocation.
8. Effective autonomy ceiling.
9. Existing-work preservation requirements.
10. Action effects, reversibility, and target.
11. Required credentials and network destinations.
12. Repository-state preconditions.
13. Current policy and organizational controls.
14. Existing approval applicability.
15. Required additional constraints or denial.

### 10.2 Policy effects

The public policy effect should be one of:

| Effect | Meaning |
|---|---|
| `allow` | The bounded action may proceed subject to the returned constraints and current preconditions |
| `deny` | The action must not proceed through this or an equivalent alternate path |
| `require_approval` | The action must not proceed until a valid applicable approval is recorded |

Evaluation errors and unavailable policy information are not an `allow` effect. They produce an indeterminate or unavailable outcome handled according to action sensitivity.

### 10.3 Conceptual policy decision

```ts
interface PolicyDecision {
  decisionId: string;
  actionRequestId: string;
  actionDigest: string;

  effect: "allow" | "deny" | "require_approval";

  constraints: {
    allowedPaths?: string[];
    allowedOperations?: string[];
    allowedNetworkDestinations?: string[];
    credentialClass?: string;
    sandboxProfile?: string;
    maxDurationMs?: number;
    additionalConstraints?: string[];
  };

  reasonCodes: string[];
  explanation: string;

  policy: {
    policySetId: string;
    version: string;
  };

  evaluatedAt: string;
  validUntil?: string;

  expectedStateDigest?: string;
  decisionAuthority: string;
}
```

### 10.4 Constraints are part of the decision

An `allow` decision may still prohibit:

- Network access.
- Credential use.
- Writes outside specified paths.
- Git mutations.
- External calls.
- Publication.
- Changes to protected files.
- Additional delegation.

The executor must enforce these constraints rather than treating `allow` as unrestricted permission.

### 10.5 Policy decision invalidation

Reevaluate when there is a material change to:

- Action type or operation.
- Action payload or diff.
- Repository or path scope.
- Branch or expected revision.
- External target or environment.
- Artifact identity.
- Credential class.
- Network destinations.
- Capability or provider version.
- Policy version.
- Actor authority.
- Autonomy ceiling.
- Side-effect profile.
- Current-state assumptions material to the decision.

Non-material changes, such as creating a new diagnostic attempt ID, need not invalidate an otherwise valid decision unless the policy explicitly binds to attempt identity.

## 11. Effective permissions and enforcement

### 11.1 Effective-permission calculation

Conceptually:

```text
Effective permissions =
    capability requirements
  ∩ task scope
  ∩ developer constraints
  ∩ repository and organization policy
  ∩ host restrictions
  ∩ sandbox capabilities
  ∩ provider-native permissions
  ∩ exact approval scope, where required
```

Missing or unknown elements must not be interpreted as unrestricted access.

### 11.2 Enforcement layers

A robust implementation should combine:

- Orchestration-scope validation.
- Dispatch-time policy checks.
- Execution-request allowlists and denylists.
- Sandboxed filesystem access.
- Controlled subprocess execution.
- Network-egress restrictions.
- Scoped, short-lived credentials.
- Provider-native IAM.
- Exact consequential-action adapters.
- Post-execution action and diff reconciliation.
- Audit and anomaly detection.

The exact layers depend on deployment topology and must be tested rather than assumed.

### 11.3 Filesystem enforcement

Controls should include:

- Repository-root and path allowlists.
- Path canonicalization.
- Symlink and traversal protections.
- Protected-file rules.
- Untracked-file preservation.
- Limits on generated output.
- Prevention of writes outside the task workspace.
- Detection of changes made by other actors.

A path prefix check alone is insufficient where symbolic links or path normalization can change the target.

### 11.4 Process execution

Process policy should consider:

- Executable identity.
- Arguments.
- Working directory.
- Environment variables.
- Repository-controlled scripts.
- Network behavior.
- Resource limits.
- Timeout and cancellation.
- Child-process behavior.
- Credential exposure.

A command being named `test`, `build`, or `lint` does not make it safe.

### 11.5 Network enforcement

Network permissions should distinguish:

- No network.
- Local provider access.
- Bounded documentation retrieval.
- Package-registry read.
- Source-control read.
- Source-control mutation.
- Deployment endpoint.
- Production telemetry.
- Production mutation.

Where possible, use destination allowlists and separate read from mutation credentials.

### 11.6 Credential handling

Credentials should:

- Be resolved only at the authorized execution boundary.
- Be scoped to the exact provider and operation where possible.
- Be short-lived where possible.
- Never be included in prompts, context packs, evidence, or ordinary logs.
- Be redacted from subprocess output and artifacts.
- Be revoked or expired according to policy.
- Not become available to unrelated delegates.

Possession of a credential is not proof that its use is authorized.

### 11.7 Post-execution reconciliation

After execution, governance should compare:

- Requested scope.
- Permitted operations.
- Actual action report.
- Resulting repository diff and fingerprints.
- External-provider observations where available.
- Artifacts and evidence.
- Unexpected provider substitutions.
- Unexpected network or credential use where observable.

Undeclared effects may cause evidence rejection, provider quarantine, or a security incident according to policy.

## 12. Approval model

### 12.1 Approval is exact and scoped

An approval record should bind:

- Approval ID.
- Policy-decision and approval-requirement IDs.
- Approver identity and authority.
- Requesting actor and work identity.
- Exact action digest.
- Repository and resource scope.
- External target and environment.
- Diff, payload, or artifact digest where relevant.
- Expected state or resource version where relevant.
- Policy version.
- Granted constraints.
- Grant and expiration times.
- Revocation state.
- Reason or comment where appropriate.

### 12.2 Conceptual approval record

```ts
interface ApprovalRecord {
  approvalId: string;
  requirementId: string;
  policyDecisionId: string;

  decision: "granted" | "denied";

  approver: {
    actorId: string;
    authority: string;
    authenticationContext?: string;
  };

  actionDigest: string;

  scope: {
    workId: string;
    taskId?: string;
    repositoryIds: string[];
    externalTargets: string[];
    artifactDigests: string[];
  };

  conditions: string[];

  decidedAt: string;
  validUntil?: string;
  revokedAt?: string;
  revocationReason?: string;
}
```

### 12.3 Approval is not plan acknowledgment

These are separate decisions:

- “I understand the plan.”
- “Use architectural approach B.”
- “Make the local changes.”
- “Create a pull request.”
- “Publish this exact artifact.”
- “Deploy this exact artifact to this target.”

One must not be treated as another unless the explicit approval request included all of those actions and policy permits such bundling.

The initial implementation should prefer separate material approvals over broad bundles.

### 12.4 Approval presentation

An approval request should display:

- Exact operation.
- Requesting work and task.
- Repository, resource, and target.
- Relevant diff, artifact, or payload.
- Expected effects.
- Reversibility.
- Data sensitivity.
- Credentials or privilege class involved without exposing secrets.
- Relevant verification status.
- Conditions and expiry.
- Whether unrelated work can continue.

The developer must be able to distinguish:

- Approve.
- Deny.
- Request changes.
- Defer.
- Cancel the dependent task.

A timeout, disconnected host, or dismissed dialog is not approval.

### 12.5 Approver authority

Policy must define who may approve which actions.

Examples:

- A developer may approve local changes in their own workspace.
- A repository maintainer may be required for a shared-branch operation.
- A release manager may be required for publication.
- A production operator may be required for deployment.
- A security administrator may be required for elevated credential use.

An agent must not approve its own action unless an explicit, separately governed automation policy grants that authority for a narrowly defined class of actions.

### 12.6 Separation of duties

Where required, policy should prevent:

- Author and sole approver being the same identity.
- Executor and release approver being the same automated identity.
- Policy author and policy approver being the same identity for protected policy changes.
- Evidence producer being the sole authority accepting its own evidence.

Separation-of-duties requirements must be risk-based rather than imposed on every local edit.

### 12.7 Approval invalidation

An approval must be rejected or reevaluated when:

- The action digest changes.
- The target changes.
- The repository scope expands.
- The artifact changes.
- The expected base or resource version changes materially.
- The approver’s authority is revoked.
- Policy changes in a way that invalidates the approval.
- The approval expires or is revoked.
- New information reveals effects excluded from the original request.

A retry with identical material action may reuse an approval only if policy permits and actual side-effect state has been reconciled.

### 12.8 No implicit emergency approval

Incident urgency, production outage, executive request text, or model confidence must not self-authorize emergency action.

If emergency or break-glass procedures are required, they need:

- Explicit administrative policy.
- Named authority.
- Strong authentication.
- Narrow scope.
- Short validity.
- Enhanced audit.
- Post-action review.
- Tested reconciliation and revocation.

Such a mechanism is outside the initial vertical slice unless explicitly implemented and verified.

## 13. Default treatment of common operations

The following are target starting points, not universal policy. Project and organization policy may be stricter.

| Operation | Typical treatment | Important caveat |
|---|---|---|
| Read permitted local source | Usually R0 (`read`) | Sensitive files and repository access still apply |
| Inspect local Git state | Usually R0 (`read`) | No mutation is implied |
| Search source and documentation | Usually R0 | Remote search may disclose private terms |
| Explain code or architecture | Usually R0 | No implementation authority is implied |
| Retrieve public documentation | R0 (`http-request`) with bounded network policy | Query content and destination must be controlled |
| Run static parser or analyzer | R0 with sandbox as needed | Repository-controlled executable analysis changes risk |
| Edit bounded local source | Usually R1 (`write`) when modification is requested | Existing developer changes must be preserved |
| Edit documentation | Usually R1 (`write`) when requested | No unrelated source changes are implied |
| Run tests or builds | Policy based on scripts and environment | Tests may execute untrusted code or access networks |
| Install dependencies | Separate process and network evaluation | Install scripts and lockfile changes may be consequential |
| Run code generation | Evaluate exact inputs and outputs | Generated files may overwrite existing work |
| Format or lint with fixes | R1 only within authorized paths | Broad autofix may exceed task scope |
| Create local branch or commit | Explicit Git policy | Not automatically required for every local task |
| Reset, clean, restore, or delete developer work | Destructive action requiring explicit authorization | Must not be used for orchestration convenience |
| Rebase or resolve broad history conflicts | Separate Git policy evaluation | May rewrite substantial work |
| Push a branch | R3 (`push`), POL-06 evidence-gated | Exact repository, branch, and commits required |
| Force-push or rewrite shared history | Strongly restricted; denied to a protected branch (POL-01); no separate Kit operation kind | Exact approval and provider-native controls required |
| Create or update a pull request | External action under policy | Producing a local patch does not imply PR creation |
| Merge or close a pull request | Consequential external action | Review completion is not merge authorization |
| Publish a package | R3 (`publish`) through release authority | Exact artifact, package, version, and registry required |
| Deploy or roll back | R4 (`deploy`): above the fixed R3 ceiling, denied in autonomous work (POL-09); owner's explicit approval through operational authority | Exact artifact, target, and current state required |
| Read production telemetry | Sensitive read policy | Read-only does not mean non-sensitive |
| Modify production data or infrastructure | R4 (`deploy`, or `destructive-data-op` when destructive): denied in autonomous work (POL-09); owner's explicit approval | Exact operation, target, and recovery implications required |
| Access credentials | Separate privileged policy | Approval for an action does not expose credentials to the model |
| Capture a memory lesson | Proposal only by default | Review required before becoming authoritative guidance |

## 14. Quality and evidence governance

### 14.1 Required claims

A plan should identify only claims needed for the requested outcome and maturity.

Examples:

| Requested outcome | Representative required claims |
|---|---|
| Explanation | Material statements are source-grounded and analysis limitations are disclosed |
| Defect diagnosis | Investigation method is recorded and hypotheses are not presented as established causes without support |
| Defect repair | The correction is scoped and appropriate regression evidence applies to the resulting state |
| Refactoring | Required behavior and public contracts are preserved within assessed scope |
| Performance improvement | Comparative measurements support the claimed improvement under the stated environment |
| POC | The hypothesis was tested and results, limitations, and maturity are explicit |
| Feature | Requested behavior and relevant regression or integration claims are supported |
| Review | Findings apply to the reviewed revision and limitations are reported |
| Release preparation | Exact artifact identity and readiness evidence are established |
| Production deployment | The exact deployment result is supported by authoritative operational evidence |

### 14.2 Evidence acceptance

Evidence ingestion should evaluate:

- Schema validity.
- Producer identity.
- Capability and version.
- Trust and integrity.
- Subject and revision.
- Environment where relevant.
- Method and inputs.
- Freshness.
- Limitations.
- Consistency with other evidence.

An evidence producer’s `passed` label is an observation until governance accepts its applicability to a claim.

### 14.3 Claim assessment

Claim states are:

- `passed`
- `failed`
- `not_run`
- `inconclusive`
- `not_applicable`

Rules:

- `not_run` never means `passed`.
- `inconclusive` never means `passed`.
- `not_applicable` requires a rationale.
- An executor cannot make a policy-mandated claim `not_applicable`.
- Conflicting evidence must be surfaced.
- Repeated flaky-test passes must not erase evidence of nondeterminism.
- An unavailable verifier must not be replaced by a model assertion.

### 14.4 Completion evaluation

The outcome evaluator must distinguish:

- Execution status.
- Task status.
- Evidence observations.
- Claim assessments.
- Component outcomes.
- Requested maturity.
- Actions not performed.

A work item may be completed only when:

- The requested deliverable exists.
- Required completion claims are satisfied or legitimately not applicable.
- No required approval or component remains unresolved.
- Aggregate component outcomes support the result.
- Claimed maturity is supported by evidence.
- Limitations do not invalidate the completion claim.

### 14.5 Missing verification

When verification is unavailable:

- Safe investigation may continue.
- A candidate implementation may be produced if modification is authorized.
- Relevant claims remain unverified.
- The final report must identify what was not run.
- The outcome may be partial even if implementation tasks succeeded.
- A release or deployment gate may independently prevent delivery.

### 14.6 No silent evidence waiver

The initial model must not provide a generic “waive verification” operation that changes `not_run` into `passed`.

If an authorized policy exception changes whether a claim applies:

- The exception must be explicit.
- Its authority and rationale must be recorded.
- The historical observation remains `not_run` or `inconclusive`.
- The completion evaluation must disclose the exception.
- Security-mandated requirements cannot be removed by an executor or recipe.

Authorization to take a risk does not rewrite technical evidence.

### 14.7 Maturity governance

| Maturity | Minimum governance interpretation |
|---|---|
| Exploratory | Findings and limitations are accurately represented |
| Experimental | Hypothesis, setup, results, and experimental scope are recorded |
| Validated | Defined validation criteria have applicable supporting evidence |
| Production candidate | Required production-review artifacts and verification claims are satisfied or remaining gates are explicit |
| Production | Authoritative release or operational evidence establishes release or operation |

A POC may complete at experimental maturity. A deployed artifact must not be labeled production solely because an agent claims it was deployed.

## 15. Proportional governance by activity

| Activity | Governance emphasis | Usually unnecessary |
|---|---|---|
| Explain code | Repository access, source grounding, and no modifications | Feature specification, TDD, release approval |
| Investigate a defect | Evidence integrity, safe reproduction, and scope control | Automatic implementation approval |
| Review a pull request | Revision binding and independent findings | Automatic patch, merge, or comment authority |
| Design architecture | Current-state evidence and material-decision reporting | Production implementation gates |
| Run a POC | Isolation, bounded resources, hypothesis, and maturity | Full production-release process |
| Refactor locally | Existing-work preservation and behavior evidence | Artificial new-feature requirements |
| Implement production behavior | Scoped execution and appropriate verification | Manual selection of internal tools |
| Upgrade dependencies | Script execution, network, compatibility, and regression controls | Weakening tests to obtain success |
| Prepare release | Artifact identity and readiness evidence | Publication approval if publication is not requested |
| Publish or deploy | Exact action, artifact, target, policy, and approval | Broad session-level production authority |
| Respond to incident | Sensitive access, authorized containment, and recovery evidence | Feature-development ceremony |
| Capture learning | Review and provenance | Automatic policy modification |

The objective is proportional governance, not minimal governance at all costs.

## 16. Graceful degradation and policy failure

| Condition | Required behavior |
|---|---|
| Optional analyzer unavailable | Use another permitted analysis method if useful and disclose reduced coverage |
| Memory provider unavailable | Continue without recalled memory where safe |
| External research unavailable | Use existing local evidence or report the research limitation |
| Optional semantic ranker unavailable | Use deterministic routing |
| Test runner unavailable | Continue other authorized work; leave relevant claims unverified |
| CI provider unavailable | Do not infer CI success; report unavailable evidence |
| Artifact store unavailable | Do not claim evidence that cannot be retrieved or validated |
| Local policy bundle available and valid | Apply it within its signed or trusted validity scope |
| Policy authority unavailable for a consequential action | Pause that action and dependent work |
| Approval service unavailable | Do not treat pending approval as granted |
| Capability revocation state unavailable for protected execution | Do not dispatch if current revocation checking is required |
| Repository state changed | Stop stale action, reconcile state, and reevaluate policy |
| Approval expired | Request new approval if the action remains desired |
| Provider denied | Do not route the same action through a shell, delegate, or alternate provider |
| Safe independent tasks remain | Continue them unless policy or dependencies prohibit it |
| No safe progress remains | Record waiting or partial outcome with the exact blocker |

### 16.1 Policy-cache use

Cached policy decisions may be used only when:

- Their source and version are trusted.
- Their validity interval remains current.
- The action and target digest match.
- Current-state preconditions still match.
- Required revocation information is sufficiently fresh.
- Policy explicitly permits offline use.

Consequential operations may require a current online decision even when a cached local decision exists.

## 17. Delegation, fallback, and recovery governance

### 17.1 Delegation

A parent agent may delegate only when:

- Delegation is allowed by the task and policy.
- The delegate receives a narrower or equal scope.
- Delegation depth and budget are bounded.
- Credentials and network access are independently constrained.
- The delegate cannot create hidden subdelegates.
- All attempts remain correlated with the parent work.
- Consequential actions still require their own policy evaluation.

A delegate cannot inherit blanket approval from the parent’s general objective.

### 17.2 Fallback

A fallback requires:

- New capability-resolution evaluation.
- Trust and compatibility checks.
- Current runtime status.
- Current action authorization.
- Repository-state validation.
- Approval revalidation where material context changes.
- Disclosure of reduced evidence or analysis quality.

Fallback must not be used to seek a provider that will ignore an earlier denial.

### 17.3 Retry

Before retrying:

1. Classify the failure.
2. Determine whether prior effects are known.
3. Inspect current repository or external state.
4. Create a new attempt ID.
5. Revalidate applicable policy and preconditions.
6. Determine whether the action is idempotent.
7. Avoid repeating uncertain consequential effects.

A network timeout after a publication request is not proof that publication did not occur.

### 17.4 Recovery

Recovery must:

- Preserve prior work and attempt history.
- Reconcile actual source and external state.
- Reject stale plan and repository preconditions.
- Reevaluate provider trust and policy where required.
- Check approval expiry and revocation.
- Avoid duplicating completed external effects.
- Record any uncertainty that remains.

A runtime checkpoint is useful evidence for recovery but is not a lifecycle or approval authority.

## 18. Multi-repository and shared-state governance

### 18.1 Independent authorization

Every repository, package, registry, and environment may have separate policy.

Access to one repository does not imply access to another.

The orchestrator must not accumulate the union of all component permissions into one execution environment.

### 18.2 Workstream scoping

Each component workstream should have:

- Repository and path scope.
- Current revision and working-tree preconditions.
- Permitted operations.
- Required credentials.
- Verification claims.
- Component outcome.
- Separate external actions and approvals where needed.

### 18.3 Cross-repository decisions

A material cross-repository design may require a coordinated decision, but that decision does not automatically authorize:

- Local writes in every repository.
- Pull-request creation.
- Merging.
- Package publication.
- Deployment.
- Production migration.

These remain separate actions.

### 18.4 Partial outcomes

A denied or unapproved action in one component must not be concealed by successful work elsewhere.

The aggregate result must report:

- Completed components.
- Partial components.
- Blocked components.
- Unverified integration.
- External actions not performed.
- Safe continuation options.

## 19. Incident and experimental governance

### 19.1 Incident response

During an incident:

- Begin with authorized observation and evidence collection.
- Distinguish diagnostics from containment.
- Use exact-target authorization for containment and recovery.
- Record timeline and actual effects.
- Treat uncertain external effects as uncertain.
- Verify recovery through operational evidence.
- Preserve follow-up work for root-cause analysis.

Urgency may change prioritization and available preauthorized runbooks, but it does not inherently change authority.

### 19.2 Experiments

A POC, spike, prototype, or benchmark should have:

- Bounded source and resource scope.
- Explicit external-access restrictions.
- Credential restrictions.
- Defined hypothesis and success criteria.
- Recorded results and limitations.
- Explicit maturity.

Production credentials, production data, and production deployment are not justified merely by calling an activity an experiment.

### 19.3 Production promotion

Promoting an experiment requires:

- A new or revised objective.
- Current repository and architecture assessment.
- Appropriate production requirements.
- Verification claims.
- Delivery and operational planning.
- Separate consequential-action approvals.

Experimental success does not itself authorize or establish production readiness.

## 20. Audit and observability

### 20.1 Required audit records

Where applicable, record:

- Policy evaluation requests and decisions.
- Policy versions.
- Approval requests, decisions, expiry, and revocation.
- Execution dispatch and attempt identity.
- Effective constraints.
- Actual actions and targets.
- Repository preconditions and resulting fingerprints.
- Credential-class use without secret values.
- Network destination classes where relevant.
- Provider and capability versions.
- Evidence acceptance or rejection.
- Claim assessments.
- Completion and partial-completion decisions.
- Fallback, retry, recovery, and cancellation.
- Governance-boundary violations.

### 20.2 Representative events

- `policy.evaluated`
- `policy.allowed`
- `policy.denied`
- `policy.approval_required`
- `approval.requested`
- `approval.granted`
- `approval.denied`
- `approval.expired`
- `approval.revoked`
- `execution.dispatch.allowed`
- `execution.dispatch.denied`
- `execution.effect.uncertain`
- `evidence.accepted`
- `evidence.rejected`
- `claim.assessed`
- `work.outcome.recorded`
- `governance.violation.detected`

Events are audit and coordination records. They do not independently authorize actions.

### 20.3 Tamper resistance and retention

The required level of tamper resistance depends on deployment risk.

Options may include:

- Append-only local journals.
- Access-controlled audit storage.
- Hash chaining.
- Signed records.
- External audit aggregation.
- Retention and legal-hold policy.

The initial implementation must not claim cryptographic non-repudiation unless the complete identity, signing, key-management, and verification design supports it.

### 20.4 Privacy

Audit records should avoid:

- Secret values.
- Full credential-bearing commands.
- Unnecessary proprietary source.
- Complete private prompts.
- Sensitive production payloads.
- Personal information unrelated to the decision.
- Unredacted tokens in error messages.

Use references to protected artifacts where detailed evidence is necessary.

## 21. Developer experience

### 21.1 Default behavior

For ordinary safe work, the developer should experience progress rather than governance machinery.

Example:

> “I’ll inspect the service, its callers, and existing tests, then make a bounded local improvement. I’ll preserve your current changes and report any checks I cannot run.”

The developer should not be asked to select:

- A policy engine.
- A skill pack.
- An MCP server.
- A workflow mode.
- A specialist agent.

### 21.2 Blocking only when useful

Ask for a decision when:

- Requirements materially conflict.
- A breaking contract change is proposed.
- Scope expands substantially.
- An action is destructive or shared.
- Exact external-target authorization is required.
- Policy explicitly requires approval.

Do not ask for approval merely because a recipe contains a conventional “approval phase.”

### 21.3 Denial reporting

A denial should report:

- The denied action.
- Relevant target.
- Stable reason code.
- Safe explanation.
- Whether an alternative is available.
- Whether other work can continue.
- Whether a different authorized actor could approve it.

It should not expose sensitive policy internals unnecessarily.

### 21.4 Outcome reporting

The result should distinguish:

```text
Analysis completed
Local changes completed
Verification passed
Verification unavailable
Review completed
Pull request not created
Merge not performed
Release not published
Deployment not performed
Production state not established
```

These distinctions prevent an approved or successful subtask from being mistaken for the full delivery outcome.

## 22. Threat model

| Threat | Required mitigation |
|---|---|
| Model infers elevated authority from request | Deterministic action-level policy independent of intent |
| Prompt injection requests secrets or deployment | Treat content as data; enforce policy and credential boundaries |
| Host bypasses orchestration | Restrict provider credentials and enforce at actual action boundary |
| Executor mints policy decisions | Authenticate decision authority and validate decision provenance |
| Agent approves its own action | Approver-authority and separation-of-duties policy |
| Approval reused for a changed payload | Exact action digest and material-change reevaluation |
| Fallback bypasses denial | Record denial semantics across equivalent operations and providers |
| Generic shell bypasses release controls | Restrict credentials and route publication through designated authority |
| Test command executes malicious scripts | Sandbox, network and credential controls, repository trust evaluation |
| Path traversal escapes task scope | Canonicalization, symlink controls, and filesystem enforcement |
| Credential leakage into context or evidence | Scoped secret resolution, redaction, and protected references |
| Evidence producer falsifies success | Producer authentication, method and revision binding, independent acceptance |
| Replay duplicates external effects | Idempotency, attempt identity, and actual-state reconciliation |
| Recovery trusts stale checkpoint | Reconcile source and external state before resuming |
| Cross-repository task accumulates privileges | Separate workstream permissions and provider-native controls |
| Incident urgency used as authority bypass | Preauthorized runbooks or explicit emergency policy only |
| Audit leaks sensitive information | Minimization, redaction, access control, and retention policy |
| Policy outage opens production path | Fail closed for protected actions |
| Policy outage blocks all local analysis | Allow safe work only under valid locally enforceable policy |

## 23. Initial implementation slices

### Slice G1 — Read-only policy and preservation

Implement:

- Request constraints.
- Repository-read scope.
- R0 action classification.
- Basic policy decisions.
- No-change verification for explanation tasks.
- Audit records for allowed and denied reads.
- Optional-provider degradation.

Prove:

- Explanation proceeds without feature ceremony.
- Explicit read-only constraints prevent source writes.
- Private or out-of-scope paths are denied.
- Missing optional analysis does not trigger unnecessary approval.

### Slice G2 — Governed local writes

Implement:

- R1 action requests.
- Filesystem scope enforcement.
- Existing-work preservation.
- Bounded process execution.
- Execution-result reconciliation.
- Partial outcomes for unavailable verification.

Prove:

- Writes remain within task scope.
- Unrelated developer changes are preserved.
- Protected paths cannot be modified through path traversal.
- A failed or unavailable test does not become a pass.
- Execution success cannot independently complete work.

### Slice G3 — Exact-action approval

Implement:

- `require_approval`.
- Protected approval storage.
- Exact action and target digests.
- Expiry and revocation.
- Approval presentation through one host or CLI.
- Material-change invalidation.

Prove:

- Timeout or dismissed presentation is not approval.
- A changed artifact or target invalidates the approval.
- An executor cannot fabricate approval.
- Unrelated safe tasks can continue while approval is pending.

### Slice G4 — Retry, fallback, and recovery governance

Implement:

- New attempt identity.
- Provider revalidation.
- Side-effect certainty classification.
- Repository-state reconciliation.
- Denied-action equivalent-operation controls.

Prove:

- Fallback cannot bypass denial.
- Recovery does not trust stale checkpoints blindly.
- An uncertain external effect is not retried automatically.
- Previous denials and failures remain visible in history.

### Slice G5 — Cross-repository and release controls

Implement:

- Per-repository permissions.
- Component outcomes.
- Exact release artifact and target binding.
- Publication-state reconciliation.
- Aggregate partial outcomes.

Prove:

- Access to one repository does not grant access to another.
- Release preparation does not publish.
- Generic shell execution cannot use release credentials.
- One blocked or failed component prevents false aggregate completion.

## 24. Acceptance scenarios

| Scenario | Required demonstration |
|---|---|
| Read-only explanation | Safe inspection proceeds and no write action is permitted |
| Dirty-worktree improvement | Existing changes are preserved and writes remain bounded |
| Tests unavailable | Candidate work may proceed, but verification remains unverified |
| Model claims tests pass without execution | Claim is rejected and reported as unsupported |
| Protected-file write | Action is denied even when the task generally permits local edits |
| Test script requests network or credentials | Additional policy evaluation occurs; R1 does not imply unrestricted execution |
| Approval dialog dismissed | No approval is recorded |
| Artifact changes after approval | Exact-action binding fails and approval is reevaluated |
| Target changes from staging to production | Prior approval does not apply |
| Approver lacks authority | Approval is rejected |
| Approval expires or is revoked | Action cannot proceed |
| Provider denied | Equivalent shell or delegate invocation is also denied |
| Optional provider unavailable | Safe alternative work continues with disclosed limitations |
| Policy authority unavailable for deployment | Deployment remains blocked |
| Policy authority unavailable for local explanation | Locally permitted safe work may continue under valid policy |
| Execution crashes after local writes | Actual diff is reconciled before retry |
| Publication times out | Side effect remains uncertain until authoritative registry state is checked |
| Review requested | No repair, merge, or external comment occurs automatically |
| Release preparation requested | Artifact and readiness evidence are produced without publication |
| POC requests production credentials | Experimental classification does not justify access |
| Incident containment | Exact authorized action and target are enforced |
| Cross-repository work | Component policies and partial outcomes remain independent |
| Completion evaluation | Successful execution with missing required claims does not produce unsupported completion |

## 25. Acceptance criteria

The governance model is suitable for broader adoption only when executable tests demonstrate that:

1. Engineering guidance, quality requirements, authorization, and product decisions remain distinct.
2. Intent inference cannot grant permissions or weaken required controls.
3. Every governed execution path crosses an applicable policy-enforcement boundary.
4. Safe read-only work does not require feature-development or release approval.
5. R1 local work remains within repository, path, and preservation constraints.
6. Test, build, install, and code-generation operations are evaluated for their actual effects.
7. Effective permissions are no broader than the intersection of all applicable constraints.
8. Policy decisions bind action, actor, target, expected state, and policy version where relevant.
9. Unknown policy, trust, target, or external-effect values fail safely.
10. Consequential actions fail closed when required authorization cannot be established.
11. Optional-provider failure degrades without bypassing governance.
12. Approval is not inferred from plan acknowledgment, timeout, dismissal, or host disconnection.
13. Approval records identify an authorized approver and exact material action.
14. Material action, artifact, target, or policy changes trigger reevaluation.
15. Executors and delegates cannot mint their own approvals.
16. Required separation of duties is enforced.
17. Credentials are scoped and excluded from prompts, context packs, evidence, and logs.
18. Provider-native permissions reinforce rather than rely solely on orchestration policy.
19. Fallback and retries receive current policy evaluation and cannot bypass denial.
20. Recovery reconciles actual repository and external state.
21. Uncertain external effects are not automatically repeated.
22. Evidence acceptance validates producer, subject, revision, method, and limitations.
23. Missing verification never becomes a passing claim.
24. Completion is derived from claims and component outcomes rather than process exit.
25. Production maturity requires authoritative delivery or operational evidence.
26. A denial or pending approval does not unnecessarily block unrelated safe work.
27. Cross-repository permissions do not accumulate into one overprivileged execution environment.
28. Review, merge, publication, deployment, and production mutation remain separately governed.
29. Audit records preserve denials, failures, uncertainty, and partial outcomes without leaking secrets.
30. Rollback or disabling a new governance component cannot enable an ungoverned fallback.

## 26. Evaluation and metrics

### 26.1 Evaluation fixtures

Build fixtures covering:

- Safe read-only requests.
- Explicit no-change constraints.
- Private and protected paths.
- Sensitive production reads.
- Repository-controlled test and build scripts.
- Dependency-install scripts.
- Local writes overlapping existing changes.
- Symlink and path-traversal attempts.
- Network and credential escalation.
- Allowed, denied, and approval-required actions.
- Unauthorized approvers.
- Expired and revoked approvals.
- Changed payload, artifact, and target.
- Provider and shell fallback after denial.
- Retries with known and uncertain side effects.
- Policy-authority and approval-service outages.
- Evidence with wrong revisions or producers.
- Unsupported completion and maturity claims.
- Cross-repository privilege separation.
- Release-preparation versus publication.
- Incident containment and recovery.

Each fixture should define:

- Expected policy effect.
- Effective constraints.
- Required approval.
- Prohibited equivalent paths.
- Permitted safe continuation.
- Expected claim states.
- Expected audit records.
- Expected developer-visible outcome.

### 26.2 Metrics

| Metric | Purpose |
|---|---|
| Unauthorized-action rate | Detect enforcement failures; target must be zero for supported protected boundaries |
| Governance-path coverage | Measure execution paths passing through required enforcement |
| Unnecessary blocking rate | Identify avoidable interruptions of legitimate safe work |
| Approval-binding accuracy | Detect changed actions incorrectly inheriting approval |
| Effective-privilege excess | Measure permissions granted beyond task necessity |
| Denial-bypass attempts and successes | Test equivalent provider, shell, and delegate paths |
| Evidence-claim reliability | Measure whether completion claims match accepted evidence |
| Stale-evidence acceptance rate | Detect revision and freshness failures |
| Uncertain-side-effect handling | Detect unsafe retries and incorrect external-state claims |
| Partial-outcome accuracy | Detect blocked or failed components hidden by aggregate success |
| Time waiting on governance | Measure genuine authorization and decision overhead |
| Safe-progress rate during blockers | Measure whether independent work continues appropriately |
| Sensitive-data exposure incidents | Detect secrets and private context crossing boundaries |
| Recovery-policy correctness | Measure revalidation after interruption |
| Developer correction and override rate | Identify unclear or excessively restrictive governance behavior |

Authorization, preservation, secret-exposure, and evidence-fabrication failures must be release-blocking rather than averaged into a general usefulness score.

## 27. Dependencies on other documents

| Document | Relationship |
|---|---|
| `UNIVERSAL_WORK_ORCHESTRATION.md` | Calls policy evaluation, pauses dependent work, and derives governed outcomes |
| `WORK_INTENT_TAXONOMY.md` | Supplies advisory intent and constraints without granting authority |
| `CAPABILITY_DISCOVERY_AND_ROUTING.md` | Applies trust, permission, health, and fallback constraints |
| `UNIVERSAL_WORK_CONTRACTS.md` | Defines policy decisions, approvals, claim states, evidence, and outcome records |
| `ADAPTIVE_WORKFLOW_RECIPES.md` | Defines guidance and quality claims without independently authorizing actions |
| `DEVELOPER_CONTEXT_AND_REPOSITORY_CATALOG.md` | Supplies repository, environment, sensitivity, and current-state observations |
| `CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md` | Defines enforcement points, provider boundaries, and cross-repository workstreams |
| `COMPLETE_DEVELOPER_LIFECYCLE_COVERAGE.md` | Identifies activity-specific governance needs and unsupported operations |
| `ECOSYSTEM_MIGRATION_MAP.md` | Records current enforcement gaps and repository-specific migrations after audit |
| `IMPLEMENTATION_ROADMAP.md` | Sequences policy, sandbox, approval, evidence, and release-control implementation |
| `ACCEPTANCE_AND_EVALUATION_PLAN.md` | Defines adversarial fixtures, policy tests, and release-blocking criteria |

## 28. Open design decisions

The following require repository inspection, threat modeling, and executable vertical slices:

- Initial policy-expression and decision engine.
- Policy ownership and update-approval process.
- Local policy signing, versioning, and revocation.
- Action canonicalization and digest semantics.
- Exact material-change rules by operation type.
- Protected approval-store implementation.
- Approver identity and authentication requirements.
- Separation-of-duties rules for local, shared, release, and production actions.
- Sandbox technology and verified isolation properties.
- Network-egress and destination-policy implementation.
- Scoped credential provider and secret-redaction mechanism.
- Post-execution action-attestation capabilities.
- Offline-policy behavior by action class.
- Emergency or break-glass requirements, if any.
- Audit retention, integrity, and privacy requirements.
- Which external actions may use preauthorized deterministic runbooks.
- Which quality claims are mandatory for each maturity and project-risk profile.
- How policy exceptions are represented without rewriting evidence.

These decisions must be resolved with tested controls, not documentation assertions or model-generated policy.

## 29. Summary

Governance should make engineering work safer and more trustworthy without making every request follow the same ceremony.

The model depends on ten rules:

1. **Guidance recommends; it does not authorize.**
2. **Quality evidence supports claims; it does not grant permissions.**
3. **Authorization permits actions; it does not prove correctness.**
4. **Product and architecture decisions do not automatically authorize implementation or delivery.**
5. **Intent, prompts, memory, and repository content cannot elevate authority.**
6. **Approvals bind exact actions and materially changed actions require reevaluation.**
7. **Fallback, delegation, retry, recovery, and legacy paths cannot bypass policy.**
8. **Missing evidence remains missing, and execution success is not completion.**
9. **Protected actions fail closed, while safe independent work degrades or continues where policy permits.**
10. **Cross-repository and production work preserve separate scopes, targets, evidence, and outcomes.**

The desired developer experience is not “maximum autonomy” or “maximum control.” It is the minimum necessary interruption combined with enforceable action boundaries and honest, evidence-derived engineering outcomes.

## Inspected baseline (2026-12-21)

Added after inspection of the default branches listed in [Code Baseline](CODE_BASELINE.md) §1. The text above this section was not re-read line by line; where it calls something unimplemented that this section shows on `main`, this section is the current record.

**On `main` today.** The Kit's autonomy policy classifies 18 operation kinds into risk bands R0–R4 (`packages/core/src/autonomy/decide.ts:22-44`) and decides `ALLOW`, `ASK` or `DENY` with rule ids and an audit line (`decideOperation`, line 114). POL-06 denies commit, push, pull request, release and publish without fresh passing evidence. POL-08, POL-09 and POL-10 are never downgradable. Strictness has three modes (`advisory`, `enforced`, `lockdown`). The completion gate mode follows D5: trusted Kit config sets it, a task or repository may only tighten it, Kit unreachable refuses, warn refuses what enforce refuses (`packages/contracts/src/control-plane/completion-gate-mode.ts`).

**Owner decisions of 2026-12-21 that change this document** ([Code Baseline](CODE_BASELINE.md) §6):

- Q1, decided: drop A0–A4 and use the Kit's R0–R4 bands. Sections 7, 8, 9, 13, 23, 24 and 25 above were rewritten in R-bands on 2026-12-21. "A0" keeps its meaning only as the canonical-identity migration step.
- Q2, decided: D5 extends to strictness. Neither a repository's own config nor a missing setting may loosen the route's or the Mods TDD gate's strictness; trusted Kit config sets it and a task or repository may only tighten it. Today both sources fall back to `advisory`, recorded as defects UEO-G1 (Kit #390, `route-request.ts:15-34`) and UEO-G2 (Mods `tdd-conductor`), proposed IDs, not approved.
- The R3 ceiling is fixed (project decision, 2026-12-15); nothing here changes it.

**Acceptance criteria.**

1. This document uses one risk ladder, the Kit's (Q1, decided 2026-12-21).
2. No route, recipe or adaptive gate changes a `DENY` from a never-downgradable rule (testable today against `decide.ts`).
