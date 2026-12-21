# Ecosystem Migration Map

**Document status:** Draft migration framework; repository-specific dispositions remain provisional pending audit  
**Proposed canonical owner:** `agentic-sdlc-kit`  
**Depends on:** All preceding ecosystem architecture documents  
**Implementation status:** No repository migration is authorized or claimed by this document  
**Evidence boundary:** No referenced repository, branch, pull request, registry, or runtime path has been inspected in this design session. Current-state concerns listed here are audit leads supplied as design input, not verified findings  
**Change boundary:** This document does not authorize package publication, pull-request merges, release-tag changes, destructive Git operations, or a multi-repository rewrite

## 1. Purpose

This document defines how the existing ecosystem should evolve toward universal, intent-driven engineering orchestration without:

- Replacing working components unnecessarily.
- Creating another workflow authority.
- Breaking existing public interfaces without migration.
- Discarding existing work records or developer changes.
- Allowing legacy compatibility to become an ungoverned fallback.
- Treating design documents as proof that integrations work.

It provides:

1. A mandatory current-state audit method.
2. Proposed target responsibility and migration direction for each known component.
3. Rules for consolidating overlapping behavior.
4. Compatibility and coexistence requirements.
5. Dependency-ordered migration stages.
6. Repository and contract migration templates.
7. Acceptance and rollback requirements.
8. A method for incorporating repositories discovered beyond the initial inventory.

The detailed delivery schedule and execution milestones belong in `IMPLEMENTATION_ROADMAP.md`. This document focuses on **what moves where, what remains, and how existing behavior is preserved**.

## 2. Migration objective

The target state is:

```text
Existing hosts and public entry points
                 |
        Compatibility and host adapters
                 |
       Universal work-request interface
                 |
     Kit-owned orchestration and governance
        /          |           |          \
       /           |           |           \
 Existing      Execution     Memory      Context,
 workflows     providers     providers   catalog, and
 and recipes                             capability providers
       \           |           |           /
        \          |           |          /
         Artifacts, evidence, review,
         CI, release, and operations
                 |
       Kit-owned claims and outcomes
```

Migration should initially **wrap and adapt** useful existing behavior. Replacement is justified only when inspection and executable comparison demonstrate that adaptation is insufficient.

## 3. Migration principles

### 3.1 Audit before disposition

No repository should be marked for extraction, deprecation, merging, or deletion based on its name or documentation alone.

Each disposition requires:

- Inspected source revision.
- Public-interface inventory.
- State-ownership analysis.
- Execution and completion-path analysis.
- Existing tests and reproducible results.
- Consumer analysis.
- Compatibility requirements.
- A named target owner.
- Acceptance and rollback criteria.

### 3.2 Preserve working behavior

Existing workflows and tools should remain available during migration unless a verified security or correctness issue requires restriction.

Compatibility does not mean preserving defective behavior such as:

- Unsupported completion.
- Policy bypass.
- Destructive handling of developer work.
- Fabricated evidence.
- Unauthorized publication or deployment.

Such behavior must be explicitly contained rather than faithfully reproduced.

### 3.3 One active lifecycle writer

During migration, each work item must have exactly one authoritative lifecycle writer.

Do not run:

- A legacy workflow engine and universal orchestrator as independent writers for the same run.
- Agentic Mods and the Kit as competing lifecycle authorities.
- Nexum runtime completion and Kit work completion as equivalent state.
- An event consumer as an independent lifecycle-state writer.

Shadow operation may observe and compare decisions, but it must not perform writes or external effects.

### 3.4 No governance downgrade during fallback

Disabling or rolling back a new component must not expose an older ungoverned path.

Rollback must preserve:

- Repository and path scope.
- Existing-work preservation.
- Policy enforcement.
- Approval binding.
- Evidence and claim evaluation.
- Audit correlation.
- Consequential-action controls.

### 3.5 No wholesale contract conversion

Start with the minimum contracts needed for working vertical slices.

Do not require every repository to adopt every schema. Providers should implement only relevant profiles.

### 3.6 No automatic evidence promotion

A legacy `done`, `success`, or process-exit status must not automatically become:

- A passed verification claim.
- A completed work outcome.
- A validated maturity claim.
- A production-candidate or production claim.

Historical records may be migrated as execution observations with limitations.

### 3.7 Progressive consolidation

Duplicate routing or workflow behavior should not be removed until:

- Its actual behavior is documented.
- Consumers are identified.
- Replacement behavior is tested.
- Shadow comparisons are acceptable.
- State ownership is unambiguous.
- Rollback is safe.
- Deprecation and continuation behavior are defined.

### 3.8 Expand inventory through discovery

The initial repository list is a seed inventory, not a completeness claim.

Newly discovered components must enter the same audit and disposition process rather than being integrated implicitly.

## 4. Migration dispositions

Each audited component or internal capability should receive one or more explicit dispositions:

| Disposition | Meaning |
|---|---|
| `retain` | Keep the component and responsibility substantially unchanged |
| `extend` | Add required behavior within the existing component |
| `wrap` | Preserve implementation behind a versioned adapter |
| `adapt` | Modify public or internal integration behavior while retaining its core role |
| `extract` | Move a clearly bounded capability to its canonical owner |
| `merge` | Consolidate duplicate behavior into one implementation |
| `delegate` | Retain presentation or provider behavior but delegate authoritative decisions |
| `restrict` | Limit an unsafe or unsupported path while a correction is implemented |
| `deprecate` | Maintain temporarily with migration notice and replacement |
| `retire` | Remove after consumers, stored work, and rollback requirements are resolved |
| `defer` | Make no migration commitment until justified by a vertical slice |
| `exclude` | Keep outside the initial ecosystem integration scope |
| `undetermined` | Audit evidence is insufficient for a decision |

A repository may contain capabilities with different dispositions. Repository-level disposition must not conceal internal overlap.

## 5. Current-state evidence register

Before any repository-specific migration is approved, populate an evidence register.

### 5.1 Repository audit record

```yaml
repository: "example-repository"
auditId: "AUD-EXAMPLE-001"

source:
  canonicalLocator: "canonical-repository-locator"
  defaultBranch: "recorded-default-branch"
  commitSha: "inspected-commit"
  inspectedAt: "inspection-timestamp"

activePullRequests:
  - id: "pr-reference"
    headSha: "pr-head"
    baseBranch: "base-branch"
    status: "open"
    relevance: "specific-relevance"
    mergedIntoAuditedRevision: false

observed:
  purpose: "source-derived-purpose"
  packages: []
  entryPoints: []
  publicInterfaces: []
  hostInterfaces: []
  persistedState: []
  authoritativeStateWrites: []
  executionPaths: []
  recoveryPaths: []
  completionPaths: []
  policyChecks: []
  evidenceOutputs: []
  routingBehavior: []
  externalDependencies: []

verification:
  commands: []
  testResults: []
  environment: "test-environment"
  limitations: []

consumers:
  directCodeConsumers: []
  cliConsumers: []
  hostConsumers: []
  persistedDataConsumers: []

assessment:
  overlaps: []
  confirmedGaps: []
  securityConcerns: []
  compatibilityRequirements: []
  unknowns: []

proposedDisposition: "undetermined"
approvalStatus: "draft"
```

