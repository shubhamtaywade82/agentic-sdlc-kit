# Implementation Roadmap

**Document status:** Draft for implementation planning  
**Proposed canonical owner:** `agentic-sdlc-kit`  
**Depends on:** All preceding ecosystem architecture documents  
**Implementation status:** Proposed sequence; this document does not authorize implementation across every repository, public-support claims, pull-request merges, package publication, release-tag changes, or production operations  
**Evidence boundary:** Repository-specific work packages, estimates, and dispositions remain provisional until the current-state audit records inspected revisions, consumers, state ownership, tests, and active pull requests  
**Planning rule:** Progress is determined by executable exit gates, not by document completion, elapsed time, or the number of contracts and recipes added

## 1. Purpose

This document converts the target architecture into an incremental implementation programme.

It defines:

- The critical implementation path.
- Dependency-ordered delivery stages.
- Work packages and provisional owners.
- Vertical-slice entry and exit gates.
- Testing, rollout, rollback, and support requirements.
- Parallel work that can proceed safely.
- Work that must remain deferred.
- Metrics used to decide whether expansion is justified.
- The process for converting audited findings into concrete repository changes.

The roadmap deliberately prioritizes two working paths before broad lifecycle expansion:

1. A **read-only explanation path** that proves intent-driven orchestration without feature-development ceremony.
2. A **governed defect-repair path** that proves existing-work preservation, execution controls, evidence-derived outcomes, and recovery.

Only after those paths work should the programme complete the remaining initial scenarios, coordinate multiple repositories, consolidate duplicate authorities, and expand into release and operational automation.

## 2. Roadmap objectives

The implementation programme must establish that:

1. A developer can submit a legitimate engineering request without selecting an internal workflow, repository integration, skill pack, agent, or MCP server.
2. Read-only work proceeds without unnecessary specifications, implementation tasks, or approval phases.
3. Existing branches, uncommitted changes, plans, artifacts, and evidence are adopted rather than discarded.
4. Every supported execution path crosses the applicable governance boundary.
5. Capability selection is based on compatibility, trust, health, permissions, outputs, and relevance.
6. Execution results do not independently establish work completion.
7. Verification claims distinguish passed, failed, not run, inconclusive, and not applicable.
8. Experiments can complete without implying production readiness.
9. Cross-repository work preserves component-specific outcomes and reports aggregate partial completion accurately.
10. Existing workflows remain usable through compatibility adapters or explicit migrations.
11. Rollback disables new behavior without restoring an ungoverned path.
12. Every advertised activity, provider, host, and repository shape has current executable acceptance evidence.

## 3. Delivery principles

### 3.1 Prove vertical slices before building horizontal infrastructure

Do not begin by implementing:

- Every contract.
- Every taxonomy label.
- Every workflow recipe.
- A general enterprise catalog.
- A distributed event platform.
- Every host adapter.
- Every execution provider.
- Every release and operational integration.

Each infrastructure investment must serve a working scenario or resolve a confirmed blocking risk.

### 3.2 Preserve existing behavior while changing authority boundaries

Existing workflow engines, routers, providers, and host integrations should initially be wrapped or adapted.

Replacement requires evidence that:

- The current implementation cannot satisfy the target boundary safely.
- Consumers and stored state have been inventoried.
- The replacement has been tested against representative fixtures.
- Continuation and rollback behavior are defined.

### 3.3 Establish trust controls before expanding autonomy

The following must precede broad write-enabled or external-effect automation:

- Single-writer work projections.
- Repository-state preconditions.
- Existing-work preservation.
- Dispatch policy enforcement.
- Execution and attempt identity.
- Evidence provenance and revision binding.
- Claim-based outcome evaluation.
- Retry and recovery reconciliation.
- Exact-action approval binding where required.

### 3.4 Treat degraded behavior as a first-class deliverable

Each slice must test:

- Optional-provider unavailability.
- Required-verifier unavailability where applicable.
- Stale repository or evidence state.
- Cancellation and interruption.
- Partial outcomes.
- Unsupported requests.
- Policy denial or pending approval where applicable.

A happy-path demonstration is not sufficient.

### 3.5 Separate implementation from support declaration

A feature may progress through:

```text
Designed
   ↓
Implemented
   ↓
Partially verified
   ↓
Verified in a bounded scope
   ↓
Preview
   ↓
Supported in the declared scope
```

Support documentation must not move ahead of executable evidence.

### 3.4 Keep rollback independent and reversible

New behavior should be controlled at the smallest practical scope:

- One intent route.
- One recipe.
- One provider adapter.
- One host adapter.
- One legacy compatibility route.
- One cross-repository integration.

A global ecosystem switch should not be the only rollback mechanism.

### 3.7 Avoid numerical targets without baselines

Quality and performance targets should be established after measuring representative fixtures.

However, the following are release-blocking regardless of averages:

- Unauthorized consequential actions.
- Governance bypass through fallback, retry, delegation, or recovery.
- Destructive handling of developer work.
- Fabricated verification or approval.
- False production-success claims.
- Disclosure of secrets across unauthorized boundaries.

## 4. Delivery stages at a glance

| Stage | Objective | Primary deliverable | Expansion gate |
|---|---|---|---|
| `D0` | Establish audited current state and programme controls | Evidence-backed inventory, authority map, fixtures, and confirmed migration backlog | Critical paths and ownership are understood sufficiently for the first slices |
| `D1` | Establish minimum contracts and authority foundation | Work identity, projection revisions, core schemas, evidence and outcome invariants | Execution success cannot directly become work completion |
| `D2` | Prove read-only orchestration | Working explanation scenario with progressive discovery and graceful degradation | Explanation works without feature ceremony or source changes |
| `D3` | Prove governed write execution and recovery | Working defect-repair scenario with preservation, policy, evidence, and recovery | All tested write paths are governed and missing verification remains visible |
| `D4` | Complete core adapters and remaining single-scope scenarios | Host, memory, legacy feature, improvement, POC, and PR-review scenarios | Six-scenario coverage is demonstrated except for the required cross-repository dimension |
| `D5` | Prove cross-repository and cross-skill-pack coordination | Component workstreams, contract evidence, and aggregate outcomes | At least one required composite scenario passes, including partial failure |
| `D6` | Consolidate duplicates and verify declared host/runtime support | Shadow routing evidence, consumer migration, safe deprecations, and support matrix | Replacement behavior and rollback are proven; no competing authority remains |
| `D7` | Expand lifecycle and delivery/operations selectively | Additional recipes and provider integrations based on measured demand | Each new activity has independent acceptance and support evidence |
| `D8` | Operate continuous evaluation and improvement | Versioned evaluation suite, regression monitoring, and reviewed learning | Support remains current or is restricted when evidence regresses |

Stages indicate dependency order, not calendar commitments. Some work may proceed in parallel when it does not weaken a prerequisite gate.

## 5. Critical dependency path

```text
Repository and consumer audit
              |
              v
Authority, execution-path, and stored-state inventory
              |
              v
Minimal work identity, contracts, and projection rules
              |
              +------------------------------+
              |                              |
              v                              v
Read-only repository and capability     Policy and evidence
discovery foundation                    evaluation foundation
              |                              |
              v                              |
D2: explanation vertical slice               |
              |                              |
              +---------------+--------------+
                              |
                              v
Repository preconditions, dispatch enforcement,
execution identity, and result reconciliation
                              |
                              v
D3: defect-repair vertical slice
                              |
              +---------------+----------------+
              |               |                |
              v               v                v
Existing feature adapter   Host and memory   PR and CI evidence
              |               |                |
              +---------------+----------------+
                              |
                              v
D4: improvement, POC, feature, and review scenarios
                              |
                              v
Component identity and contract relationships
                              |
                              v
D5: cross-repository and aggregate-outcome scenario
                              |
                              v
Shadow comparison, consumer migration, and consolidation
                              |
                              v
D6+: bounded support expansion and additional lifecycle coverage
```

A catalog, broker, distributed registry, or broad recipe framework must not be inserted into the critical path unless an executable scenario demonstrates that it is necessary.

## 6. Stage D0 — Audit, mobilization, and fixture selection

### 6.1 Objective

Establish enough verified current-state knowledge to implement the first slices safely and prevent speculative repository migrations.

This stage is not intended to audit all 197 or any other assumed number of repositories deeply. Audit deeply only:

- Components required by the first slices.
- Components with potential authority or safety overlap.
- Components required to understand consumers and stored state.