### 5.2 Required source evidence

Audit claims should cite:

- Repository and commit SHA.
- Relevant file and symbol locations.
- Configuration and schema definitions.
- Tests exercised.
- Runtime commands and results.
- Active pull-request status where relevant.

A README statement may describe intended behavior but cannot independently establish current implementation.

### 5.3 Active pull requests

Active pull requests must be analyzed separately from the default branch.

For each relevant PR, record:

- Whether it is open, merged, closed, stale, or superseded.
- Whether its changes exist in the audited default-branch revision.
- Which migration dependency it affects.
- Whether it conflicts with the proposed target architecture.
- Whether migration should wait for it, adapt it, or proceed independently.

Do not describe an unmerged PR as current behavior.

## 6. Candidate audit leads requiring verification

The following concerns were supplied as architecture inputs. They must be confirmed, corrected, or rejected during audit.

| Audit lead | What must be established |
|---|---|
| Kit workflow documentation may expose `app`, `feature`, `fix`, `refactor`, and `review`, with user-selected modes | Confirm the exact contract, implementation entry points, consumers, inference behavior, and compatibility constraints |
| Agentic Mods may contain workflow or TDD conductors overlapping Kit concepts | Determine whether they own durable state, merely orchestrate UI, invoke Kit behavior, or independently decide completion |
| Nexum may have multiple completion paths and remaining completion-gate defects | Enumerate single-agent, multi-agent, retry, recovery, fallback, and direct-tool paths and verify their governance behavior |
| Kit work associated with OpenCode policy enforcement may be active in a pull request | Confirm current default-branch behavior, PR status, policy boundaries, and reusable implementation |
| Agent Memory Kit work associated with MEM-018, MEM-019, or a durable-review-decision PR may affect the memory contract | Inspect actual work items and code rather than relying on identifiers or PR descriptions |
| Agentic Mods dependency updates to a Kit version may affect compatibility | Determine actual dependency ranges and runtime behavior; do not infer architectural conformance from a version update |
| An ecosystem registry may contain only a curated subset of the public repository inventory | Establish actual coverage, selection criteria, freshness, and undiscovered consumers or providers |
| Rails, Node, and CI components may each contain routing behavior | Compare their inputs, outputs, selection semantics, policy checks, state writes, and consumers before consolidation |
| Rails Flow Explorer may expose repository-flow analysis | Establish actual typed outputs, revision binding, coverage, limitations, and operational interface |
| Existing host-support claims may exceed tested interoperability | Identify hosts with reproducible runtime acceptance evidence versus adapter-only or documentation-only support |

None of these leads should be copied into a migration plan as a confirmed defect without evidence.

## 7. Proposed target ownership baseline

This table is the target architecture, not a current-state assessment.

| Component | Proposed permanent responsibility | Primary migration question |
|---|---|---|
| `agentic-sdlc-kit` | Universal work orchestration, lifecycle, policy coordination, evidence acceptance, approvals, recipes, and outcomes | Can existing workflows be wrapped without creating another work-state writer? |
| `nexum` | Execution runtime, delegation, sandboxing, checkpoints, retries, and execution recovery | Do all execution paths accept bounded authority and return governed results? |
| `agentic-mods` | Host integration, controls, interaction, progress, and approval presentation | Which lifecycle or workflow responsibilities, if any, must be delegated or retired? |
| `agent-memory-kit` | Durable observations, reviewed decisions and lessons, retrieval, and memory provenance | Can memory be integrated without becoming current evidence or policy? |
| `ci-agent` | CI and pull-request findings, diagnosis, and remediation proposals | Are findings revision-bound and connected to shared work and evidence identities? |
| `agentic-rails-pack` | Ruby/Rails skills, patterns, and capability metadata | Can granular skills be discovered without loading the entire pack? |
| `node-agent-skills` | Node.js/TypeScript skills, patterns, and relevant candidate routing | Which routing behavior should remain a provider adapter versus move to shared resolution? |
| `react-agent-skills` | React/frontend skills, testing, accessibility, architecture, and performance knowledge | What granular descriptors and applicability metadata are required? |
| `rails-flow-explorer` | Rails source, execution-flow, dependency, and impact intelligence | Can outputs conform to evidence-bearing provider contracts? |
| `engineering-workflows` | Deterministic CI, security, audit, and verification automation | Which workflows should become discoverable verification capabilities? |
| `npm-release-kit` | npm release preparation, publication, artifact identity, and provenance | Can release preparation and exact publication remain separately governed? |
| `ollama-sdk` | Model transport, structured-output support, and provider integration | Which integration needs the SDK, and how are model outputs kept non-authoritative? |
| `ollama-client` | Undetermined pending audit | Is it a separate provider, consumer, adapter, or overlapping implementation? |
| `agentic-runtime` | Undetermined pending audit | Does it overlap Nexum, host integration, orchestration, or provider execution? |
| `operator-persona-skills` | Non-authoritative working-style and decision guidance | Can guidance be loaded as ordinary skills without authority expansion? |
| `claude-config` | Undetermined host or project configuration pending audit | Does it contain host adapters, duplicated workflow instructions, credentials, or policy-like behavior? |
| `local-workbench` | Undetermined development or integration environment pending audit | Can it supply reproducible local integration fixtures without becoming a product authority? |
| Additional discovered repositories | Assigned only after source and consumer audit | Are they providers, consumers, supporting infrastructure, experiments, or out of scope? |

No repository should be created, merged, renamed, or retired solely to make this table visually tidy.

## 8. Repository migration cards

Each subsection provides a **provisional migration direction**. Tasks become implementable only after audit evidence and acceptance fixtures are attached.

### 8.1 `agentic-sdlc-kit`

#### Proposed target responsibility

Retain the Kit as the canonical owner of:

- Work identity and projection.
- Request and intent-assessment acceptance.
- Adaptive plans and recipe selection.
- Capability-resolution contracts and coordination.
- Policy decisions and approval requirements.
- Evidence acceptance and claim assessment.
- Component and aggregate work outcomes.
- Compatibility adapters for existing governed workflows.

The Kit should not absorb:

- Nexum runtime process state.
- Provider-native CI or release state.
- Every domain skill.
- All source-analysis implementations.
- Host-specific UI state.
- Durable memory internals.

#### Audit requirements

1. Inventory public APIs, CLI commands, schemas, hooks, and persisted records.
2. Trace each existing workflow mode from intake to completion.
3. Identify all lifecycle-state writers.
4. Identify policy, approval, evidence, and completion checks.
5. Determine how existing worktrees and continuation requests are handled.
6. Inspect existing registry and routing implementations.
7. Identify existing journal, event, and artifact storage.
8. Map consumers and version-compatibility commitments.
9. Verify relevant active PRs separately.

#### Provisional migration actions

| ID | Proposed action | Disposition |
|---|---|---|
| `KIT-01` | Preserve existing workflow entry points behind an audited compatibility layer | `retain`, `wrap` |
| `KIT-02` | Add the minimal core request, context, plan, evidence, and outcome contracts | `extend` |
| `KIT-03` | Add a read-only orchestration facade without altering existing workflow state | `extend` |
| `KIT-04` | Add capability resolution as a shared service rather than embedding pack-specific routing throughout workflows | `extend` |
| `KIT-05` | Introduce claim-based outcome evaluation before enabling broader write automation | `extend` |
| `KIT-06` | Adapt one existing feature workflow into a bounded recipe implementation | `adapt` |
| `KIT-07` | Add repository and component context interfaces incrementally | `extend` |
| `KIT-08` | Consolidate duplicate lifecycle decisions only after consumers and stored state are mapped | `merge` or `delegate`, conditional |
| `KIT-09` | Retain existing storage where it satisfies revision, idempotency, and recovery requirements | `retain` or `adapt`, conditional |
| `KIT-10` | Deprecate feature-only intake only after equivalent universal behavior is proven, if deprecation remains desirable | `defer` |

#### Coexistence rules

- Legacy runs and universal work items require an explicit identity mapping.
- A legacy engine invoked for a universal task must not independently mutate the universal projection.
- A new orchestration facade must not silently invoke an ungoverned legacy path.
- Shadow routing may compare inferred intent with explicit mode selection, but it must not execute the shadow plan.
- Existing workflow artifacts remain accessible through references.

#### Acceptance requirements

- Existing explicit workflow tests remain passing or have approved migrations.
- A read-only explanation completes without entering a feature workflow.
- One existing workflow can be invoked through the adapter with one lifecycle writer.
- Legacy success does not automatically become verified completion.
- Disabling automatic routing preserves the same governance boundary.

### 8.2 `nexum`

#### Proposed target responsibility

Retain Nexum as an execution provider responsible for:

- Execution sessions and agent processes.
- Bounded delegation.
- Sandbox integration.
- Runtime checkpoints.
- Retry and recovery support.
- Actual action, artifact, and result reporting.

Nexum should report execution success or failure; the Kit determines whether work-level claims and outcomes are satisfied.

#### Audit requirements

Enumerate and test:

- Single-agent execution.
- Multi-agent execution.
- Direct tools.
- Specialist delegation.
- Retry paths.
- Timeout handling.
- Cancellation.
- Crash recovery.
- Resumed execution.
- Fallback providers.
- Completion gates.
- Any direct lifecycle or evidence writes.
- Filesystem, network, credential, and external-action controls.

#### Provisional migration actions

| ID | Proposed action | Disposition |
|---|---|---|
| `NEX-01` | Adapt execution entry points to accept bounded execution requests | `adapt` |
| `NEX-02` | Add execution, attempt, plan, repository, and request-digest correlation | `extend` |
| `NEX-03` | Return structured execution results and actual capabilities used | `extend` |
| `NEX-04` | Represent uncertain external effects explicitly | `extend` |
| `NEX-05` | Route all governed attempts through the same dispatch-policy boundary | `adapt` or `restrict`, conditional |
| `NEX-06` | Keep runtime checkpoints while preventing them from setting universal work completion | `retain`, `delegate` |
| `NEX-07` | Reconcile repository and external state before retry or recovery | `extend` |
| `NEX-08` | Remove duplicate completion decisions only after all callers have migrated | `deprecate`, then possibly `retire` |

#### Acceptance requirements

- No alternate execution path bypasses dispatch policy.
- A runtime success result cannot directly produce governed work completion.
- A retry receives a new attempt identity.
- A timed-out external effect remains uncertain until reconciled.
- Existing developer changes survive execution and recovery fixtures.
- An execution fallback cannot gain broader permissions.

### 8.3 `agentic-mods`

#### Proposed target responsibility

Retain Agentic Mods as a host-integration and interaction layer:

- Host hooks and controls.
- Request submission and continuation.
- Progress and outcome presentation.
- Clarification and correction interactions.
- Exact approval presentation.
- Host capability adaptation where needed.

It should not maintain a competing universal work lifecycle.

#### Audit requirements

Determine whether workflow- or TDD-related modules:

- Only present Kit state.
- Maintain local UI state.
- Persist authoritative task transitions.
- Independently decide when phases are complete.
- Invoke execution directly.
- Own gates or evidence.
- Have consumers depending on their APIs.

#### Provisional migration actions

| ID | Proposed action | Disposition |
|---|---|---|
| `MOD-01` | Introduce host-adapter mappings for work requests, progress, decisions, and outcomes | `extend` |
| `MOD-02` | Separate UI interaction state from authoritative work state | `adapt` |
| `MOD-03` | Delegate lifecycle and governed completion decisions to the Kit | `delegate` |
| `MOD-04` | Preserve useful TDD or workflow guidance as recipe or presentation content where appropriate | `retain` or `extract`, conditional |
| `MOD-05` | Deprecate duplicate authoritative transitions only after consumers and stored sessions are migrated | `deprecate` |
| `MOD-06` | Prevent host callbacks from directly invoking consequential providers outside governance | `adapt` or `restrict`, conditional |

#### Acceptance requirements

- Host disconnect does not imply approval, cancellation, or completion.
- Reconnection reads current Kit-owned state.
- Materially changed actions are presented for reapproval.
- Existing host controls retain behavior or have explicit migrations.
- No independent host-side completion state remains in the supported path.

### 8.4 `agent-memory-kit`

#### Proposed target responsibility

Retain ownership of:

- Durable observations.
- Reviewed decisions and lessons.
- Retrieval and relevance filtering.
- Provenance, review state, applicability, and freshness.
- Learning proposals and corrections.

#### Audit requirements

- Inspect actual MEM-018/MEM-019 relationships if present.
- Inspect durable-review-decision implementation and PR status.
- Identify current schemas, persistence, retention, and access controls.
- Determine whether memory can influence policy or completion.
- Establish deletion, correction, and conflict behavior.

#### Provisional migration actions