Other repositories remain explicitly undiscovered, unassessed, or deferred.

### 6.2 Work packages

| ID | Work package | Provisional owner or participants | Required output |
|---|---|---|---|
| `D0-AUD-01` | Establish canonical repository inventory and source revisions | Ecosystem maintainers | Inventory with commit SHAs, visibility, status, and discovery provenance |
| `D0-AUD-02` | Audit Kit workflows, persistence, public APIs, policy, evidence, and completion paths | Kit owner | Source-linked Kit audit and consumer map |
| `D0-AUD-03` | Audit execution paths in Nexum and any overlapping runtime | Execution-runtime owners | Single-agent, delegation, retry, recovery, fallback, and completion-path map |
| `D0-AUD-04` | Audit Agentic Mods workflow, TDD, UI, and approval behavior | Host-integration owner | Separation of presentation state and any authoritative state writes |
| `D0-AUD-05` | Audit Memory Kit contracts, review decisions, persistence, and active work | Memory owner | Current memory capabilities and integration constraints |
| `D0-AUD-06` | Audit skill-pack and CI routing behavior | Skill-pack and CI owners | Router comparison and candidate-adapter options |
| `D0-AUD-07` | Audit source-analysis and catalog providers | Provider owners | Typed outputs, revision binding, coverage, and limitations |
| `D0-AUD-08` | Inspect relevant active PRs separately from default branches | Repository owners | PR dependency and conflict register |
| `D0-AUD-09` | Inventory public interfaces, consumers, stored state, and artifacts | All in-scope owners | Compatibility and migration constraints |
| `D0-AUD-10` | Select and version representative acceptance fixtures | Evaluation and domain owners | Reproducible local, defect, improvement, POC, feature, and PR fixtures |
| `D0-AUD-11` | Establish development, sandbox, artifact, and CI environments | Platform owners | Reproducible test environment without production credentials |
| `D0-AUD-12` | Confirm or reject candidate audit leads from the migration map | Architecture and security reviewers | Findings register with evidence and unresolved unknowns |

### 6.3 Required audit depth for the first slices

At minimum, trace:

#### Request and workflow paths

- Request intake.
- Explicit workflow selection.
- Existing intent inference, if any.
- Plan and phase transitions.
- Existing continuation.
- Legacy completion.
- Public CLI and programmatic entry points.

#### Execution paths

- Direct tools.
- Single agent.
- Delegated agents.
- Retry.
- Timeout.
- Cancellation.
- Recovery.
- Fallback providers.
- Host-triggered continuation.
- CI-triggered remediation where relevant.

#### State and evidence

- Lifecycle-state writers.
- Runtime checkpoints.
- Approval records.
- Test output.
- Artifact storage.
- Memory records.
- Event journals.
- CI and PR findings.
- Release evidence where relevant.

### 6.4 Fixture-selection requirements

Fixtures must include:

- A standalone repository suitable for read-only explanation.
- A repository with a known, reproducible defect.
- A dirty-worktree variant containing unrelated developer changes.
- A pre-existing test-failure variant.
- A bounded refactoring or architecture-improvement target.
- An isolated POC hypothesis with positive and negative result variants.
- A feature fixture compatible with an existing governed workflow.
- A pull-request fixture with current and stale CI evidence.
- A cross-repository producer/consumer or equivalent contract fixture.
- At least two domain skill packs where justified by the cross-repository fixture.
- Optional-provider and required-verifier failure configurations.
- An interruption and recovery configuration.

Fixture repositories must:

- Be disposable or safely isolated.
- Contain no production credentials.
- Avoid uncontrolled external side effects.
- Pin source revisions and dependencies where practical.
- Document setup, reset, execution, and expected outcomes.
- Preserve negative and degraded cases rather than testing only success.

### 6.5 Stage exit gate

D0 exits when:

1. First-slice components have source-linked audit records.
2. All relevant lifecycle and execution paths are enumerated or explicitly unknown.
3. Public consumers and stored-state dependencies are recorded.
4. Candidate audit leads are confirmed, rejected, corrected, or left explicitly unresolved.
5. The first host and execution-provider candidates are selected with rationale.
6. Acceptance fixtures are runnable in a controlled environment.
7. Confirmed critical governance gaps have containment owners.
8. Repository-specific migration cards are updated from provisional to evidence-backed where audited.
9. No implementation stage depends on an unexamined aspirational README claim.
10. Remaining unaudited repositories are explicitly outside the current support scope.

### 6.6 Rollback and containment

D0 changes should be primarily documentation, test fixtures, and audit tooling.

If inspection confirms a critical unsafe path:

- Restrict only the affected path where practical.
- Preserve existing work and records.
- Add a regression fixture before changing behavior broadly.
- Do not wait for the complete programme to address an active governance bypass or destructive operation.

## 7. Stage D1 — Minimum contract and authority foundation

### 7.1 Objective

Implement the smallest shared foundation required by the read-only and governed-write slices.

This stage should not publish every conceptual contract.

### 7.2 Initial implementation surface

Implement only what the first scenarios require:

- Common identifiers and references.
- `WorkRequest`.
- Minimal intent-assessment representation.
- `WorkContextSnapshot`.
- `RepositorySnapshot`.
- Minimal `CapabilityDescriptor`.
- Minimal `WorkPlan` and task representation.
- `EvidenceEnvelope`.
- `WorkOutcome` and claim assessments.
- Work-projection revisions.
- Basic validation and audit journaling.

Prepare, but do not necessarily expose publicly until needed:

- `ExecutionRequest`.
- `ExecutionResult`.
- Policy-decision references.
- Approval references.

### 7.3 Work packages

| ID | Work package | Dependencies | Required output |
|---|---|---|---|
| `D1-CON-01` | Select schema format, validator, module layout, and type-generation strategy | D0 Kit audit | Tested schema package and conformance checks |
| `D1-CON-02` | Implement common identifiers, timestamps, digests, references, and limitations | `D1-CON-01` | Shared primitives with valid and invalid fixtures |
| `D1-CON-03` | Implement request, context, repository, plan, evidence, and outcome schemas | `D1-CON-02` | Minimal core profile |
| `D1-CON-04` | Implement claim-state and completion invariants | `D1-CON-03` | Validators preventing unsupported completion |
| `D1-CON-05` | Implement versioned work projection and single-writer updates | D0 persistence audit | Transactional updates with optimistic concurrency or equivalent |
| `D1-CON-06` | Implement idempotency for repeated work commands | `D1-CON-05` | Duplicate-command fixtures |
| `D1-CON-07` | Implement working-tree and revision observation | D0 repository audit | Current-state snapshots with documented fingerprint limitations |
| `D1-CON-08` | Implement append-only journal or transactional outbox as needed | `D1-CON-05` | Durable local audit correlation without a broker requirement |
| `D1-CON-09` | Implement artifact references and bounded local artifact storage | D0 artifact audit | Integrity, size, sensitivity, and missing-artifact behavior |
| `D1-CON-10` | Establish compatibility fixtures and unknown-value handling | `D1-CON-03` | Safe version and enum behavior |

### 7.4 Engineering requirements

Behavioral platform changes should use appropriate test-driven development.

At minimum, tests must cover:

- Schema/type drift detection.
- Missing required fields.
- Invalid references.
- Duplicate IDs.
- Cyclic task dependencies.
- Stale projection writes.
- Duplicate idempotent commands.
- Unknown contract versions.
- Unknown enum values.
- Required claim `not_run` with attempted completed outcome.
- Production maturity without authoritative evidence.
- Failed required component hidden by aggregate completion where component outcomes are introduced.
- Sensitive-data rejection or redaction behavior.

### 7.5 Stage exit gate

D1 exits when:

1. The core profile supports a read-only explanation without feature-specific fields.
2. Work identity and projection revisions are durable.
3. There is one authoritative work-projection writer.
4. Duplicate commands do not create duplicate work.
5. Plan and outcome history is preserved.
6. Evidence records include producer, subject, revision, and limitations where applicable.
7. Execution success has no direct path to governed completion.
8. Unknown policy, health, verification, and maturity values fail safely.
9. Repository snapshots represent dirty state without claiming ownership of existing changes.
10. The initial contract surface remains limited to actual slice requirements.

### 7.6 Rollback

The new contracts and projection should initially be additive.

Rollback may disable the new intake and orchestration facade, but it must:

- Preserve existing records and artifacts.
- Retain legacy workflow behavior.
- Avoid introducing a second writer for migrated work.
- Avoid converting new evidence into legacy success flags.
- Keep confirmed safety restrictions in place.

## 8. Stage D2 — Read-only orchestration vertical slice

### 8.1 Objective

Prove this complete path:

```text
Natural-language explanation request
        ↓
Work identity and read-only constraint
        ↓
Current repository and project-context discovery
        ↓
Candidate intent assessment
        ↓
Minimum sufficient capability selection
        ↓
Single or bounded read-only plan
        ↓
Source inspection and optional specialized analysis
        ↓
Evidence-backed explanation
        ↓
Claim assessment and exploratory outcome
```

### 8.2 Work packages

| ID | Work package | Dependencies | Required output |
|---|---|---|---|
| `D2-REQ-01` | Add direct, SDK, CLI, or selected host request intake | D0 host selection, D1 core contracts | Request submission without workflow-mode selection |
| `D2-CTX-01` | Add bounded local repository and project-standard discovery | D1 snapshots | Relevant local context with traversal and size limits |
| `D2-INT-01` | Implement initial intent assessment for exploration, explanation, and tracing | D0 fixtures | Intent records with assumptions and explicit-constraint preservation |
| `D2-CAP-01` | Implement minimal local descriptor registry | D1 descriptor | Versioned local capability discovery |
| `D2-CAP-02` | Implement deterministic compatibility and trust filtering | `D2-CAP-01` | Candidate rejection and selection records |
| `D2-CAP-03` | Implement transparent deterministic ranking | `D2-CAP-02` | Minimum sufficient selection for the explanation fixture |
| `D2-CTX-02` | Implement progressive skill and source-context loading | `D2-CAP-03` | Bounded task context pack |
| `D2-REC-01` | Implement one explanation or repository-exploration recipe | D1 plan | Direct or focused read-only plan |
| `D2-PRV-01` | Wrap one generic source-inspection provider | D0 provider audit | Source-backed observations |
| `D2-PRV-02` | Wrap one specialized analyzer only if it materially improves the fixture | D0 provider audit | Typed analysis with limitations |
| `D2-OUT-01` | Implement source-grounding and no-change outcome evaluation | D1 outcome model | Evidence-backed explanation outcome |
| `D2-DEG-01` | Implement optional-provider degradation and incomplete-discovery reporting | `D2-PRV-01` | Safe fallback and visible limitations |

### 8.3 Required scenarios

1. Explain a bounded function or module.
2. Explain a cross-file execution path.
3. Explore repository structure without modifying files.
4. Preserve an explicit “do not modify” constraint.
5. Proceed with safe discovery when exact source locations are initially unknown.
6. Avoid loading an entire skill pack when one skill is sufficient.
7. Avoid specialist delegation for a straightforward explanation.
8. Continue with generic inspection when an optional analyzer is unavailable.
9. Report unknown dynamic behavior rather than inventing it.
10. Distinguish current source from conflicting documentation.
11. Reject out-of-scope repository reads.
12. Complete the explanation without claiming tests, implementation, release, or deployment.

### 8.4 Measurements

Establish baselines for:

- Intent-selection correctness.
- Capability-selection usefulness.
- Time to first useful result.
- Number of loaded skills and context bytes.
- Number of tasks and agents used.
- Source-reference coverage.
- Unsupported dynamic-behavior claims.
- Optional-provider fallback correctness.
- Unnecessary clarification and approval interruptions.
- Developer rating of explanation usefulness in evaluation fixtures.

### 8.5 Stage exit gate

D2 exits when:

- The explanation path works end to end in the declared fixture scope.
- No source files are modified.
- No feature specification, TDD stage, or release gate is introduced.
- Material explanation claims cite evidence.
- Unsupported dynamic behavior is disclosed.
- Capability selection is inspectable.
- An installed but unavailable optional provider is not treated as healthy.
- Generic fallback remains governed and discloses reduced analysis depth.
- The result reports unperformed actions accurately.
- Rollback disables the new facade without changing repository state.

### 8.6 Expansion decision

Proceed to broad write automation only through D3. Do not use D2 success to claim:

- General architecture-review support.
- Multi-host support.
- Complete Rails or other stack coverage.
- Runtime observability.
- Automatic impact-analysis completeness.
- Production readiness.

## 9. Stage D3 — Governed write, evidence, and recovery vertical slice

### 9.1 Objective

Prove a defect-repair path that preserves developer work and derives outcomes from evidence.

```text
Defect-fix request
        ↓
Existing-work and repository-state adoption
        ↓
Reproduction and baseline discovery
        ↓
Bounded repair plan and regression claims
        ↓
Capability, policy, and repository-preflight checks
        ↓
Governed execution attempt
        ↓
Actual diff and result reconciliation
        ↓
Revision-bound verification
        ↓
Completed, partial, failed, or waiting outcome
        ↓
Interruption, retry, and recovery verification
```

### 9.2 Work packages

| ID | Work package | Dependencies | Required output |
|---|---|---|---|
| `D3-EXE-01` | Implement bounded execution requests and results | D1, execution audit | Work/task/plan/attempt correlation and request digests |
| `D3-EXE-02` | Adapt one execution-provider path | `D3-EXE-01` | Single governed executor integration |
| `D3-POL-01` | Implement action authorization and dispatch revalidation | `D3-EXE-01` | Allowed, denied, and approval-required behavior |
| `D3-POL-02` | Enforce repository and path scope at execution | `D3-POL-01` | Filesystem boundary and protected-path tests |
| `D3-POL-03` | Evaluate subprocess, network, and credential effects | Execution audit | Controlled test/build execution profile |
| `D3-WRK-01` | Implement existing-work classification and preservation | D1 repository snapshots | Dirty-worktree adoption and unrelated-change protection |
| `D3-WRK-02` | Implement baseline and pre-existing-failure records | `D3-WRK-01` | Before/after evidence distinction |
| `D3-REC-01` | Compose defect investigation and defect repair | D2 planning, D3 baseline | Adaptive defect-repair plan |
| `D3-EVD-01` | Implement revision-bound regression evidence | D1 evidence, test fixture | Claim assessments on the resulting state |
| `D3-OUT-01` | Implement partial outcomes for unavailable or failed verification | D3 evidence | Honest verified/unverified repair reporting |
| `D3-REC-02` | Implement cancellation and timeout handling | `D3-EXE-02` | Actual-state reporting and no blind cleanup |
| `D3-REC-03` | Implement crash recovery and checkpoint reconciliation | `D3-EXE-02` | Recovery plan with current-state validation |
| `D3-REC-04` | Implement retry identity and side-effect certainty handling | `D3-REC-03` | No blind repetition of uncertain effects |
| `D3-APR-01` | Implement exact-action approval binding if the slice includes a gated action | D3 policy | Payload/target binding and material-change invalidation |

### 9.3 Required scenarios

1. Fix a reproducible defect in a clean fixture.
2. Fix a defect while preserving unrelated staged, unstaged, and untracked changes.
3. Continue from a partially implemented correction.
4. Distinguish a pre-existing test failure from a new regression.
5. Diagnose without modifying when only investigation is requested.
6. Produce a candidate patch when tests cannot run, with claims left unverified.
7. Reject a model assertion that tests passed without test evidence.
8. Prevent writes outside authorized paths.
9. Evaluate a test script that requests network or credentials separately from source-edit permission.
10. Cancel execution and report actual repository state.
11. Recover after an executor interruption without resetting the worktree.
12. Retry with a new attempt ID after reconciling the previous attempt.
13. Treat a consequential timeout as uncertain if external effects are in scope.
14. Continue unrelated safe work while an approval-dependent task is waiting.
15. Reevaluate approval when a payload, artifact, or target changes.
16. Prevent fallback to an ungoverned shell or provider after denial.

### 9.4 Stage exit gate

D3 exits when:

- Every tested execution and recovery path crosses governance.
- Existing developer changes are preserved in all fixtures.
- Execution results correlate with the exact request and repository preconditions.
- Post-execution state is reconciled rather than inferred from agent summaries.
- Regression evidence applies to the resulting state.
- Pre-existing failures are distinguished from new failures.
- Unavailable tests produce `not_run` or an appropriate limitation, never a pass.
- Execution success alone cannot produce completed work.
- Cancellation and recovery preserve history.
- Retry and fallback cannot expand permissions or repeat uncertain effects blindly.
- Rollback disables automatic repair routing without exposing an ungoverned write path.