| ID | Proposed action | Disposition |
|---|---|---|
| `MEM-01` | Add a bounded memory-provider adapter for task-relevant retrieval | `wrap` or `extend` |
| `MEM-02` | Return provenance, review state, applicability, and freshness with retrieved records | `extend` |
| `MEM-03` | Add work-linked learning proposals without automatic policy modification | `extend` |
| `MEM-04` | Preserve existing memory records through versioned migration | `adapt` |
| `MEM-05` | Prevent recalled memory from being accepted as current test, repository, approval, or production evidence | `restrict` if necessary |
| `MEM-06` | Defer broader memory features not required by the initial slices | `defer` |

#### Acceptance requirements

- Memory unavailability does not unnecessarily block safe local work.
- Recalled facts are visibly distinguishable from current observations.
- Conflicting memory and source evidence preserve the discrepancy.
- Learning capture requires appropriate review before becoming authoritative guidance.
- Existing records remain readable or have explicit migration behavior.

### 8.5 `ci-agent`

#### Proposed target responsibility

Provide:

- Pull-request context and findings.
- CI-failure diagnosis.
- Revision-bound CI observations.
- Draft remediation proposals.
- Optional bounded maintenance or review capabilities.

#### Provisional migration actions

| ID | Proposed action | Disposition |
|---|---|---|
| `CI-01` | Adapt task routing into capability candidacy rather than universal work routing | `wrap` or `adapt` |
| `CI-02` | Bind review and CI findings to repository, base, head, and run identities | `extend` |
| `CI-03` | Return findings and observations through evidence contracts | `adapt` |
| `CI-04` | Separate proposed remediation from authorized application | `adapt` |
| `CI-05` | Prevent review completion from implying external comment, approval, or merge | `retain` or `restrict`, conditional |
| `CI-06` | Integrate one PR-review scenario before expanding autonomous remediation | `extend` |

#### Acceptance requirements

- Stale CI results are not accepted as current revision evidence.
- Review-only requests do not modify source or external PR state.
- Remediation receives a new bounded execution and verification path.
- CI-provider outage produces unavailable evidence, not success.

### 8.6 Domain skill packs

Applies to:

- `agentic-rails-pack`
- `node-agent-skills`
- `react-agent-skills`

#### Proposed target responsibility

Provide granular, versioned domain knowledge and capability metadata.

#### Audit requirements

For each pack:

- Inventory skills and their actual content.
- Identify routing and pack-loading mechanisms.
- Measure typical context loaded per task.
- Identify executable tools or hooks hidden in skill activation.
- Inspect cross-pack routing behavior.
- Identify consumers and version compatibility.
- Determine trust and provenance metadata.

#### Provisional migration actions

| ID | Proposed action | Disposition |
|---|---|---|
| `SKILL-01` | Add granular descriptors for intents, stacks, inputs, outputs, and applicability | `extend` |
| `SKILL-02` | Support progressive summary-then-detail content loading | `adapt` |
| `SKILL-03` | Wrap existing routers as candidate recommenders during migration | `wrap` |
| `SKILL-04` | Compare existing and shared routing in shadow mode | `extend` |
| `SKILL-05` | Prevent skill content from granting permissions or changing work state | `restrict` if necessary |
| `SKILL-06` | Consolidate duplicate cross-pack resolution only after routing parity and improvement tests | `merge` or `deprecate`, conditional |
| `SKILL-07` | Retain pack-specific engineering guidance where it remains more accurate than generic guidance | `retain` |

#### Acceptance requirements

- Selecting one skill does not load the entire pack by default.
- Incompatible stacks and versions are filtered deterministically.
- Model-assisted ranking cannot override trust or compatibility rejection.
- Skill instructions cannot elevate autonomy.
- Routing comparisons use the same labeled fixtures across packs.

### 8.7 `rails-flow-explorer`

#### Proposed target responsibility

Provide Rails-specific source and execution-flow intelligence with explicit coverage and limitations.

#### Provisional migration actions

| ID | Proposed action | Disposition |
|---|---|---|
| `RFE-01` | Wrap the existing operational interface in a code-intelligence adapter | `wrap` |
| `RFE-02` | Publish typed inputs and outputs with repository-revision binding | `extend` |
| `RFE-03` | Include source locations and analysis limitations in outputs | `adapt` |
| `RFE-04` | Declare runtime health and compatibility separately from static installation | `extend` |
| `RFE-05` | Integrate only into scenarios where it adds measurable evidence over generic inspection | `defer` until justified |

#### Acceptance requirements

- Findings bind to an identified source revision or working-tree state.
- Dynamic and unsupported analysis remains disclosed.
- Provider unavailability permits disclosed generic fallback where safe.
- The provider does not claim architecture completeness beyond its coverage.

### 8.8 `engineering-workflows`

#### Proposed target responsibility

Provide deterministic reusable CI, verification, security, and repository-audit capabilities.

#### Provisional migration actions

- Inventory workflow inputs, outputs, permissions, and external effects.
- Publish descriptors for workflows actually needed by initial verification scenarios.
- Wrap invocation through controlled verification providers.
- Preserve provider-native CI status.
- Return revision- and environment-bound results.
- Defer discoverability for unrelated workflows until consumers exist.

#### Acceptance requirements

- Workflow selection does not execute the workflow by itself.
- Unavailable workflows produce unexecuted verification claims.
- Security workflows cannot be bypassed through generic execution.
- External comments, deployments, or releases require separate action authorization.

### 8.9 `npm-release-kit`

#### Proposed target responsibility

Remain the designated npm release authority within its supported scope.

#### Provisional migration actions

| ID | Proposed action | Disposition |
|---|---|---|
| `REL-01` | Separate release-preparation and publication interfaces where not already separate | `adapt` |
| `REL-02` | Bind preparation evidence to source revision and artifact digest | `extend` |
| `REL-03` | Bind publication to exact package, version, artifact, registry, policy, and approval | `extend` |
| `REL-04` | Add publication timeout and registry-state reconciliation | `extend` |
| `REL-05` | Prevent equivalent generic-shell publication using release credentials | `restrict` if necessary |
| `REL-06` | Defer live-publication tests until a safe controlled registry fixture exists | `defer` |

#### Acceptance requirements

- Release preparation does not publish.
- Publication cannot use a different artifact or registry under the same approval.
- A timed-out publication is not blindly retried.
- Provenance links source, build, artifact, and publication observations.

### 8.10 Model and persona components

Applies to:

- `ollama-sdk`
- `ollama-client`
- `operator-persona-skills`

#### Provisional migration direction

- Audit whether `ollama-client` and `ollama-sdk` have distinct roles or overlapping transport behavior.
- Reuse model connectivity rather than introducing provider-specific orchestration.
- Keep model outputs advisory unless validated through deterministic contracts and governance.
- Load persona content as bounded guidance with no additional authority.
- Avoid sending sensitive repository or work context to model providers without authorization.
- Defer model-provider expansion until required by a measured routing or execution need.

#### Acceptance requirements

- Provider errors and timeouts are explicit.
- Model transport cannot grant permissions.
- Structured output is schema-validated.
- Persona guidance cannot suppress verification or approval.
- Sensitive-context handling satisfies provider and project policy.

### 8.11 Undetermined runtime, configuration, and workbench components

Applies to:

- `agentic-runtime`
- `claude-config`
- `local-workbench`

No responsibility should be assigned from naming alone.

#### Audit questions

- Does `agentic-runtime` overlap Nexum execution or Kit orchestration?
- Does it own agent sessions, tools, checkpoints, policy, or completion?
- Does `claude-config` contain host configuration, duplicated lifecycle instructions, or operational controls?
- Does `local-workbench` provide reproducible development fixtures, a user interface, or another runtime?
- Are these components active consumers, experiments, or supporting infrastructure?
- Which should remain outside the first vertical slices?

#### Provisional disposition

`undetermined` or `defer` until audit.

No extraction, merger, or deprecation should be proposed without source and consumer evidence.

## 9. Existing-router consolidation strategy

Routing may exist in several components. Consolidation should distinguish different functions rather than deleting every router.

| Function | Target location |
|---|---|
| Pack-local skill recommendation | May remain a provider-specific candidate recommender |
| Cross-pack deterministic compatibility filtering | Shared capability resolver |
| Trust, revocation, and permission filtering | Shared registry and governance policy |
| Runtime-health interpretation | Shared resolver using provider observations |
| Semantic relevance ranking | Replaceable ranking provider or shared resolver |
| Minimum sufficient set selection | Shared capability resolver |
| Work-intent acceptance | Kit orchestration |
| Action authorization | Governance and policy authority |
| Execution-provider selection | Shared resolution plus Kit dispatch |
| Work completion | Kit outcome evaluator |

### 9.1 Router-migration procedure

For each existing router:

1. Record its current inputs, outputs, rules, and side effects.
2. Identify whether it returns recommendations or performs execution.
3. Wrap it as a candidate source where useful.
4. Reproduce representative routing fixtures.
5. Run old and new routing in shadow mode.
6. Compare selection quality, context size, latency, and prohibited selections.
7. Migrate consumers to resolution records.
8. Remove execution or policy side effects from candidate recommenders.
9. Deprecate duplicate routing only after parity and safety requirements pass.
10. Retain provider-specific routing when it supplies specialized value not appropriate for the shared resolver.

### 9.2 Router parity requirements

Parity does not require identical selections if the new router intentionally improves:

- Minimum sufficient selection.
- Context efficiency.
- Compatibility filtering.
- Trust enforcement.
- Runtime-health awareness.
- Fallback safety.

Differences must be explained and evaluated, not hidden by an aggregate score.

## 10. Existing-workflow compatibility and migration

### 10.1 Conceptual mode mapping

Subject to source audit:

| Existing mode | Possible universal mapping | Required caution |
|---|---|---|
| `app` | Composite greenfield objective | Do not collapse into one intent without discovering requested scope |
| `feature` | New feature or existing-feature expansion | Existing implementation and contracts must determine which applies |
| `fix` | Defect investigation and repair | Reproduction and regression evidence remain task-specific |
| `refactor` | Behavior-preserving improvement | Do not impose artificial new-feature TDD |
| `review` | Code, PR, design, or architecture review | Do not automatically repair or merge |

Explicit legacy requests retain their behavior subject to current policy. Automatic intent routing is additive for users who do not select a mode.

### 10.2 Adapter responsibilities

A legacy adapter must:

- Assign or resolve universal work identity.
- Map legacy run identity.
- Capture current repository state.
- Preserve original arguments and constraints.
- Translate the selected mode into an explicit request constraint where appropriate.
- Invoke the existing engine through one bounded path.
- Convert artifacts into references without losing provenance.
- Convert results into execution observations.
- Supply available evidence to claim assessment.
- Avoid turning legacy completion directly into universal completion.
- Ensure only one component writes the work projection.

### 10.3 Legacy-state mapping

A mapping table should be produced from actual states during audit. Conceptually:

| Legacy observation | Universal treatment |
|---|---|
| Legacy run started | Execution or task observation; not automatically work `Active` without orchestration acceptance |
| Legacy phase completed | Task or artifact observation with applicable evidence |
| Legacy run succeeded | Execution result `succeeded`; claims still require evaluation |
| Legacy run failed | Execution failure with artifacts and limitations preserved |
| Legacy approval granted | Migrate only if exact action, approver, scope, and validity can be established |
| Legacy tests passed | Historical test evidence if revision and method are known; otherwise limited observation |
| Legacy release complete | Production or release evidence only if authoritative external records corroborate it |

### 10.4 Dual-run prohibition

Do not execute both the legacy and new implementation against the same mutable repository state for comparison.

Comparison should use:

- Shadow planning without execution.
- Isolated fixtures.
- Read-only analysis.
- Replayed historical inputs.
- Separate disposable worktrees with no shared external effects.

## 11. Stored-state and artifact migration

### 11.1 Migration inventory

Identify existing storage for:

- Workflow runs.
- Specifications and plans.
- Tasks and completion states.
- Agent sessions and checkpoints.
- Approval records.
- Test and verification output.
- Memory observations and review decisions.
- Skill and capability registrations.
- Repository registry records.
- CI and review findings.
- Release and deployment evidence.

### 11.2 Migration rules

For every store:

1. Record schema and ownership.
2. Preserve original records and identifiers.
3. Introduce versioned mappings.
4. Use additive schema changes where practical.
5. Backfill only fields supported by evidence.
6. Leave unknown values unknown.
7. Record migration provenance.
8. Validate record counts, references, and representative samples.
9. Test continuation of historical work.
10. Define rollback and backup behavior.

### 11.3 Prohibited backfills

Do not infer:

- Passed tests from a completed workflow.
- Human approval from an unlocked phase.
- Production maturity from a merged branch.
- Clean worktree state from the absence of recorded changes.
- Current consumer relationships from old memory.
- Current capability health from installation metadata.
- Exact approval scope from a generic approval timestamp.

### 11.4 Artifact migration

Artifacts should retain:

- Original content or a verifiable reference.
- Digest where available.
- Producer and creation time.
- Repository revision where known.
- Original work or run identity.
- Sensitivity and retention classification.
- Migration limitations.

Large artifacts should not be duplicated merely to create universal evidence records.

### 11.5 Historical work continuation

Historical work may be continued when:

- Current repository state is reconciled.
- Original objective and constraints can be established sufficiently.
- Existing changes are preserved.
- Old evidence is reassessed for freshness.
- Old approvals are validated or replaced.
- A new plan and execution attempt are created.

If these conditions cannot be met, return a bounded assessment and request focused clarification.