### 9.5 Expansion decision

D3 success supports only the tested:

- Repository shape.
- Execution provider.
- Sandbox profile.
- Host or direct interface.
- Defect-repair scenario.
- Verification providers.
- Recovery behavior.

It does not by itself support arbitrary migrations, cross-repository delivery, production operations, or autonomous releases.

## 10. Stage D4 — Complete the core adapters and remaining bounded scenarios

### 10.1 Objective

Complete the single-repository or otherwise bounded portions of the six-scenario initial slice:

- Explanation.
- Defect repair.
- Existing-implementation improvement.
- POC.
- Feature implementation through an existing governed path.
- Pull-request review.

Add only the host, memory, CI, and legacy adapters required by those scenarios.

### 10.2 Track A — Existing feature-workflow adapter

**Dependencies:** D0 workflow and consumer audit, D1 identity and outcome model, D3 governance.

**Work**

1. Preserve explicit legacy workflow entry points.
2. Map legacy and universal work identities.
3. Capture request and repository state.
4. Invoke the existing workflow through one bounded path.
5. Convert legacy artifacts and results into references and observations.
6. Evaluate required claims independently of legacy success.
7. Test explicit mode compatibility and inferred feature routing.
8. Run inferred routing in shadow mode before enabling automatic write dispatch.
9. Verify rollback to explicit legacy selection without governance downgrade.

**Exit tests**

- Existing consumers retain behavior or pass approved migrations.
- New feature and existing-feature expansion are distinguished by current state.
- No second lifecycle writer appears.
- Legacy `done` does not automatically become verified completion.
- Pull-request creation, merge, release, and deployment remain unperformed unless separately requested and authorized.

### 10.3 Track B — Improvement recipe

**Dependencies:** D2 discovery, D3 governed writes and evidence.

**Work**

- Add bounded refactoring or architecture-improvement selection.
- Discover callers, tests, and public contracts.
- Establish a proportionate baseline.
- Reuse strong existing characterization where valid.
- Add focused baseline checks only when risk justifies them.
- Bound the implementation diff.
- Evaluate behavior preservation and compatibility separately.
- Support assessment-only requests without implementation.

**Exit tests**

- A read-only improvement question produces recommendations only.
- A bounded implementation preserves explicit public contracts.
- Refactoring does not require an artificial newly failing feature test.
- Unrelated cleanup is excluded.
- Missing baseline evidence limits improvement claims.

### 10.4 Track C — POC recipe

**Dependencies:** D2 planning, D3 bounded execution where the POC runs code.

**Work**

- Define hypothesis and success/failure/stop criteria.
- Isolate source, network, credentials, and resource scope.
- Run the experiment.
- Record setup, observations, and limitations.
- Support positive, negative, and inconclusive outcomes.
- Assign experimental maturity.
- Prevent automatic production promotion.

**Exit tests**

- Production-release gates are not imposed unnecessarily.
- Production credentials are not granted by experimental classification.
- A hypothesis-disproving POC can complete successfully.
- A running POC is not automatically labeled production-ready.
- Promotion creates a revised objective and verification plan.

### 10.5 Track D — PR and CI integration

**Dependencies:** D0 CI audit, D1 evidence, D2 read-only planning.

**Work**

- Resolve repository, base, head, and reviewed revision.
- Retrieve the relevant diff and surrounding source context.
- Ingest only applicable CI evidence.
- Produce revision-bound findings.
- Report residual review limitations.
- Keep remediation, external comments, approval, and merge separate.

**Exit tests**

- Stale CI results are rejected as current evidence.
- Review-only work performs no source or external PR mutation.
- “No findings” is scoped and does not assert defect absence.
- “Review and fix” creates a bounded conditional repair task with new verification.

### 10.6 Track E — Host and memory integration

**Dependencies:** D0 host and memory audits, D1 work projection, D3 approval behavior if used.

**Host work**

- Submit and continue work.
- Present assumptions, progress, outcomes, and limitations.
- Present exact decisions and approvals.
- Handle disconnect and reconnect.
- Keep UI state separate from lifecycle state.

**Memory work**

- Retrieve bounded, relevant memory with provenance and review state.
- Treat recalled memory as context rather than current verification.
- Submit work-linked learning proposals.
- Continue safely when memory is unavailable.

**Exit tests**

- Host disconnect does not grant approval or fabricate completion.
- Reconnection reads current authoritative state.
- Memory conflicts with source remain visible.
- Memory unavailability does not unnecessarily block safe work.
- Learning capture does not modify policy automatically.

### 10.7 Stage D4 exit gate

D4 exits when:

1. Explanation, defect repair, improvement, POC, feature, and PR-review scenarios pass in their declared bounded scopes.
2. Every scenario has success, failure, and relevant degraded fixtures.
3. Existing workflow compatibility is demonstrated.
4. The host and memory adapters required by the scenarios pass runtime tests.
5. No scenario requires manual internal capability selection.
6. No unsupported host, stack, maturity, or execution-path claim is made.
7. Context and delegation overhead are measured against direct execution.
8. Routing remains preview or shadow-only where evaluation is insufficient.
9. The remaining required cross-repository scenario has an audited fixture and contract relationship.
10. Support records reflect actual verification rather than implementation presence.

## 11. Stage D5 — Cross-repository and cross-skill-pack coordination

### 11.1 Objective

Demonstrate one coherent engineering request spanning multiple repositories and at least two relevant skill or knowledge providers where justified by the fixture.

The fixture should represent a real contract dependency, such as:

- API producer and frontend consumer.
- Event producer and worker consumer.
- Shared package producer and downstream package consumer.
- Schema-owning backend and dependent client.

It must not be an artificial scenario that touches multiple repositories merely to satisfy a count.

### 11.2 Work packages

| ID | Work package | Dependencies | Required output |
|---|---|---|---|
| `D5-CAT-01` | Resolve stable repository and component identities for the fixture | D0 audit | Component containment and identity evidence |
| `D5-CAT-02` | Implement one contract-based relationship type | `D5-CAT-01` | Revision-bound producer/consumer relationship |
| `D5-CAT-03` | Distinguish candidate, supported, affected, excluded, and unknown scope | `D5-CAT-02` | Evidence-based scope assessment |
| `D5-CAT-04` | Handle stale indexes and current local repository differences | D1 snapshots | Refresh or limitation behavior |
| `D5-PLN-01` | Implement component workstreams and dependencies | D3 planning | Cross-repository plan with component scopes |
| `D5-PLN-02` | Add contract and integration claims | `D5-PLN-01` | Component and integration verification profile |
| `D5-POL-01` | Enforce independent repository permissions | D3 policy | No cross-repository privilege accumulation |
| `D5-EXE-01` | Execute bounded component tasks with safe concurrency | `D5-PLN-01`, `D5-POL-01` | Correlated component attempts and artifacts |
| `D5-OUT-01` | Implement component and aggregate outcome evaluation | D3 outcomes | Partial aggregate outcomes without concealed failure |
| `D5-REC-01` | Test interruption and recovery across workstreams | D3 recovery | Recovery without duplicate writes or external effects |
| `D5-SKP-01` | Select granular capabilities from relevant domain packs | D2 registry | Minimum sufficient cross-pack selection |

### 11.3 Required scenarios

1. Discover the owning producer and a supported consumer from evidence.
2. Avoid adding a similarly named but unrelated repository.
3. Handle incomplete consumer discovery without claiming complete impact.
4. Handle an inaccessible related repository as a limitation.
5. Run independent read-only investigations concurrently where safe.
6. Preserve separate dirty-worktree state in each repository.
7. Prevent one component’s credentials or permissions from leaking into another.
8. Complete one component while another remains unverified.
9. Fail one required component and preserve useful results elsewhere.
10. Detect a contract incompatibility during integration verification.
11. Replan when a new consumer is discovered.
12. Recover after interruption without repeating completed component work blindly.
13. Keep pull-request creation, merge, publication, and deployment separate.
14. Produce an aggregate partial outcome whenever a required component is unresolved.

### 11.4 Stage exit gate

D5 exits when:

- The selected composite scenario works end to end in its declared scope.
- Component identities and relationships have evidence and revision binding.
- Each component has independent scope, policy, execution, evidence, and outcome records.
- Contract and integration claims are evaluated separately.
- At least two relevant skill or knowledge providers are selected granularly where the fixture requires them.
- Unnecessary providers and repositories are excluded.
- Failed or unverified required components prevent unconditional aggregate completion.
- Incomplete catalog coverage prevents complete-consumer claims.
- Recovery preserves actual state across workstreams.
- No atomic cross-repository delivery guarantee is implied.

## 12. Stage D6 — Consolidation, portability, and support hardening

### 12.1 Objective

Remove duplicate authority only after replacements work, and convert verified slices into explicit preview or supported declarations.

This stage is not a mandate to retire every existing router or workflow.

### 12.2 Consolidation work

#### Lifecycle and completion

- Confirm one work-projection writer.
- Migrate consumers from duplicate lifecycle transitions.
- Separate host presentation state from authoritative work state.
- Keep runtime checkpoints within execution authority.
- Remove alternate completion paths or place them behind common evaluation.
- Preserve historical work and continuation behavior.

#### Routing

- Run existing and shared routers against identical labeled fixtures.
- Compare candidate recall, selection quality, context use, latency, and prohibited selections.
- Retain provider-specific recommendation where it adds value.
- Move shared compatibility, trust, health, and policy constraints to the common resolver.
- Deprecate duplicate routing only after consumers migrate and rollback is proven.

#### Contracts and persistence

- Migrate stored records with explicit provenance.
- Preserve original records and unknown values.
- Test old and current schema versions.
- Test continuation of historical work.
- Avoid automatic evidence or approval promotion.
- Retain read compatibility where required.

### 12.3 Portability work

For each proposed host or runtime:

1. Identify the exact adapter and supported profile.
2. Establish a reproducible environment.
3. Run the declared scenarios.
4. Test disconnect, cancellation, timeout, and approval behavior.
5. Test unknown contract versions.
6. Measure behavior differences.
7. Record unsupported operations.
8. Publish a host-specific support declaration only after tests pass.

Do not infer host portability from shared schemas alone.

### 12.4 Production-readiness hardening

As required by declared scope:

- Sandbox escape and path-traversal testing.
- Network and credential isolation.
- Secret-redaction testing.
- Artifact retention and recovery.
- Provider revocation and quarantine.
- Policy-cache and outage behavior.
- Approval expiry and revocation.
- Audit-journal recovery.
- Resource and budget exhaustion.
- Large-repository performance.
- Backup and restore.
- Migration and rollback drills.

### 12.5 Support-promotion requirements

An activity may move to preview or supported status only with:

- Named owner.
- Exact supported scope.
- Current test-run references.
- Component revisions.
- Required failure and recovery evidence.
- Known limitations.
- Compatibility and migration documentation.
- Rollback procedure.
- User-visible reporting behavior.
- Evaluation results appropriate to risk.

### 12.6 Stage exit gate

D6 exits for each consolidated capability when:

- Consumers no longer require the superseded authority.
- Stored work remains readable and continuable as declared.
- Duplicate state writers are removed or rendered non-authoritative.
- Routing changes are supported by comparison evidence.
- Host and runtime support claims match runtime tests.
- Rollback does not restore unsafe behavior.
- Deprecation and continuation behavior are documented and tested.
- Coverage records and user documentation match current evidence.

## 13. Stage D7 — Selective lifecycle, release, and operational expansion

### 13.1 Expansion criteria

A new lifecycle activity should enter implementation only when at least one of the following applies:

- It is required by a measured developer need.
- It resolves a repeated failure in existing scenarios.
- It unlocks a high-value cross-repository workflow.
- It closes a confirmed safety or evidence gap.
- It reuses existing infrastructure with bounded incremental cost.
- It is necessary for a declared product-support commitment.

Avoid expanding solely because the taxonomy contains an unused label.

### 13.2 Candidate expansion waves

The order remains subject to audit and measured demand.

#### Wave A — Investigation and validation depth

- Performance investigation.
- Flaky-test diagnosis.
- CI-failure diagnosis.
- Compatibility validation.
- Test-quality engineering.
- Documentation synchronization.

These build naturally on existing context, execution, and evidence infrastructure.

#### Wave B — Research, design, and migration depth

- External technical research with provenance.
- Technology evaluation.
- Architecture-design alternatives.
- API and database design.
- Dependency and framework migration.
- Data-migration planning.

External research and migration require additional source-provenance, network, script-execution, and data-risk controls.

#### Wave C — Delivery preparation and controlled release

- Pull-request preparation.
- Release-readiness assessment.
- Artifact and provenance integration.
- Controlled registry fixtures.
- Exact publication requests and reconciliation.
- Deployment-readiness reporting.

Live publication or deployment requires independently approved fixtures, exact-target controls, and external-state reconciliation.

#### Wave D — Operations and learning

- Authorized operational observation.
- Incident timelines and diagnosis.
- Preauthorized containment runbooks where explicitly implemented.
- Recovery verification.
- Postmortems and reviewed learning.
- Process-improvement evaluation.

Production mutation remains outside support unless separately designed, authorized, and tested.

### 13.3 Expansion work-package template

Every new activity must specify:

```text
Activity and requested outcomes
User and measured demand
Starting points
Repository shapes
Hosts and execution paths
Maturity targets
Recipe and capability needs
Required claims and evidence
Policy and approval behavior
Failure and degradation behavior
Recovery behavior
Fixtures and acceptance tests
Metrics and baseline comparison
Owner and dependencies
Migration and compatibility
Rollback
Preview/support declaration
Known unsupported scope
```

### 13.4 Stage exit gate

Each expansion exits independently. There is no requirement to declare the entire taxonomy supported.

An expansion is complete only when its declared scenarios pass and unsupported dimensions remain explicit.

## 14. Stage D8 — Continuous evaluation and improvement

### 14.1 Objective

Maintain trustworthy support as repositories, providers, contracts, policies, and models change.

### 14.2 Continuous activities

- Run contract and invariant tests on relevant changes.
- Run representative scenario tests at defined revision boundaries.
- Reevaluate support after material provider or schema changes.
- Detect stale catalog and capability data.
- Track intent and capability-routing corrections.
- Measure unnecessary blocking and excessive orchestration.
- Compare direct execution with delegation.
- Monitor regression escapes and unsupported completion.
- Test recovery and rollback periodically.
- Review proposed memory lessons.
- Reassess evaluation fixtures for contamination and overfitting.
- Add newly discovered failure modes as regression fixtures.
- Restrict support when required evidence regresses.

### 14.3 Support regression response

When a required acceptance scenario fails:

1. Identify the affected activity and scope.
2. Mark verification as regressed.
3. Restrict preview or support where necessary.
4. Disable only the affected route or provider where practical.
5. Preserve current work and artifacts.
6. Avoid fallback to an ungoverned implementation.
7. Add a regression fixture.
8. Restore support only after the full relevant gate passes.

## 15. Parallel workstreams

Work may proceed concurrently when dependencies and authority boundaries are preserved.

| Workstream | May begin after | Must not prematurely claim |
|---|---|---|
| Repository and consumer audit | Programme start | Complete ecosystem inventory |
| Evaluation-fixture construction | Programme start | Product support based on fixtures alone |
| Schema and validation foundation | Initial Kit audit | Universal contract adoption |
| Read-only context and capability discovery | D1 primitives | Write or production readiness |
| Sandbox and policy test harness | Execution audit | Effective isolation without adversarial tests |
| Existing-router shadow harness | Router audit and fixture availability | Authority to execute shadow selections |
| Host UX prototypes | Work and outcome semantics are stable | Host lifecycle authority or support |
| Memory retrieval adapter design | Memory audit | Memory as current verification or policy |
| CI and PR fixtures | CI provider audit | Current evidence from stale revisions |
| Monorepo/catalog experiments | Local snapshot model | Complete component or consumer discovery |
| Release-fixture design | Release audit | Publication or deployment support |
| Documentation migration | Current support evidence exists | Aspirational design as current behavior |

### 15.1 Serialization requirements

The following must not proceed concurrently in a way that creates competing behavior:

- Legacy and universal lifecycle writes for one work item.
- Shadow and live write execution against the same mutable state.
- Policy migration and relaxation of existing controls.
- Stored-state migration and retirement of required legacy readers.
- Cross-repository writes before per-repository scope and preconditions are established.
- Support promotion before acceptance evidence is available.

## 16. Provisional ownership and work allocation

Final assignments require D0 audit.