## 12. Public-interface compatibility

### 12.1 Compatibility inventory

For each component, identify:

- Semver commitments.
- CLI command and output stability.
- Configuration formats.
- Programmatic APIs.
- Hook interfaces.
- MCP tools and resources.
- Event names and payloads.
- Database or file formats.
- Package exports.
- Consumers outside the immediate ecosystem.

### 12.2 Preferred compatibility techniques

- Add new commands rather than changing existing semantics.
- Add optional fields under documented forward-compatibility rules.
- Use adapter commands for machine-readable integration.
- Version schemas independently.
- Maintain legacy read support during migration.
- Provide deprecation warnings with replacement guidance.
- Generate migration fixtures from real historical records.
- Test unknown-version and unknown-field behavior.

### 12.3 Breaking changes

A breaking change requires:

- Explicit rationale.
- Affected-consumer analysis.
- Migration tooling or instructions.
- Continuation behavior for stored work.
- Security and governance review where relevant.
- Acceptance tests.
- Release and rollback planning.
- Appropriate version changes.

No package version or release change is authorized by this document.

## 13. Dependency-ordered migration stages

Priorities below are provisional until the audit confirms actual risk and dependencies.

### Stage M0 — Inventory, audit, and containment

**Objective:** Establish current behavior and prevent unsupported migration assumptions.

**Work items**

- Audit all seed repositories at recorded revisions.
- Discover additional providers and consumers.
- Inspect relevant active PRs separately.
- Map all lifecycle writers and completion paths.
- Map all execution, retry, recovery, and fallback paths.
- Identify unsafe paths requiring immediate containment.
- Establish compatibility and stored-state inventories.
- Select vertical-slice fixtures.

**Exit gate**

- Every in-scope component has an audit record and disposition.
- Candidate concerns are confirmed, rejected, or left explicitly unknown.
- No unsupported current-state claims remain in migration artifacts.
- Critical containment items, if any, have named owners and acceptance tests.

### Stage M1 — Authority and contract foundation

**Objective:** Establish shared boundaries without replacing existing workflows.

**Work items**

- Implement minimal core schemas.
- Establish work identity and projection revisions.
- Define execution and evidence adapters.
- Establish policy and approval references.
- Confirm one-writer behavior.
- Define legacy identity mapping.
- Implement basic audit journaling.

**Exit gate**

- Contract and invariant fixtures pass.
- Execution success cannot directly set work completion.
- Unknown values fail safely.
- Existing workflow compatibility remains intact.

### Stage M2 — Read-only vertical slice

**Objective:** Prove intent-driven explanation without feature ceremony.

**Work items**

- Add request intake and repository snapshots.
- Add minimal local capability discovery.
- Add one exploration or explanation recipe.
- Wrap one source-inspection provider.
- Add progressive skill loading where needed.
- Produce evidence-backed outcomes.

**Exit gate**

- No source modification occurs.
- No workflow mode or internal capability must be named.
- No unnecessary specification or TDD phase appears.
- Optional-provider failure degrades gracefully.

### Stage M3 — Governed write and recovery slice

**Objective:** Prove safe adoption, execution, verification, and partial outcomes.

**Work items**

- Adapt one execution provider.
- Enforce dispatch policy and repository preconditions.
- Preserve dirty worktrees.
- Add defect investigation and repair composition.
- Add claim-based completion.
- Add retry, cancellation, and recovery reconciliation.

**Exit gate**

- All tested execution paths cross governance.
- Existing developer work is preserved.
- Missing tests remain unverified.
- Recovery does not repeat uncertain effects.
- Execution success alone cannot complete work.

### Stage M4 — Host, memory, legacy, and review integration

**Objective:** Connect the minimum supporting ecosystem components.

**Work items**

- Adapt one host interface.
- Add bounded memory retrieval and learning proposals.
- Wrap one existing feature workflow.
- Add revision-bound PR and CI findings.
- Run shadow intent and capability routing.

**Exit gate**

- Host state does not become lifecycle authority.
- Memory does not become current verification.
- Legacy adapters have one writer and safe rollback.
- Stale CI evidence is rejected.
- Review does not imply repair or merge.

### Stage M5 — Cross-repository and remaining initial scenarios

**Objective:** Prove coordinated work and complete the initial six-scenario slice.

**Work items**

- Add monorepo or component-boundary support as required by fixtures.
- Add one contract-based cross-repository relationship.
- Establish component workstreams.
- Add POC and bounded-improvement recipes.
- Verify component and aggregate outcomes.
- Exercise at least two domain skill packs where justified.

**Exit gate**

- All six initial scenarios pass in declared scope.
- At least one scenario crosses repositories and skill packs.
- Failed or unverified required components produce aggregate partial completion.
- POC results do not imply production readiness.

### Stage M6 — Consolidation and selective deprecation

**Objective:** Remove duplicate authority only after replacements are proven.

**Work items**

- Migrate remaining consumers.
- Consolidate duplicate lifecycle and routing decisions.
- Deprecate obsolete authoritative host transitions where confirmed.
- Remove superseded adapters only when stored-work continuation no longer requires them.
- Update support and compatibility declarations.

**Exit gate**

- No consumer requires the retired authority.
- Historical work remains readable and continuable as declared.
- Rollback does not restore an unsafe competing writer.
- Duplicate implementations have explicit retain, merge, delegate, deprecate, or retire decisions.

### Stage M7 — Broader lifecycle, release, and operational integrations

**Objective:** Expand only after core orchestration is trustworthy.

**Work items**

- Add further recipes according to measured demand.
- Expand repository and host support.
- Integrate release preparation and controlled publication.
- Add operational observation and separately governed actions.
- Add learning and evaluation loops.

**Exit gate**

- Each activity has its own support scope and acceptance evidence.
- Release and operational actions have exact-target controls.
- No broader lifecycle claim relies solely on taxonomy or recipe presence.

## 14. Migration dependency register

The implementation roadmap should instantiate dependencies using actual audited components.

| Dependency | Must precede | Reason |
|---|---|---|
| Current-state audit | Repository-specific extraction or deprecation | Prevents disposition based on assumptions |
| Work identity and single-writer rules | Legacy workflow adaptation | Prevents competing lifecycle state |
| Core evidence and claim semantics | Governed write automation | Prevents execution success from becoming completion |
| Repository snapshots and preservation | Existing-work continuation | Protects developer changes |
| Dispatch policy enforcement | Nexum or other executor expansion | Prevents alternate-path bypass |
| Exact approval binding | Shared or consequential external actions | Prevents approval reuse for changed actions |
| Minimal capability registry | Automatic skill and provider routing | Supplies compatibility and provenance |
| Runtime health observation | Provider fallback and recovery | Prevents installed being treated as operational |
| Read-only vertical slice | Broad recipe implementation | Proves the architecture with low risk |
| Governed write slice | Broader autonomous implementation | Proves safety and evidence before scale |
| Revision-bound CI observations | PR-review evidence integration | Prevents stale evidence acceptance |
| Component identity and relationships | Cross-repository workstreams | Prevents unsupported scope assumptions |
| Component outcomes | Aggregate cross-repository completion | Prevents concealed partial failure |
| Release artifact identity | Publication integration | Binds exact artifact and provenance |
| External-state reconciliation | Release or operational retry | Prevents duplicate uncertain effects |
| Shadow routing evaluation | Removal of existing routers | Demonstrates quality and compatibility |
| Consumer and stored-state migration | Retirement of legacy interfaces | Prevents breaking existing work |

## 15. Repository migration matrix template

After audit, replace provisional content with a matrix containing one row per material capability, not merely one row per repository.

| Field | Required content |
|---|---|
| Migration ID | Stable work identifier |
| Repository and commit | Exact audited source |
| Capability or module | Specific behavior being migrated |
| Current responsibility | Source-derived behavior |
| Target responsibility | Target owner and boundary |
| Current state writes | Lifecycle, execution, memory, UI, provider, or other |
| Target state writer | Single authoritative owner |
| Public consumers | APIs, CLI, hosts, packages, stored records |
| Disposition | Retain, extend, wrap, adapt, extract, merge, delegate, restrict, deprecate, retire, defer, or exclude |
| Contract changes | Exact schema and version changes |
| Runtime changes | Dispatch, health, sandbox, events, or recovery |
| Data migration | Stored records and artifact handling |
| Dependencies | Blocking migrations and active PRs |
| Verification | Commands, fixtures, and acceptance scenarios |
| Negative tests | Denial, timeout, stale state, and unsupported paths |
| Rollback | Safe disablement and state compatibility |
| Owner | Canonical implementation owner |
| Support effect | Preview, supported, degraded, deprecated, or unchanged |
| Status | Proposed, approved, active, blocked, verified, or abandoned |

## 16. Rollback and coexistence

### 16.1 Rollback unit

Rollback should target the smallest practical unit:

- One host adapter.
- One inferred-intent route.
- One capability provider.
- One recipe.
- One execution adapter.
- One legacy compatibility route.
- One cross-repository integration.

Avoid a single ecosystem-wide switch that hides the source of failure.

### 16.2 Safe rollback behavior

Rollback may:

- Disable automatic write routing while retaining read-only orchestration.
- Return to explicit legacy workflow selection.
- Disable a new provider while retaining a governed alternative.
- Pause an integration and produce an explicit unsupported outcome.
- Stop new work while allowing inspection and recovery of existing work.

Rollback must not:

- Delete new work records.
- Restore a second lifecycle writer.
- Reopen an unsafe execution path.
- Ignore a denial or expired approval.
- Reclassify missing evidence as passing.
- Repeat external actions automatically.
- Discard or reset repository changes.

### 16.3 Coexistence duration

Coexistence should end based on evidence, not a fixed document timeline.

Criteria include:

- Consumer migration complete.
- Routing and workflow comparisons acceptable.
- Recovery and continuation verified.
- Stored-state compatibility proven.
- Support documentation updated.
- No unresolved critical governance differences.
- Rollback tested.

### 16.4 Rollback verification

Each migration must test:

- Enabling the new path.
- Disabling the new path.
- Continuing work created before disablement.
- Recovering in-flight work where supported.
- Reading historical artifacts and evidence.
- Preventing duplicate external effects.
- Maintaining policy and claim evaluation.

## 17. Migration verification matrix

Every migration should select relevant tests rather than claiming all tests for every component.

| Verification area | Representative test |
|---|---|
| API compatibility | Existing consumers execute unchanged or through documented migration |
| Schema compatibility | Previous and current contract fixtures validate as declared |
| Identity | Legacy and universal work/run IDs remain correlated |
| Single writer | Concurrent legacy and new updates cannot both mutate the projection |
| Read-only behavior | Explanation and review routes perform no unauthorized writes |
| Existing-work preservation | Dirty-worktree fixtures survive planning, execution, and recovery |
| Governance coverage | Single-agent, delegation, retry, fallback, and recovery paths enforce policy |
| Execution correlation | Results match request digest, task, plan, attempt, and repository state |
| Evidence integrity | Stale, wrong-producer, or wrong-revision evidence is rejected |
| Completion integrity | Successful execution with missing required claims does not complete unsupported work |
| Legacy evidence | Historical success flags remain observations rather than automatic passes |
| Routing quality | Existing and shared routers are compared on labeled fixtures |
| Context efficiency | Pack-level loading is replaced by granular loading where selected |
| Health and fallback | Installed but unavailable providers are not dispatched as healthy |
| Host behavior | Disconnect and reconnect preserve authoritative state and approval semantics |
| Memory behavior | Recalled memory cannot authorize actions or establish current verification |
| CI behavior | Findings and checks bind to the correct PR revision |
| Cross-repository behavior | Component failures produce aggregate partial outcomes |
| Release behavior | Preparation does not publish; changed artifacts invalidate approval |
| Recovery | Actual source and external state are reconciled before continuation |
| Rollback | Disabling the migration does not expose ungoverned behavior |

## 18. Acceptance criteria for the migration map

The migration map is ready to guide implementation only when:

1. Every in-scope repository has an audited source revision.
2. Active PRs are distinguished from default-branch behavior.
3. Additional discovered repositories enter the same inventory process.
4. Current-state statements cite source or reproducible runtime evidence.
5. Candidate audit leads are confirmed, corrected, rejected, or marked unknown.
6. Every material capability has a proposed target owner.
7. Every category of authoritative state has one owner.
8. Every work item has one active lifecycle writer during migration.
9. Existing public interfaces and consumers are inventoried.
10. Repository-level dispositions do not conceal conflicting internal-capability dispositions.
11. Existing routers are wrapped and compared before duplicate routing is removed.
12. Existing workflows remain available or have explicit approved migrations.
13. Legacy run success is not automatically converted into verified completion.
14. Stored-state migration preserves original records and unknown values.
15. Historical approvals and evidence migrate only with supportable scope and provenance.
16. No migration depends on resetting or cleaning developer worktrees.
17. New execution paths cover retry, recovery, fallback, and direct-tool alternatives.
18. Read-only orchestration precedes broad write automation.
19. Claim-based outcome evaluation precedes broader lifecycle expansion.
20. Cross-repository migration preserves component-specific evidence and outcomes.
21. Release preparation and publication remain separately governed.
22. Shadow comparison does not execute duplicate writes or external effects.
23. Every migration has negative tests and a rollback procedure.
24. Rollback cannot restore an ungoverned path or competing lifecycle writer.
25. Deprecation occurs only after consumer, stored-state, and continuation requirements are resolved.
26. Support claims identify exact activities, hosts, repository shapes, and evidence.
27. No package publication, merge, tag change, or destructive operation is implied by design approval.
28. The implementation roadmap reflects confirmed dependencies rather than aspirational repository ordering.