| Work area | Proposed canonical owner | Contributing components |
|---|---|---|
| Work contracts, projection, plans, claims, and outcomes | `agentic-sdlc-kit` | Schema reviewers and affected consumers |
| Intent assessment and recipe selection | `agentic-sdlc-kit` | Domain packs and evaluation owners |
| Capability registry and resolution | `agentic-sdlc-kit` | Existing router and provider owners |
| Execution adapter, sandbox, checkpoints, and recovery | Execution-runtime owner, provisionally Nexum | Kit policy and provider owners |
| Host interaction and approval presentation | Host-integration owner, provisionally Agentic Mods | Kit and host maintainers |
| Durable memory retrieval and learning proposals | `agent-memory-kit` | Kit context and evaluation owners |
| Domain knowledge and granular descriptors | Skill-pack owners | Capability resolver owner |
| Source and flow evidence | Relevant analysis-provider owners | Catalog and evidence-contract owners |
| CI and PR findings | `ci-agent` or audited provider | Kit evidence and host owners |
| Repository and component observations | Audited catalog implementation owner | Source, build, CI, and deployment providers |
| Deterministic verification workflows | `engineering-workflows` or audited provider | Domain and evaluation owners |
| npm release preparation and publication | `npm-release-kit` | Governance and artifact-store owners |
| Model-provider integration | Audited SDK/client owner | Security and evaluation owners |
| Acceptance fixtures and support evaluation | Evaluation owner with repository maintainers | All slice participants |

A component contributing evidence or knowledge does not thereby acquire lifecycle or completion authority.

## 17. Backlog management and prioritization

### 17.1 Work-item states

Use a simple delivery state model:

- Proposed.
- Audit blocked.
- Ready.
- Active.
- Verification.
- Blocked.
- Verified.
- Rolled back.
- Abandoned.

“Verified” requires test-run and revision references.

### 17.2 Priority classes

| Priority | Meaning |
|---|---|
| `P0` | Authority, safety, preservation, evidence integrity, or recovery prerequisite |
| `P1` | Required for the initial six scenarios and core developer experience |
| `P2` | Required for cross-repository coordination, compatibility, consolidation, or declared host support |
| `P3` | Broader lifecycle expansion justified after the core slices |
| `Deferred` | No current scenario or confirmed risk justifies implementation |

### 17.3 Prioritization rule

Prioritize in this order:

1. Active unauthorized or destructive behavior.
2. Competing authority and unsupported completion.
3. Developer-work preservation.
4. Evidence and recovery correctness.
5. Read-only useful outcomes.
6. Governed write outcomes.
7. Initial scenario completion.
8. Cross-repository correctness.
9. Compatibility and consolidation.
10. Broader lifecycle features.

This order may be adjusted only with documented risk and dependency rationale.

### 17.4 Scope-control rule

If a work package does not contribute to:

- A current exit gate.
- A confirmed containment need.
- A required acceptance fixture.
- A measured developer-use case.

it should be deferred rather than added speculatively.

## 18. Engineering standards for platform implementation

### 18.1 Behavioral changes

Use TDD or an equivalent test-first approach where appropriate for the platform’s own behavior, especially for:

- Lifecycle transitions.
- Policy decisions.
- Approval binding.
- Claim evaluation.
- Existing-work preservation.
- Capability filtering.
- Retry and recovery.
- Legacy-state mapping.
- Aggregate outcomes.

### 18.2 Contract changes

Every public contract change requires:

- Schema and version update.
- Generated-type or static-conformance validation.
- Valid and invalid fixtures.
- Backward-compatibility assessment.
- Unknown-field and enum behavior.
- Stored-record migration assessment.
- Consumer-impact assessment.
- Security review for policy, evidence, approval, or completion semantics.

### 18.3 Repository changes

Every implementation change must:

- Preserve unrelated developer work.
- Identify its base and resulting revisions.
- Follow project standards.
- Include proportional tests.
- Avoid unrequested broad refactoring.
- Record unavailable checks.
- Avoid generated artifacts unless required.
- Report external actions separately.

### 18.4 Integration changes

Every integration must test:

- Version negotiation.
- Authentication or trusted-channel behavior where applicable.
- Timeout and cancellation.
- Duplicate commands.
- Retry safety.
- Provider unavailability.
- Evidence correlation.
- Recovery where supported.
- Rollback.

### 18.5 Documentation changes

Documentation must label content as:

- Proposed.
- Implemented but unverified.
- Preview.
- Supported within a declared scope.
- Degraded.
- Deprecated.
- Withdrawn.

Avoid terms such as “complete,” “universal,” “production-ready,” or “all hosts supported” without bounded evidence.

## 19. Test and assurance strategy

### 19.1 Test layers

| Layer | Purpose |
|---|---|
| Schema unit tests | Validate records, versions, enums, references, and limits |
| Cross-field invariant tests | Prevent invalid plans, approvals, evidence, and outcomes |
| Projection concurrency tests | Enforce one writer, idempotency, and stale-update rejection |
| Routing fixtures | Evaluate intent and capability selection |
| Repository fixtures | Test clean, dirty, monorepo, and multi-repository state |
| Provider integration tests | Prove real request/result interoperability |
| Policy adversarial tests | Attempt denial bypass, privilege expansion, and approval reuse |
| Sandbox tests | Test path, process, network, credential, and resource boundaries |
| Evidence tests | Reject wrong producer, revision, environment, or stale evidence |
| Recovery tests | Interrupt, reconcile, resume, and avoid duplicate effects |
| Host tests | Verify presentation, disconnect, reconnect, correction, and approval behavior |
| Legacy compatibility tests | Preserve consumers and historical work without false evidence promotion |
| Cross-repository tests | Verify component outcomes and aggregate partial completion |
| Evaluation tasks | Measure usefulness, efficiency, correctness, and developer acceptance |

### 19.2 Negative tests are mandatory

A slice cannot exit solely with happy-path tests.

At minimum, include:

- Optional provider unavailable.
- Required verifier unavailable.
- Repository state changed.
- Existing unrelated changes present.
- Policy denial.
- Approval pending or invalid where applicable.
- Duplicate command.
- Interrupted execution.
- Stale evidence.
- Unsupported request or scope.
- Partial component failure where applicable.

### 19.3 Controlled external-effect testing

External operations must use controlled fixtures such as:

- Fake providers with realistic state semantics.
- Local package-registry fixtures.
- Disposable source-control namespaces where authorized.
- Simulated timeout-after-request conditions.
- Reconciliation test doubles backed by actual observable state.
- No production credentials or production targets in early slices.

A mock may prove orchestration behavior, but live-support claims additionally require the real provider integration in an authorized controlled environment.

## 20. Rollout model

### 20.1 Rollout levels

| Level | Enabled behavior | Required evidence |
|---|---|---|
| `L0` | Design and audit only | Source-linked design and audit records |
| `L1` | Shadow intent and capability routing | No execution from shadow decisions; routing evaluation available |
| `L2` | Read-only orchestration preview | Explanation scenarios, access controls, no-change verification, and degradation tests |
| `L3` | Governed local-write preview | Preservation, sandbox, evidence, partial outcomes, cancellation, and recovery tests |
| `L4` | Bounded lifecycle preview | Initial scenarios with explicit repository, host, and provider scope |
| `L5` | Cross-repository preview | Component workstreams, independent permissions, integration claims, and aggregate outcomes |
| `L6` | Supported declarations for bounded scopes | Current acceptance evidence, ownership, compatibility, rollback, and limitations |
| `L7` | Selective external-effect support | Exact-target controls, authoritative reconciliation, controlled live-provider tests, and explicit approval policy |

Higher levels do not automatically enable every activity. Support remains activity- and scope-specific.

### 20.2 Shadow routing

Shadow routing may:

- Record inferred intents.
- Record proposed recipes.
- Record selected capabilities.
- Compare with explicit developer choices.
- Measure context and predicted cost.

It must not:

- Modify files.
- Invoke external effects.
- Change work state as though the shadow plan were accepted.
- Obtain credentials.
- Execute untrusted provider code.
- Suppress existing policy behavior.

### 20.3 Preview restrictions

Preview declarations must state:

- Supported tasks and environments.
- Write and external-effect limitations.
- Stability expectations.
- Known failure modes.
- Recovery limitations.
- Rollback mechanism.
- Feedback and evaluation process.

Preview is not an exception to governance or evidence requirements.

## 21. Rollback strategy

### 21.1 Rollback categories

| Category | Safe rollback behavior |
|---|---|
| Intent route | Return to read-only discovery or explicit legacy selection |
| Recipe | Disable new automatic selection while retaining existing governed execution |
| Capability provider | Quarantine or disable the provider and resolve a governed alternative |
| Host adapter | Stop new submissions while preserving inspection and recovery of existing work |
| Execution adapter | Stop new dispatch and reconcile active attempts before fallback |
| Legacy adapter | Return to explicit legacy use only if one writer and current controls remain intact |
| Catalog integration | Use local discovery and disclose reduced ecosystem visibility |
| Cross-repository route | Stop new coordinated dispatch while retaining component outcomes |
| Release integration | Stop publication and preserve artifact and reconciliation records |
| Stored-contract migration | Restore compatible readers or pause writes according to tested migration policy |

### 21.2 Rollback drills

Before support promotion, test:

- Disablement during idle work.
- Disablement with waiting work.
- Disablement with interrupted execution.
- Continuation of work created before disablement.
- Historical artifact and evidence access.
- Prevention of duplicate external effects.
- Preservation of denials and expired approvals.
- No restoration of duplicate lifecycle writers.
- No loss of developer changes.

### 21.3 Data compatibility

Code rollback must not make new work records unreadable.

Where backward compatibility cannot be guaranteed:

- Pause new writes before rollback.
- Retain a compatible read/recovery service.
- Export recovery information.
- Document the restriction.
- Test the procedure before rollout.

## 22. Milestone scorecard

Each stage should produce a scorecard containing:

```text
Stage and scope
Component revisions
Contract and taxonomy versions
Fixture versions
Test environment
Scenarios attempted
Scenarios passed
Scenarios failed
Degraded scenarios passed
Unsupported dimensions
Unauthorized-action test results
Existing-work preservation results
Evidence and completion reliability
Recovery and rollback results
Routing quality and correction rate
Context and delegation overhead
Time to first useful result
Developer evaluation results
Known limitations
Support declaration recommended
Open blockers and owners
```

### 22.1 Gate decision

The gate decision must be one of:

- Proceed.
- Proceed with bounded preview restrictions.
- Remain in shadow mode.
- Remain read-only.
- Restrict a provider or route.
- Repeat the stage after correction.
- Abandon the approach with recorded findings.

Gate decisions must not be inferred from the percentage of completed implementation tasks.

## 23. Metrics and expansion decisions

### 23.1 Core delivery metrics

| Metric | Initial use |
|---|---|
| Intent-routing accuracy | Determine whether automatic routing can expand beyond shadow mode |
| Constraint-preservation rate | Detect ignored read-only, scope, maturity, and delivery constraints |
| Capability-selection quality | Determine whether selected providers are useful and sufficient |
| Prohibited-selection rate | Block expansion when compatibility or policy is violated |
| Existing-work preservation | Block write expansion after any destructive violation |
| Completion-claim reliability | Determine whether outcomes match accepted evidence |
| Unsupported-completion rate | Block support promotion when required claims remain unresolved |
| Regression escape rate | Assess engineering quality of produced changes |
| Recovery success | Determine whether interrupted work can resume safely |
| Duplicate-side-effect incidents | Block external-effect expansion after unsafe repetition |
| Unnecessary blocking rate | Identify avoidable governance friction |
| Context efficiency | Detect excessive skill, memory, repository, and prompt loading |
| Delegation benefit | Compare quality, cost, and latency with direct execution |
| Time to first useful result | Assess developer experience |
| Cross-repository outcome accuracy | Detect concealed component failures |
| Developer acceptance | Assess usefulness and maintainability of results |

### 23.2 Establishing targets

For each metric:

1. Define the measurement method.
2. Establish a fixture baseline.
3. Segment by activity and risk.
4. Identify release-blocking conditions.
5. Set numerical targets only after sufficient observations.
6. Reassess targets when fixtures or support scope change materially.

### 23.3 Expansion decision examples

- Do not expand automatic write routing if read-only constraints are violated.
- Do not expand delegation if it increases cost without measurable outcome benefit.
- Do not remove existing routers based only on selection parity; evaluate safety and context efficiency too.
- Do not add more recipes if initial intent confusion remains unresolved.
- Do not enable external effects if timeout reconciliation is unreliable.
- Do not claim broad host portability if only one host has runtime evidence.
- Do not claim complete lifecycle coverage because every family has a design recipe.

## 24. Programme risks and responses

| Risk | Early indicator | Response |
|---|---|---|
| Audit expands indefinitely | No fixture selection after repeated inventory additions | Time-box deep audit to first-slice components and mark the rest undetermined |
| Contract surface grows before use | Public schemas without consumers | Restrict implementation to core profile and require consumer justification |
| New orchestrator duplicates existing workflows | Two plans or state writers for one run | Wrap existing behavior and enforce single-writer tests |
| Governance becomes excessive ceremony | Safe read-only tasks waiting for approvals | Apply action-based policy and measure unnecessary blocking |
| Automatic routing causes writes on ambiguous requests | Review or explanation requests producing patches | Require conservative change expectations and read-only fallback |
| Existing work is damaged | Dirty-worktree fixture differences | Stop write rollout, preserve state, and add regression coverage |
| Alternate execution paths bypass controls | Retry or recovery tests avoid dispatch policy | Restrict affected paths and enforce complete mediation |
| Evidence looks valid but applies to another revision | Revision-mismatch fixtures accepted | Strengthen subject binding and freshness checks |
| Provider availability is assumed | Installed provider fails at dispatch | Add runtime-status observations and revalidation |
| Context and delegation costs explode | Simple requests invoke many skills or agents | Enforce minimum sufficient selection and compare direct execution |
| Catalog produces false confidence | Incomplete graph generates complete-impact claims | Record coverage and prohibit unsupported completeness claims |
| Cross-repository work hides failure | Aggregate success with unresolved component | Require component outcomes and aggregate partial derivation |
| Rollback restores unsafe legacy behavior | Rollback drill skips new controls | Make governance invariants mandatory in both paths |
| Documentation declares support too early | README claims exceed acceptance evidence | Tie support declarations to versioned coverage records |
| Evaluation overfits fixtures | High fixture scores but poor held-out tasks | Add held-out and newly discovered tasks; track contamination |
| Programme becomes a multi-repository rewrite | Work packages lack vertical-slice outcomes | Re-scope to the current exit gate and defer unrelated changes |

## 25. Initial implementation backlog

The following backlog is intentionally limited to the first working paths.

### 25.1 P0 — Audit and trust prerequisites

- Record source revisions and active PR dependencies.
- Inventory Kit lifecycle writers and workflow consumers.
- Inventory execution, retry, recovery, and fallback paths.
- Inventory host workflow/TDD state behavior.
- Confirm stored-state and artifact formats.
- Select first host, provider, and fixtures.
- Contain any confirmed critical bypass or destructive path.
- Implement work identity and projection revisions.
- Implement claim and completion invariants.
- Implement repository snapshots and dirty-state preservation.
- Implement execution and attempt identity.
- Implement dispatch-policy enforcement.
- Implement revision-bound evidence.
- Implement recovery reconciliation.

### 25.2 P1 — First useful developer outcomes

- Implement local request intake.
- Implement minimal intent assessment.
- Implement local capability descriptors.
- Implement deterministic filtering and ranking.
- Implement progressive context loading.
- Implement explanation recipe.
- Integrate generic source inspection.
- Add optional-provider degradation.
- Implement defect investigation and repair.
- Add baseline and regression evidence.
- Add unavailable-test partial outcomes.
- Implement bounded improvement.
- Implement POC hypothesis and maturity reporting.
- Wrap one existing feature workflow.
- Implement revision-bound PR review.

### 25.3 P2 — Coordinated and portable behavior

- Implement host progress and reconnect behavior.
- Implement bounded memory retrieval.
- Implement CI revision matching.
- Implement component identity for the selected fixture.
- Implement one contract relationship.
- Implement component workstreams.
- Implement aggregate partial outcomes.
- Test independent repository permissions.
- Add cross-skill-pack capability selection.
- Run legacy and shared routing shadow comparisons.
- Test rollback and historical continuation.
- Publish bounded support records.

### 25.4 Deferred until justified