## 19. Migration risks and controls

| Risk | Control |
|---|---|
| Audit becomes an unbounded prerequisite | Audit deeply only components required by the current slice; keep others explicitly undetermined |
| Large contract programme delays working software | Implement the minimal initial profile and expand through vertical slices |
| New orchestration duplicates the existing engine | Wrap existing workflows and assign one projection writer |
| Host workflow state remains authoritative | Separate UI state and delegate lifecycle decisions through tested adapters |
| Runtime recovery bypasses governance | Enumerate and test every execution and recovery entry point |
| Legacy evidence creates false confidence | Migrate it as historical observations and reassess applicability |
| Routing consolidation reduces domain quality | Shadow-compare provider-specific and shared routing before consolidation |
| Compatibility adapters become permanent duplication | Assign ownership, consumers, exit criteria, and deprecation review |
| Shared registry is mistaken for complete inventory | Record coverage, provenance, freshness, and undiscovered scope |
| Cross-repository migration implies atomic delivery | Preserve component outcomes and separate external actions |
| Rollback restores unsafe behavior | Test rollback against the same policy and completion invariants |
| Design documents claim unsupported host or lifecycle coverage | Require executable evidence before changing support declarations |
| Active PRs conflict with migration | Record dependencies and decide whether to adapt, wait, or proceed independently |
| Migration scope expands into ecosystem rewrite | Restrict each stage to its exit gate and representative scenarios |
| New platform work ignores developer experience | Measure time to useful result, unnecessary blocking, context efficiency, and result acceptance |

## 20. Dependencies on other documents

| Document | Migration use |
|---|---|
| `ECOSYSTEM_PRODUCT_VISION.md` | Defines the target developer experience and non-goals |
| `UNIVERSAL_WORK_ORCHESTRATION.md` | Defines target control flow, projection, execution, recovery, and outcomes |
| `WORK_INTENT_TAXONOMY.md` | Defines versioned intent mappings and legacy-mode interpretation |
| `CAPABILITY_DISCOVERY_AND_ROUTING.md` | Defines target registry, provider adapters, and router-consolidation behavior |
| `UNIVERSAL_WORK_CONTRACTS.md` | Defines schemas, compatibility, persistence, and migration invariants |
| `ADAPTIVE_WORKFLOW_RECIPES.md` | Defines recipe adaptations and workflow coexistence |
| `DEVELOPER_CONTEXT_AND_REPOSITORY_CATALOG.md` | Defines repository identity, component discovery, and inventory coverage |
| `CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md` | Defines target component boundaries and communication |
| `GOVERNANCE_AND_AUTONOMY_MODEL.md` | Defines non-negotiable policy, approval, and evidence controls |
| `COMPLETE_DEVELOPER_LIFECYCLE_COVERAGE.md` | Defines support declarations and activity-specific acceptance coverage |
| `IMPLEMENTATION_ROADMAP.md` | Converts audited migrations into sequenced deliverables and milestones |
| `ACCEPTANCE_AND_EVALUATION_PLAN.md` | Defines fixtures, evidence requirements, regression gates, and rollout evaluation |

## 21. Open decisions

The following cannot be finalized without repository inspection:

- Which existing Kit persistence and journal mechanisms should be retained.
- Which workflow is safest for the first compatibility adapter.
- Whether universal orchestration initially wraps or calls existing workflow internals.
- Which Nexum execution path forms the first adapter and which alternate paths require containment.
- Whether Agentic Mods workflow/TDD behavior is authoritative, presentational, or a mixture.
- Which memory contract work is complete, active, or still missing.
- Which existing routers provide the best candidate-recommendation baseline.
- Which host should be supported first.
- Which repository and package managers form the first monorepo fixture.
- Which cross-repository contract relationship forms the first coordination fixture.
- Which existing registry records can be reused as reviewed identity mappings.
- Whether `agentic-runtime` overlaps another runtime or has a distinct provider role.
- Whether `ollama-client` and `ollama-sdk` require separate adapters.
- Whether `claude-config` and `local-workbench` belong in initial integration or supporting infrastructure only.
- Which legacy interfaces require long-term continuation support.
- Which release and operational integrations should remain recommendation-only.
- Exact deprecation and retirement criteria for duplicate components.

Until resolved, these decisions must remain explicit rather than being embedded silently in code or roadmap commitments.

## 22. Summary

The migration strategy is an authority-consolidation and adapter programme, not a repository rewrite.

Its essential sequence is:

1. **Inspect actual source, state, consumers, and active PRs.**
2. **Contain confirmed unsafe paths without disrupting unrelated work.**
3. **Establish shared identity, contracts, policy, evidence, and outcome boundaries.**
4. **Prove a read-only vertical slice.**
5. **Wrap one governed execution path and preserve existing developer work.**
6. **Adapt host, memory, legacy workflow, and CI integrations incrementally.**
7. **Prove the remaining initial scenarios and one cross-repository composition.**
8. **Consolidate duplicate routing and lifecycle behavior only after comparison and consumer migration.**
9. **Expand lifecycle, release, and operational support only with executable evidence.**
10. **Retain safe rollback throughout, without restoring ungoverned behavior.**

A migration is successful not when every repository uses the newest abstraction, but when the ecosystem provides one coherent developer experience with clear ownership, preserved compatibility, safe recovery, and outcomes supported by evidence.

## Inspected baseline (2026-12-21)

Added after inspection of the default branches listed in [Code Baseline](CODE_BASELINE.md) §1. The text above this section was not re-read line by line; where it calls something unimplemented that this section shows on `main`, this section is the current record.

**On `main` today.** The per-repository migration matrix, built from inspected code, is [Code Baseline](CODE_BASELINE.md) §8. Duplicated or conflicting owners are §7 (D-01 to D-07); D-06 (workflow run state in Mods) is already resolved in code by Mods "CD-02 delete local engines", though `agentic-mods` `docs/architecture.md:72` still says otherwise.

**Ordering constraints found in code.**

1. Nexum must depend on the published contracts (D-04) before any contract change can be proven compatible for it.
2. Mods TDD phase and strictness move only after the Kit exposes them (ADR-0052 follow-up), with one release carrying both sources.
3. Memory recall joins routes only after the caller-supplied `accepted` blocker and MEM-019 close.

**Acceptance criteria.**

1. Each migration step names the old path it retires and keeps it until consumers are proven on the new one (project principle: migrate and prove compatibility before removal).
2. No step deletes a workflow or package in the design stage.