- Full taxonomy implementation.
- General-purpose remote registry federation.
- Enterprise-wide software catalog.
- Distributed event broker.
- Arbitrary third-party recipe plug-ins.
- Universal model-assisted routing.
- Automatic promotion of POCs to production.
- Autonomous production incident mutation.
- Live package publication in early slices.
- Broad multi-host support claims.
- Retirement of every legacy workflow or router.
- Complete automatic discovery of all account repositories.

## 26. Documentation completion sequence

The architecture document set should be maintained as follows:

| Stage | Documentation action |
|---|---|
| D0 | Convert aspirational current-state statements into source-linked audit findings |
| D1 | Finalize only the initial contract profile and record deferred contract decisions |
| D2 | Record explanation-scope evidence and actual routing/context measurements |
| D3 | Record execution, preservation, policy, evidence, and recovery test evidence |
| D4 | Update recipe and lifecycle coverage records for bounded scenario support |
| D5 | Update catalog, integration, and cross-repository coverage with fixture evidence |
| D6 | Finalize repository dispositions, deprecations, compatibility, and support declarations |
| D7+ | Add lifecycle activities only with independently verified coverage records |
| Continuous | Keep roadmap and acceptance plan synchronized with current test results and regressed support |

The documents remain useful even when implementation evidence disproves a proposal. Corrections should be recorded rather than preserving architectural claims for consistency.

## 27. Roadmap acceptance criteria

The roadmap is ready to guide implementation when:

1. The critical path begins with source and consumer audit rather than assumed repository behavior.
2. Deep audit is bounded to first-slice and high-risk components.
3. Read-only orchestration precedes broad write automation.
4. A governed defect-repair path precedes broad lifecycle expansion.
5. Work identity, single-writer behavior, and claim-based outcomes precede compatibility migration at scale.
6. Existing-work preservation is a mandatory write-slice gate.
7. Every execution, retry, recovery, and fallback path is included in governance verification.
8. Capability installation, health, trust, selection, and authorization remain separate implementation concerns.
9. Each stage has executable entry dependencies and exit gates.
10. Each initial scenario includes failure and degraded behavior.
11. Legacy workflow success cannot automatically become verified completion.
12. Shadow routing performs no writes or external effects.
13. Cross-repository implementation requires component identity, contract evidence, independent permissions, and aggregate outcomes.
14. Consolidation and deprecation occur only after consumer and stored-state migration.
15. Host and runtime support claims require runtime interoperability tests.
16. External-effect support requires exact-target controls and authoritative state reconciliation.
17. Rollback is tested and cannot restore an ungoverned path.
18. Preview and supported declarations remain bounded to current evidence.
19. Numerical quality targets are deferred until baselines exist, while critical safety violations remain release-blocking.
20. Work without a current scenario, containment need, or gate contribution is deferred.
21. No stage requires a distributed deployment or enterprise catalog by default.
22. No document approval authorizes merges, releases, publication, deployment, or destructive Git operations.
23. Support can be restricted independently when acceptance evidence regresses.
24. The complete six-scenario slice includes at least one genuine cross-repository and cross-skill-pack case.
25. The programme is evaluated by useful verified outcomes, not by the number of implemented abstractions.

## 28. Dependencies on other documents

| Document | Roadmap use |
|---|---|
| `ECOSYSTEM_PRODUCT_VISION.md` | Defines product outcomes and initial six scenarios |
| `UNIVERSAL_WORK_ORCHESTRATION.md` | Defines the control loop and recovery behavior implemented by D1–D5 |
| `WORK_INTENT_TAXONOMY.md` | Defines initial routing labels and evaluation requirements |
| `CAPABILITY_DISCOVERY_AND_ROUTING.md` | Defines registry, health, selection, and fallback slices |
| `UNIVERSAL_WORK_CONTRACTS.md` | Defines core profiles, invariants, versioning, and compatibility tests |
| `ADAPTIVE_WORKFLOW_RECIPES.md` | Defines explanation, defect, improvement, POC, feature, review, and composition slices |
| `DEVELOPER_CONTEXT_AND_REPOSITORY_CATALOG.md` | Defines local context, monorepo, progressive context, and contract-relationship slices |
| `CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md` | Defines provider adapters, authority boundaries, and interoperability tests |
| `GOVERNANCE_AND_AUTONOMY_MODEL.md` | Defines P0 policy, preservation, approval, evidence, and recovery prerequisites |
| `COMPLETE_DEVELOPER_LIFECYCLE_COVERAGE.md` | Defines support declarations, coverage dimensions, and expansion evidence |
| `ECOSYSTEM_MIGRATION_MAP.md` | Supplies audited migration dependencies and repository-specific dispositions |
| `ACCEPTANCE_AND_EVALUATION_PLAN.md` | Supplies executable fixtures, metrics, gate evidence, and regression evaluation |

## 29. Open planning decisions

The following require D0 audit and early implementation measurements:

- First host and request-entry interface.
- First execution provider and adapter protocol.
- First standalone and defect-fixture repositories.
- First domain skill and optional specialized analyzer.
- Whether existing Kit persistence satisfies projection and recovery requirements.
- Minimum artifact-store implementation.
- Working-tree fingerprint approach and large-repository performance.
- Initial policy decision and sandbox implementation.
- Whether the first gated write slice includes an external action or remains local-only.
- First existing feature workflow adapter.
- First PR and CI provider integration.
- First cross-repository contract fixture.
- Required skill packs for that fixture.
- Baseline routing, context, latency, and quality measurements.
- Preview and support-promotion approvers.
- Numerical routing and quality thresholds after baselines.
- Which existing routers should remain provider-specific recommenders.
- Which legacy interfaces require long-term continuation support.
- When controlled release fixtures justify implementation.
- Which additional lifecycle family has the strongest measured demand.

These decisions should be resolved at the latest responsible stage, with recorded evidence and reversible choices where practical.

## 30. Summary

The implementation roadmap is deliberately staged around trustworthy developer outcomes.

The sequence is:

1. **Audit real behavior, consumers, state, and active changes.**
2. **Establish the minimum contracts, identity, authority, and outcome invariants.**
3. **Prove one useful read-only explanation path.**
4. **Prove one governed defect-repair path with preservation, verification, and recovery.**
5. **Complete the bounded improvement, POC, feature, and review scenarios.**
6. **Prove one genuine cross-repository and cross-skill-pack composition.**
7. **Consolidate duplicate authorities only after consumers, stored work, and rollback are safe.**
8. **Expand hosts, lifecycle activities, release, and operations only within independently verified scopes.**
9. **Continuously reevaluate support as implementations and evidence change.**

The programme should stop expanding whenever it cannot preserve developer work, enforce action boundaries, recover accurately, or support its completion claims.

Its first success is not a comprehensive platform. It is a small number of engineering tasks completed coherently, safely, and honestly without requiring the developer to understand the internal toolchain.

## Inspected baseline (2026-12-21)

Added after inspection of the default branches listed in [Code Baseline](CODE_BASELINE.md) §1. The text above this section was not re-read line by line; where it calls something unimplemented that this section shows on `main`, this section is the current record.

**On `main` today.** Part of the first slice is done: work intake (Kit #378), project strictness (Kit #390) and the read-only no-change and citation checks (Kit #399, UEO-001). The `D0`–`D8` stage names here collide with decision labels D1–D6 (`PLAN_CORRECTIONS.md` item 16).

**Proposed order of the remaining work**, each item one pull request with its own acceptance criteria in [Code Baseline](CODE_BASELINE.md) §8. All are proposals with no register ID approved:

1. Done: Q1 to Q5 decided on 2026-12-21 ([Code Baseline](CODE_BASELINE.md) §6). The design set's A0–A4 text was rewritten in R-bands the same day (Q1). Next on this line: fix UEO-G1 and UEO-G2 with a migration plan for projects that rely on the `advisory` default (Q2).
2. Kit: `WorkOutcome` and `WorkProgress` for non-governed kinds, so AE-01 and AE-04 can complete at their maturity (Q5: these and `CapabilityDescriptor` are the only new contracts).
3. Nexum: depend on Kit contracts; call the completion gate (GAP-001); take the route as input (D-02).
4. Mods: show the route at prompt submit; move TDD phase and strictness to the Kit (D-03, D-05).
5. CI Agent: findings as Kit evidence (AE-06).
6. Kit: `CapabilityDescriptor` from manifest fields, with the pack routers kept as providers (D-01, Q4).
7. Kit: multi-repository route scope (AE-07).

**Acceptance criteria.** A stage is done when its AE manifests' assertions pass in a recorded run, not when its documents merge.
