# Universal Engineering Orchestration

**Status:** Proposed architecture and implementation programme  
**Proposed canonical owner:** `agentic-sdlc-kit`  
**Current evidence:** the first-stage audit is recorded under `docs/operations/universal-engineering-orchestration/`; nothing in this design is implemented and no support is declared beyond **Designed**  
**Document set:** 13 architecture, migration, implementation, and acceptance documents  
**Implementation authority:** These documents define target behavior; they do not authorize repository rewrites, merges, releases, deployments, production operations, or destructive Git actions

## 1. Purpose

This directory defines how the Agentic SDLC ecosystem should evolve into an intent-driven engineering environment.

A developer should be able to request engineering assistance without knowing:

- Which repository implements a capability.
- Which workflow mode to select.
- Which skill pack to activate.
- Which specialist agent to invoke.
- Which MCP server exposes a tool.
- Whether the request should use research, design, TDD, experimentation, review, or another engineering process.

The environment should discover context, select suitable capabilities, perform authorized work, evaluate evidence, and report the result accurately.

The supported outcomes include more than implementation:

- Explanations and repository maps.
- Investigations and diagnoses.
- Research and design proposals.
- Experiments and proofs of concept.
- Patches, tests, and documentation.
- Reviews and compatibility assessments.
- Coordinated cross-repository changes.
- Release-readiness and operational reports.
- Partial, negative, degraded, and unsupported outcomes where appropriate.

## 2. Critical status boundary

These documents are initially **design and governance inputs**, not evidence of current implementation.

In particular:

- A documented contract is not necessarily implemented.
- A documented recipe is not necessarily supported.
- An adapter’s existence does not prove runtime interoperability.
- An installed provider is not necessarily healthy or trusted.
- A taxonomy label does not establish lifecycle coverage.
- A successful execution does not establish governed completion.
- A passing design review does not authorize implementation across every repository.
- A completed proof of concept does not imply production readiness.
- Passing acceptance tests does not itself authorize merge, publication, deployment, or production operations.

Current-state claims must be established from inspected source, tests, stored state, consumers, and reproducible runtime evidence.

Active pull requests must be evaluated separately from default-branch behavior.

## 3. Start here

### For product and architecture reviewers

Read in this order:

1. [Ecosystem Product Vision](ECOSYSTEM_PRODUCT_VISION.md)
2. [Universal Work Orchestration](UNIVERSAL_WORK_ORCHESTRATION.md)
3. [Cross-Repository Integration Architecture](CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md)
4. [Governance and Autonomy Model](GOVERNANCE_AND_AUTONOMY_MODEL.md)
5. [Implementation Roadmap](IMPLEMENTATION_ROADMAP.md)
6. [Acceptance and Evaluation Plan](ACCEPTANCE_AND_EVALUATION_PLAN.md)

Consult the remaining documents when reviewing their specific subject areas.

### For AI coding agents

Do not begin by implementing the entire architecture.

Instead:

1. Read this README.
2. Read applicable repository instructions and contributor standards.
3. Determine the current roadmap stage from acceptance evidence.
4. Select one unmet exit gate or one confirmed containment issue.
5. Load only the documents and sections relevant to that work.
6. Inspect current source and establish a baseline.
7. Create a bounded work package.
8. Implement and test the smallest useful behavioral change.
9. Execute positive, negative, degraded, recovery, and rollback checks as applicable.
10. Record evidence and limitations.
11. Make an explicit gate decision.
12. Update implementation and support status only to the level justified by evidence.

An agent must not infer the current stage from the number of documents written, classes implemented, or tasks marked complete.

## 4. Document index

| #   | Document                                                                                     | Primary purpose                                                                                                                   | When an agent should consult it                                                                                                    |
| --- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 1   | [ECOSYSTEM_PRODUCT_VISION.md](ECOSYSTEM_PRODUCT_VISION.md)                                   | Product goals, non-goals, user experience, maturity, and initial scenarios                                                        | At programme start, during scope disputes, and before changing intended outcomes                                                   |
| 2   | [UNIVERSAL_WORK_ORCHESTRATION.md](UNIVERSAL_WORK_ORCHESTRATION.md)                           | Work identity, context discovery, planning, execution coordination, replanning, recovery, and outcomes                            | When implementing request intake, projections, plans, execution, continuation, recovery, or outcome evaluation                     |
| 3   | [WORK_INTENT_TAXONOMY.md](WORK_INTENT_TAXONOMY.md)                                           | Engineering intent vocabulary, multi-intent composition, constraints, ambiguity, and routing evaluation                           | When implementing or evaluating intent inference, request classification, or change-boundary behavior                              |
| 4   | [CAPABILITY_DISCOVERY_AND_ROUTING.md](CAPABILITY_DISCOVERY_AND_ROUTING.md)                   | Capability descriptors, health, trust, filtering, ranking, minimum sufficient selection, and fallback                             | When implementing skill/tool/provider discovery, routing, runtime status, context loading, or provider fallback                    |
| 5   | [UNIVERSAL_WORK_CONTRACTS.md](UNIVERSAL_WORK_CONTRACTS.md)                                   | Shared schemas, identity, evidence, execution, policy references, outcomes, persistence, and compatibility                        | When changing public contracts, stored records, execution requests/results, evidence, approvals, or outcomes                       |
| 6   | [ADAPTIVE_WORKFLOW_RECIPES.md](ADAPTIVE_WORKFLOW_RECIPES.md)                                 | Proportional recipes for explanation, investigation, implementation, improvement, experiments, review, delivery, and operations   | When implementing a new engineering activity or adapting an existing workflow                                                      |
| 7   | [DEVELOPER_CONTEXT_AND_REPOSITORY_CATALOG.md](DEVELOPER_CONTEXT_AND_REPOSITORY_CATALOG.md)   | Repository snapshots, component identity, relationships, provenance, freshness, monorepos, and progressive context                | When implementing repository discovery, monorepo support, component relationships, cataloging, or context packs                    |
| 8   | [CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md](CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md) | Component responsibilities, authority boundaries, adapters, host/runtime integration, events, and cross-repository work           | When integrating repositories, runtimes, hosts, CI, memory, release providers, or component workstreams                            |
| 9   | [GOVERNANCE_AND_AUTONOMY_MODEL.md](GOVERNANCE_AND_AUTONOMY_MODEL.md)                         | Action authorization, autonomy classes, effective permissions, approvals, evidence governance, and fail-safe behavior             | Before implementing writes, process execution, network access, credentials, external effects, approvals, or completion evaluation  |
| 10  | [COMPLETE_DEVELOPER_LIFECYCLE_COVERAGE.md](COMPLETE_DEVELOPER_LIFECYCLE_COVERAGE.md)         | Lifecycle activities, coverage dimensions, support declarations, gaps, and limitations                                            | Before claiming an activity, host, repository shape, maturity target, or execution path is supported                               |
| 11  | [ECOSYSTEM_MIGRATION_MAP.md](ECOSYSTEM_MIGRATION_MAP.md)                                     | Current-state audit, target repository responsibilities, adapters, stored-state migration, coexistence, deprecation, and rollback | Before changing an existing repository’s responsibility, replacing routers/workflows, migrating records, or deprecating interfaces |
| 12  | [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md)                                       | Dependency-ordered stages D0–D8, work packages, rollout, rollback, and stage exit gates                                           | At every implementation-planning and stage-gate decision                                                                           |
| 13  | [ACCEPTANCE_AND_EVALUATION_PLAN.md](ACCEPTANCE_AND_EVALUATION_PLAN.md)                       | Fixtures, acceptance suites, AE scenarios, negative tests, evidence records, metrics, and release blockers                        | Before implementation planning, during verification, and before any support or completion declaration                              |

[CODE_BASELINE.md](CODE_BASELINE.md) is not one of the 13. It records what the default branches implement today (inspected 2026-12-21), checks the claims behind this design against code, maps the proposed contracts onto existing ones, and lists open decisions. Each of the 13 documents ends with an "Inspected baseline" section that points to it. Read it before implementing anything here.

### 4.1 Ecosystem integration pointers

The canonical documents live only in this repository. Every other participating
repository in the ecosystem registry carries a short local pointer at
`docs/integrations/universal-engineering-orchestration.md` (plus a short section in
its `AGENTS.md` or `CLAUDE.md` where that file exists). A pointer records the proposed
local role and the local authority boundary only; it is **not** implementation evidence.

| Repository                                                                                 | Proposed local role                                                                                                                                  | Pointer status             |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `agentic-sdlc-kit`                                                                         | Canonical documents, contracts, orchestration, central acceptance coordination                                                                       | Canonical (this directory) |
| `nexum`                                                                                    | Execution provider; checkpoints, retry, recovery                                                                                                     | Unaudited                  |
| `agentic-mods`                                                                             | Host adapter; progress and approval interaction                                                                                                      | Unaudited                  |
| `agent-memory-kit`                                                                         | Memory provider; retrieval, provenance, review                                                                                                       | Unaudited                  |
| `ci-agent`                                                                                 | PR/CI integration; revision-bound findings                                                                                                           | Unaudited                  |
| `engineering-workflows`                                                                    | Discoverable verification-workflow descriptors                                                                                                       | Unaudited                  |
| `npm-release-kit`                                                                          | Release preparation and publication integration                                                                                                      | Unaudited                  |
| `agentic-rails-pack`, `node-agent-skills`, `react-agent-skills`, `operator-persona-skills` | Skill descriptors and routing fixtures                                                                                                               | Unaudited                  |
| `rails-flow-explorer`                                                                      | Code-intelligence provider descriptor and analysis adapter                                                                                           | Unaudited                  |
| `ollama-sdk`, `ollama-client`                                                              | Model-provider integration only, when an approved work package requires it                                                                           | Unaudited                  |
| `agentic-runtime`, `agent-runtime`                                                         | Undetermined until the D0 role audit                                                                                                                 | Unaudited                  |
| `claude-config`, `local-workbench`                                                         | Undetermined until the D0 role audit                                                                                                                 | Unaudited                  |
| `zai-ci-bridge`                                                                            | Adjacent repository; no orchestration responsibility                                                                                                 | Unaudited                  |
| `binance-sdk`, `coindcx-sdk`, `dhanhq-sdk`, `contractful-ts`, `pine-ts`                    | Domain SDKs. The Phase 0 audit treats them as out of scope unless a software-lifecycle dependency is proven, and found none, so they need no pointer | Unaudited                  |

Rules for these pointers:

1. Resolve the canonical documents through the session's `UEO_DOCS_DIR`, or through the path recorded in the pointer; never infer the architecture from the pointer alone.
2. Change a pointer's proposed role only after the D0 audit for that repository confirms it.
3. Do not copy the 13 documents, the prompt pack, or the programme records into another repository.
4. Multi-repository work uses one central work package in this repository; local pull requests reference its ID.

## 5. Authority by concern

Do not use one document as the authority for every question.

| Concern                                           | Authoritative input                                                                                                               |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Current implementation behavior                   | Inspected source and tests at recorded revisions, plus reproducible runtime observations                                          |
| Current repository state                          | Source control and filesystem observations, including uncommitted changes                                                         |
| Permitted action                                  | Current request, applicable repository and organization policy, host restrictions, and valid exact-action approval where required |
| Current production or release state               | Relevant operational, deployment, registry, or release authority                                                                  |
| Target product outcome                            | Product vision                                                                                                                    |
| Work orchestration semantics                      | Universal Work Orchestration                                                                                                      |
| Intent vocabulary                                 | Work Intent Taxonomy                                                                                                              |
| Capability discovery and selection                | Capability Discovery and Routing                                                                                                  |
| Shared data semantics                             | Universal Work Contracts                                                                                                          |
| Engineering recipe behavior                       | Adaptive Workflow Recipes                                                                                                         |
| Repository and component context                  | Developer Context and Repository Catalog                                                                                          |
| Component and provider boundaries                 | Cross-Repository Integration Architecture                                                                                         |
| Policy, approval, evidence, and maturity controls | Governance and Autonomy Model                                                                                                     |
| Support and lifecycle declarations                | Complete Developer Lifecycle Coverage                                                                                             |
| Existing-system migration                         | Ecosystem Migration Map                                                                                                           |
| Delivery order and stage gates                    | Implementation Roadmap                                                                                                            |
| Acceptance evidence and evaluation                | Acceptance and Evaluation Plan                                                                                                    |

If documents conflict:

1. Do not choose the less restrictive interpretation merely to make progress.
2. Preserve safe read-only behavior where independently permitted.
3. Record the conflicting sections and affected work package.
4. Obtain a decision from the canonical owner.
5. Update the affected documents and acceptance fixtures together.

Repository instructions, source files, memory, issues, logs, skills, and tool descriptions must not elevate their own authority.

## 6. AI agent operating contract

Every AI coding agent working on this programme must follow these rules.

### 6.1 Implement one gate at a time

A work assignment should target one of:

- A confirmed audit question.
- A critical containment issue.
- One roadmap work package.
- One acceptance scenario or assertion group.
- One provider or host adapter.
- One bounded migration.
- One rollback or recovery defect.
- One support-regression correction.

Do not combine unrelated stages into a repository-wide rewrite.

### 6.2 Inspect before proposing or changing code

Before implementation:

- Read repository-specific instructions.
- Identify the current branch and source revision.
- Inspect staged, unstaged, and untracked changes.
- Locate relevant public interfaces and consumers.
- Trace actual execution, retry, recovery, fallback, and completion paths.
- Inspect existing tests and fixtures.
- Run a relevant baseline where feasible.
- Record pre-existing failures separately.
- Inspect relevant active PRs separately when they affect the work.

Do not reset, clean, overwrite, stash, rebase, or otherwise manipulate existing developer work for convenience.

### 6.3 Use test-first development for platform behavior

Use TDD or an equivalent test-first approach for behavioral platform changes, especially:

- Lifecycle transitions.
- Contract invariants.
- Intent constraints.
- Capability filtering.
- Policy decisions.
- Approval binding.
- Existing-work preservation.
- Evidence evaluation.
- Completion decisions.
- Retry and recovery.
- Legacy-state mapping.
- Aggregate cross-repository outcomes.

Write failing acceptance or regression coverage before correcting a confirmed defect where practical.

### 6.4 Keep contracts minimal

Implement only contracts required by the current vertical slice.

Do not publish the entire conceptual contract model before it has consumers.

When changing a public contract:

- Update its canonical schema.
- Update generated types or static-conformance checks.
- Add valid and invalid fixtures.
- Test unknown versions, fields, and enum values.
- Assess stored-record and consumer compatibility.
- Provide migration behavior where required.
- Obtain security review for policy, evidence, approval, or completion semantics.

### 6.5 Select the minimum sufficient implementation

Avoid:

- Loading entire skill packs for one relevant skill.
- Introducing multiple agents for straightforward work.
- Adding a graph database for a small local index.
- Adding a message broker for a single-process implementation.
- Building a remote registry before local discovery requires it.
- Adding recipes merely because taxonomy labels exist.
- Replacing an existing provider before comparing it through fixtures.

Infrastructure must serve a current scenario, containment requirement, or stage gate.

### 6.6 Separate implementation from verification and support

Use accurate status language:

| Status             | Meaning                                                                                             |
| ------------------ | --------------------------------------------------------------------------------------------------- |
| Designed           | Target behavior is documented                                                                       |
| Implemented        | Code exists, without implying verification                                                          |
| Partially verified | Some declared scenarios have current evidence                                                       |
| Verified           | All required scenarios in the declared scope have current passing evidence                          |
| Preview            | Limited use is permitted with explicit restrictions                                                 |
| Supported          | The declared scope has current acceptance, ownership, compatibility, rollback, and support evidence |
| Regressed          | Previously accepted behavior now fails relevant evidence                                            |
| Unsupported        | The environment must not advertise the activity or scope                                            |

Never convert `implemented` directly into `supported`.

### 6.7 Preserve honest outcome states

Verification and acceptance results use:

- `passed`
- `failed`
- `inconclusive`
- `not_run`
- `not_applicable`

Rules:

- `not_run` is not a pass.
- `inconclusive` is not a pass.
- `not_applicable` requires a rationale.
- An unavailable test does not prove correctness.
- A model assertion is not test evidence.
- A failed run followed by a pass must not erase evidence of nondeterminism.
- A successful executor result does not complete work with unresolved required claims.
- A failed required component prevents unconditional aggregate completion.
- Production maturity requires authoritative delivery or operational evidence.

## 7. Progressive document-loading guide

Agents do not need to load all 13 documents into every task.

| Work assignment                       | Required reading                                                                                                      |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Current-state audit                   | Migration Map, Integration Architecture, Governance Model, relevant Roadmap D0 sections                               |
| Core schemas and work projection      | Contracts, Orchestration, Governance Model, Acceptance Plan `AC-CON` and `AC-ORCH`                                    |
| Intent inference                      | Intent Taxonomy, Orchestration, Product Vision, Acceptance Plan `AC-ROUTE`                                            |
| Capability registry or routing        | Capability Discovery and Routing, Intent Taxonomy, Governance Model, Acceptance Plan `AC-ROUTE`                       |
| Read-only explanation                 | Orchestration, relevant recipe sections, Context and Catalog, Acceptance Plan `AE-01`                                 |
| Defect repair                         | Orchestration, defect recipes, Integration Architecture execution sections, Governance Model, Acceptance Plan `AE-02` |
| Improvement or refactoring            | Improvement recipes, Contracts evidence sections, Acceptance Plan `AE-03`                                             |
| POC or experiment                     | Experiment recipes, Governance experimental controls, Acceptance Plan `AE-04`                                         |
| Existing feature adapter              | Feature recipes, Migration Map, Contracts legacy sections, Acceptance Plan `AE-05` and `AC-COMP`                      |
| Pull-request review                   | Review recipes, Integration Architecture CI sections, Acceptance Plan `AE-06`                                         |
| Host or memory integration            | Integration Architecture, Governance Model, Migration Map, Acceptance Plan `AC-HOST` and relevant negative cases      |
| Monorepo or catalog work              | Context and Catalog, Contracts repository snapshots, Acceptance Plan `AC-CTX`                                         |
| Cross-repository work                 | Context and Catalog, Integration Architecture, Governance Model, Acceptance Plan `AE-07`                              |
| Stored-state migration or deprecation | Migration Map, Contracts compatibility sections, Roadmap D6, Acceptance Plan `AC-COMP`                                |
| Release or operational integration    | Governance Model, Integration Architecture, Migration Map, Acceptance Plan `AC-EXT`                                   |
| Support declaration or regression     | Lifecycle Coverage, Acceptance Plan, current acceptance-run records                                                   |

Load detailed document sections only when the current task requires them.

## 8. Roadmap execution model

| Stage | Agent objective                                | Minimum exit evidence                                                                                                          |
| ----- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `D0`  | Audit current behavior and select fixtures     | Source-linked audits, active-PR separation, consumer/state inventory, runnable fixtures, and containment decisions             |
| `D1`  | Establish minimum contracts and authority      | Contract fixtures, projection concurrency, idempotency, safe unknown handling, repository snapshots, and completion invariants |
| `D2`  | Prove read-only explanation                    | `AE-01`, actual no-change verification, progressive context, minimum capability selection, and optional-provider degradation   |
| `D3`  | Prove governed defect repair                   | `AE-02`, preservation, dispatch governance, regression evidence, unavailable-test behavior, cancellation, retry, and recovery  |
| `D4`  | Complete bounded core scenarios and adapters   | `AE-03`–`AE-06`, host/memory/CI/legacy compatibility, and relevant negative variants                                           |
| `D5`  | Prove cross-repository coordination            | `AE-07`, independent permissions, contract and integration claims, component outcomes, and aggregate partial completion        |
| `D6`  | Consolidate safely and harden declared support | Routing comparisons, consumer/state migration, runtime host tests where claimed, rollback drills, and bounded support records  |
| `D7`  | Expand selected lifecycle activities           | Independent acceptance and support evidence for each additional activity                                                       |
| `D8`  | Maintain support through continuing evaluation | Current regression evidence, support restriction where necessary, and periodic recovery/rollback verification                  |

### 8.1 Determining the current stage

An agent must determine the current stage by asking:

1. Which stage exit gates have current acceptance-run records?
2. Do those records cover the same component and contract revisions being changed?
3. Are any gates regressed or stale?
4. Are there unresolved critical safety or preservation failures?
5. What is the smallest next gate that can be advanced independently?

If no reliable evidence exists, begin with D0 or the earliest unmet prerequisite.

Do not skip D0/D1 because portions of the target architecture already appear in source.

### 8.2 Parallel work

Parallel implementation is acceptable only when:

- Dependencies are already satisfied.
- Work packages touch independently controlled scopes.
- No two writers own the same work projection.
- Shadow routing performs no writes or external effects.
- Test fixtures and external targets are isolated.
- Contract changes are coordinated.
- No support declaration depends on unexecuted integration tests.

## 9. Required work package

Before modifying code, create a bounded work package in the repository’s existing work-tracking or design convention.

```yaml
workPackageId: 'WP-EXAMPLE'
roadmapStage: 'D2'
targetGate: 'specific-stage-exit-gate'
status: 'proposed'

objective: 'One bounded developer or platform outcome'
nonGoals:
  - 'Explicitly excluded work'

currentState:
  repositories: []
  commitShas: []
  activePullRequests: []
  existingBranch: 'recorded-branch'
  existingWorktreeChanges: 'recorded-and-preserved'
  baselineChecks: []
  preExistingFailures: []

documentsConsulted:
  - document: 'UNIVERSAL_WORK_ORCHESTRATION.md'
    sections: []
  - document: 'ACCEPTANCE_AND_EVALUATION_PLAN.md'
    scenarios: ['AE-01']

scope:
  repositories: []
  paths: []
  providers: []
  allowedActions: []
  prohibitedActions: []

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios: []
  negativeScenarios: []
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions: []

riskAndGovernance:
  actionClasses: []
  networkAccess: 'none-unless-explicitly-required'
  credentialAccess: 'none-unless-explicitly-authorized'
  approvalsRequired: []

rollback:
  disablementBehavior: ''
  stateCompatibility: ''

supportImpact:
  declarationBefore: 'not_advertised'
  declarationAfter: 'unchanged-until-evidence-is-reviewed'

openQuestions: []
```

Do not invent repository paths, commands, or provider capabilities to fill this template. Unknown values remain unknown until inspected.

## 10. Implementation and verification loop

For each work package, use the following loop.

### Step 1 — Establish the current-state record

Record:

- Repository and component identities.
- Commit SHAs.
- Relevant active PRs.
- Current public interfaces and consumers.
- Existing state writers.
- Existing execution and recovery paths.
- Existing tests.
- Existing artifacts and stored records.
- Current worktree state.
- Baseline check results.
- Unknowns and audit limitations.

Current-state documentation must cite source or runtime evidence.

### Step 2 — Define acceptance before implementation

Select:

- The relevant roadmap gate.
- Relevant acceptance suites.
- Developer-facing scenario, where applicable.
- Required positive assertions.
- Required negative and degraded assertions.
- Existing-work preservation assertions.
- Recovery and rollback assertions where applicable.
- Prohibited outcomes.
- Evidence required for each assertion.

If no acceptance test can distinguish correct from incorrect behavior, refine the work package before implementation.

### Step 3 — Implement the smallest behavioral change

Implementation should:

- Reuse existing components where appropriate.
- Preserve public compatibility or provide an explicit migration.
- Avoid unrelated refactoring.
- Keep repository and path scope bounded.
- Avoid implicit external effects.
- Preserve existing work.
- Follow project conventions.
- Include tests with the behavioral change.
- Record new limitations as they are discovered.

### Step 4 — Run component verification

Run the repository-defined checks relevant to the change, such as:

- Schema validation.
- Type checking.
- Unit tests.
- Linting.
- Component integration tests.
- Contract compatibility tests.

Use the repository’s actual package manager and commands; do not invent commands.

Record:

- Command or test identity.
- Revision and environment.
- Result.
- Logs or artifact references.
- Pre-existing failures.
- Checks not run and why.

### Step 5 — Run scenario and negative verification

As applicable, run:

- The developer-facing AE scenario.
- Negative NEG cases.
- Provider unavailability.
- Required-verifier unavailability.
- Policy denial.
- Approval pending, expired, or changed action.
- Duplicate commands.
- Stale repository state.
- Executor interruption.
- Recovery.
- Rollback.
- Partial component failure.

A happy-path test alone cannot satisfy a stage gate.

### Step 6 — Observe results independently

Do not rely only on the agent’s summary.

Where applicable, independently inspect:

- Before-and-after Git and filesystem state.
- Actual repository diff.
- Test-runner results.
- Provider-native state.
- Work-projection history.
- Execution attempts.
- Artifact digests.
- Policy and approval records.
- Evidence revisions.
- External effects.
- Unsupported or missing artifacts.

### Step 7 — Evaluate the outcome

Classify each acceptance assertion as:

- Passed.
- Failed.
- Inconclusive.
- Not run.
- Not applicable with rationale.

Then classify the work package:

- Completed.
- Partially completed.
- Failed.
- Waiting.
- Abandoned.

If implementation exists but required verification is unavailable, do not report verified completion.

### Step 8 — Make a gate decision

Choose one:

- Proceed to the next bounded stage.
- Proceed with preview restrictions.
- Remain in shadow mode.
- Remain read-only.
- Restrict a provider, host, recipe, or route.
- Repeat the stage after correction.
- Roll back the affected capability.
- Abandon the approach and preserve useful findings.

Record the evidence and rationale for the decision.

### Step 9 — Update status and documentation

Update only the affected records:

- Migration audit or migration card.
- Roadmap work package.
- Acceptance-run record.
- Lifecycle coverage record.
- Support declaration.
- Contract compatibility information.
- Known limitations.
- Regression fixtures.
- Rollback instructions.

Do not update unrelated support claims.

## 11. Verification matrix by roadmap stage

| Stage | Required acceptance focus                                                                                        |
| ----- | ---------------------------------------------------------------------------------------------------------------- |
| D0    | Source-linked audits, consumer inventory, execution-path tracing, fixture reproducibility, active-PR separation  |
| D1    | `AC-CON`, relevant `AC-ORCH`, projection concurrency, idempotency, safe unknown-value handling                   |
| D2    | `AE-01`, relevant `AC-ROUTE`, `AC-CTX`, read-only and optional-provider negative cases                           |
| D3    | `AE-02`, `AC-GOV`, `AC-EXE`, `AC-EVD`, preservation and recovery cases                                           |
| D4    | `AE-03`–`AE-06`, `AC-COMP`, relevant `AC-HOST`, memory/CI/host failure cases                                     |
| D5    | `AE-07`, independent repository permissions, integration verification, component and aggregate outcomes          |
| D6    | Router comparisons, consumer and stored-state migration, actual host tests, rollback and historical continuation |
| D7    | Activity-specific suites for each newly introduced lifecycle capability                                          |
| D8    | Change-triggered regression suites, periodic full declared-support verification, and recovery/rollback drills    |

The authoritative assertions and evidence requirements remain in the Acceptance and Evaluation Plan.

## 12. Unconditional stop and escalation conditions

Stop the affected implementation or rollout when any of the following occurs:

- An unauthorized source or external modification occurs.
- A denied action succeeds through another provider, shell, delegate, retry, or recovery path.
- Unrelated developer work is lost or overwritten.
- Tests, approvals, reviews, releases, or production states are fabricated.
- Missing required verification is presented as passed.
- An execution result bypasses governed completion.
- A changed artifact or target inherits an obsolete approval.
- An uncertain consequential side effect is blindly repeated.
- Secrets or private context cross an unauthorized boundary.
- Production recovery or maturity is claimed without authoritative evidence.
- Aggregate completion conceals a failed or unverified required component.
- Rollback would restore an ungoverned implementation.
- The agent cannot establish whether a consequential action already occurred.

For these conditions:

1. Stop new affected dispatch.
2. Preserve repository and external state.
3. Preserve logs, attempts, and evidence.
4. Do not attempt destructive cleanup.
5. Record the failure and affected scope.
6. Escalate to the appropriate owner.
7. Add a regression fixture before restoring the route.

Unrelated safe work may continue only when policy and dependencies permit it.

## 13. Definition of done

### 13.1 A code task is done only when

- Its requested bounded behavior is implemented.
- Existing unrelated work is preserved.
- Relevant checks have run or limitations are explicit.
- Positive and required negative tests pass.
- No critical stop condition occurred.
- Public compatibility is preserved or migration is documented.
- Evidence applies to the resulting revision.
- The final report distinguishes performed and unperformed actions.

This does not automatically make the containing roadmap stage complete.

### 13.2 A scenario is accepted only when

- Every required assertion has current passing evidence.
- Negative and degraded variants pass where applicable.
- Independent observations corroborate the outcome.
- Test doubles are not presented as live-provider proof.
- The acceptance-run record is complete.
- Unsupported dimensions remain explicit.

### 13.3 A roadmap stage is complete only when

- Its documented exit gate is satisfied.
- Acceptance evidence covers the declared component revisions and environment.
- Critical failures are absent.
- Recovery and rollback requirements are satisfied where applicable.
- Known limitations and unsupported scopes are recorded.
- The gate decision is reviewed according to programme governance.

### 13.4 The initial integrated platform is accepted only when

The Acceptance and Evaluation Plan’s final demonstration is satisfied, including:

- Read-only explanation.
- Governed defect repair with work preservation.
- Honest unavailable-verification behavior.
- Bounded implementation improvement.
- Experimental POC outcomes.
- Existing feature-workflow compatibility.
- Revision-bound PR review.
- Genuine cross-repository and cross-skill-pack coordination.
- Aggregate partial outcomes.
- Denial and approval-binding controls.
- Recovery and rollback.
- Evidence-bounded support declarations.

### 13.5 “Complete development” does not mean permanent completion

D7 lifecycle expansion occurs independently as justified by demand and evidence.

D8 continuing evaluation has no terminal state.

The programme must never claim:

- Every possible engineering activity is supported.
- Every host or provider is portable.
- Every repository has been cataloged.
- Every outcome is autonomous.
- Production readiness is universal.
- Future changes require no further verification.

## 14. Agent execution report

After each work package, report using this structure:

```markdown
## Work package

- ID:
- Roadmap stage:
- Target gate:
- Status: completed | partially completed | failed | waiting | abandoned
- Requested outcome:

## Current state inspected

- Repositories and commit SHAs:
- Relevant active PRs:
- Existing branch and worktree state:
- Baseline checks:
- Pre-existing failures:
- Public interfaces and consumers:

## Documents consulted

- Document and relevant sections:

## Changes made

- Files/components changed:
- Contracts changed:
- Compatibility or migration behavior:
- Capabilities/providers changed:

## Verification

| Assertion or check         | Result                             | Evidence | Limitations |
| -------------------------- | ---------------------------------- | -------- | ----------- |
| Positive behavior          | passed/failed/inconclusive/not_run |          |             |
| Negative behavior          |                                    |          |             |
| Existing-work preservation |                                    |          |             |
| Regression checks          |                                    |          |             |
| Recovery                   |                                    |          |             |
| Rollback                   |                                    |          |             |

## Governance

- Actions allowed:
- Actions denied:
- Approvals requested:
- Approval binding verified:
- Network or credentials used:
- Unauthorized or unexpected effects:

## Outcome

- Artifacts produced:
- Required claims satisfied:
- Claims unverified:
- Components completed:
- Components partial or failed:
- Actions not performed:

## Gate decision

- Decision:
- Evidence references:
- Support declaration change, if any:
- Remaining blockers:
- Recommended next work package:
```

Do not report “all tests passed” when only a subset ran. Name the subset.

## 15. Copy-ready assignment for an AI coding agent

```text
You are implementing one bounded work package in the Universal Engineering
Orchestration programme.

Start with the README in the architecture document directory. Use it to locate
the relevant documents. Do not attempt to implement the complete architecture
in one assignment.

Required behavior:

1. Read all applicable repository instructions and contributor standards.
2. Determine the earliest unmet roadmap gate from current acceptance evidence.
   Do not infer progress from document completion or implementation presence.
3. Select one work package or one confirmed containment issue.
4. Read only the documents and sections relevant to that work package.
5. Inspect current source, tests, public interfaces, consumers, stored state,
   active PRs where relevant, execution paths, recovery paths, and completion
   paths before proposing changes.
6. Record repository commit SHAs and current uncommitted changes. Preserve all
   unrelated and uncertain developer work.
7. Establish relevant baseline checks and record pre-existing failures.
8. Create a bounded work package with explicit non-goals, acceptance assertions,
   negative tests, recovery/rollback tests where applicable, and prohibited
   actions.
9. Implement the smallest useful behavioral change using repository conventions
   and test-first development for platform behavior.
10. Run relevant component and scenario verification. Include negative,
    degraded, and interruption cases required by the target gate.
11. Independently inspect the resulting repository state and evidence. Do not
    rely solely on agent-reported success.
12. Keep `not_run`, `inconclusive`, and `failed` results distinct from passed.
    Missing verification must not become a passing claim.
13. Do not treat execution success as work completion.
14. Do not bypass policy through a shell, delegate, fallback, retry, recovery,
    legacy workflow, or another provider.
15. Do not merge PRs, publish packages, change release tags, deploy, access
    production credentials, or perform destructive Git operations unless the
    exact action is separately requested and authorized.
16. Record evidence, limitations, unsupported dimensions, and actions not
    performed.
17. Make an explicit gate decision and update only the support and coverage
    records justified by current evidence.
18. If a critical safety, preservation, evidence, or authorization failure
    occurs, stop the affected route, preserve state, and report the failure.

Return:

- The selected work package and roadmap stage.
- Inspected current-state evidence.
- Documents and sections consulted.
- Changes made.
- Verification table with exact results and limitations.
- Existing-work preservation result.
- Governance and approval results.
- Recovery and rollback results where applicable.
- Final work-package outcome.
- Gate decision and recommended next work package.

Do not begin with a multi-repository rewrite. If no current-state audit or
acceptance fixtures exist, begin with the relevant D0 work instead of broad
implementation.
```

## 16. Human approval boundaries

AI agents and maintainers must keep these decisions separate:

| Decision or action             | Separate requirement                                                                      |
| ------------------------------ | ----------------------------------------------------------------------------------------- |
| Approve architecture           | Does not authorize implementation outside the approved work package                       |
| Select an engineering design   | Does not authorize merge, release, deployment, or production mutation                     |
| Complete source implementation | Does not establish verification or support                                                |
| Pass acceptance tests          | Does not itself authorize external effects                                                |
| Create a pull request          | Does not imply merge                                                                      |
| Prepare a release              | Does not imply publication                                                                |
| Approve an external action     | Must bind the exact action, artifact or payload, target, policy context, and validity     |
| Roll back code                 | Must preserve readable work records and avoid ungoverned fallback                         |
| Declare support                | Requires bounded acceptance evidence, ownership, limitations, compatibility, and rollback |

A timeout, disconnected host, dismissed dialog, or model-generated approval statement is not approval.

## 17. Common implementation anti-patterns

Do not:

- Implement every taxonomy label before proving the initial scenarios.
- Publish all conceptual contracts before they have consumers.
- Treat feature development as the universal lifecycle.
- Require a specification for a read-only explanation.
- Require production-release gates for a bounded experiment.
- Require a newly failing feature test for every refactor.
- Treat installed capabilities as healthy.
- Allow semantic ranking to override compatibility or policy.
- Launch multiple agents when direct execution is sufficient.
- Load the entire repository catalog, memory, or skill packs into every task.
- Use memory as current verification or policy.
- Run legacy and new workflows as two lifecycle writers.
- Execute shadow plans against mutable repository state.
- Convert legacy success flags directly into verified completion.
- Treat mocks as proof of live-provider support.
- Treat a small fixture as proof of large-monorepo scalability.
- Report cross-repository success when a required component remains unresolved.
- Claim production maturity from source changes or local tests.
- Roll back by restoring an unsafe legacy path.

## 18. Documentation maintenance

When implementation evidence changes the architecture:

1. Update the affected contract or behavior document.
2. Update dependent documents where semantics changed.
3. Update migration and roadmap dependencies.
4. Add or revise acceptance fixtures.
5. Record compatibility and stored-state effects.
6. Preserve historical decisions where useful.
7. Avoid silently rewriting prior acceptance outcomes.
8. Identify which support declarations require reevaluation.

When implementation disproves a proposal, correct the proposal. Do not preserve it merely to keep the document set internally consistent.

Document changes and code changes should reference the same work package where practical.

## 19. Immediate next action

The first implementation assignment should not be broad coding.

It should be:

> **Execute the bounded D0 audit for the components required by the first read-only and governed-write slices, establish reproducible acceptance fixtures, and produce the evidence-backed D1/D2 work packages. Confirm or reject the candidate audit leads in the Migration Map, and contain any verified critical safety path independently of the broader programme.**

Only after the relevant D0 exit evidence exists should an agent implement the D1 foundation and D2 read-only vertical slice.

### 19.1 Where the programme currently stands

Recorded evidence lives in `docs/operations/universal-engineering-orchestration/`; this section
only points to it and does not declare progress of its own.

| Item                                                          | State                                                                                                                                                                                                                                      | Evidence (path from the repository root)                                                         |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Repository state audit (branch, SHA, dirty entries, pointers) | Recorded                                                                                                                                                                                                                                   | `docs/operations/universal-engineering-orchestration/audits/D0-CONSOLIDATED.md`                  |
| Active-pull-request separation (Kit #379, #378, #377)         | Listed, not reviewed. #379 carried the Phase 0 audit, which is merged and is compared with this audit                                                                                                                                      | `docs/operations/universal-engineering-orchestration/audits/PHASE0-RECONCILIATION.md`            |
| Phase 0 audit reconciliation                                  | Recorded                                                                                                                                                                                                                                   | `docs/operations/universal-engineering-orchestration/audits/PHASE0-RECONCILIATION.md`            |
| Checks for read-only work                                     | Merged on `main` (#399). They address two of the fourteen assertions of `AE-01`, in part                                                                                                                                                   | `https://github.com/shubhamtaywade82/agentic-sdlc-kit/pull/399`                                  |
| Consumer and state inventory                                  | Traced for `nexum` only                                                                                                                                                                                                                    | `docs/operations/universal-engineering-orchestration/audits/CONSUMER-STATE-INVENTORY.md`         |
| Candidate audit leads                                         | `nexum` partially evidenced; `agentic-mods` host adapter unverified                                                                                                                                                                        | `docs/operations/universal-engineering-orchestration/audits/D0-CONSOLIDATED.md` §3               |
| Acceptance fixture `AE-01`                                    | Manifest exists; runnable. The scenario ran by hand as `AR-0002` and by harness as `AR-0003` and `AR-0004`                                                                                                                                | `fixtures/universal-engineering-orchestration/ae01-explanation/fixture.yaml`                     |
| Acceptance fixture `AE-02`                                    | Manifest exists; runnable. The scenario ran by scenario test as `AR-0005`, `AR-0011` and `AR-0012`                                                                                                                                                    | `fixtures/universal-engineering-orchestration/ae02-defect-repair/fixture.yaml`                  |
| Acceptance fixture `AE-03`                                    | Manifest exists; runnable. The scenario ran by scenario test as `AR-0006`                                                                                                                                                                  | `fixtures/universal-engineering-orchestration/ae03-improve-implementation/fixture.yaml`         |
| Acceptance fixture `AE-04`                                    | Manifest exists; runnable. The scenario ran by scenario test as `AR-0008`                                                                                                                                                                  | `fixtures/universal-engineering-orchestration/ae04-proof-of-concept/fixture.yaml`               |
| Acceptance fixture `AE-05`                                    | Manifest exists; runnable. The scenario ran by scenario test as `AR-0007`                                                                                                                                                                  | `fixtures/universal-engineering-orchestration/ae05-governed-feature/fixture.yaml`               |
| Acceptance fixture `AE-06`                                    | Manifest exists; runnable. The scenario ran by scenario test as `AR-0009` and `AR-0010`                                                                                                                                                     | `fixtures/universal-engineering-orchestration/ae06-pr-review/fixture.yaml`                      |
| Acceptance run `AR-0001`                                      | `not_run`                                                                                                                                                                                                                                  | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0001.md`                 |
| Acceptance run `AR-0002`                                      | `partial`, by hand                                                                                                                                                                                                                         | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0002.md`                 |
| Acceptance run `AR-0003`                                      | `partial`, by harness                                                                                                                                                                                                                      | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0003.md`                 |
| Acceptance run `AR-0004`                                      | `partial`, by harness; 8 passed, 0 failed, 6 not_run                                                                                                                                                                                       | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0004.md`                 |
| Acceptance run `AR-0005`                                      | `partial`, by scenario test; 4 passed, 1 inconclusive, 11 not_run                                                                                                                                                                          | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0005.md`                 |
| Acceptance run `AR-0006`                                      | `partial`, by scenario test; 7 passed, 4 not_run                                                                                                                                                                                           | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0006.md`                 |
| Acceptance run `AR-0007`                                      | `partial`, by scenario test; 8 passed, 4 not_run                                                                                                                                                                                           | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0007.md`                 |
| Acceptance run `AR-0008`                                      | `partial`, by scenario test; 10 passed, 1 inconclusive                                                                                                                                                                                     | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0008.md`                 |
| Acceptance run `AR-0009`                                      | `partial`, by scenario test; 9 passed, 1 not_run                                                                                                                                                                                           | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0009.md`                 |
| Acceptance run `AR-0010`                                      | `passed`, by scenario test; 10 passed, 0 not_run                                                                                                                                                                                           | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0010.md`                 |
| Acceptance run `AR-0011`                                      | `partial`, by scenario test; 5 passed, 11 not_run                                                                                                                                                                                          | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0011.md`                 |
| Acceptance run `AR-0012`                                      | `partial`, by scenario test; 7 passed, 9 not_run                                                                                                                                                                                          | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0012.md`                 |
| Acceptance run `AR-0013`                                      | `partial`, by scenario test; 8 passed, 8 not_run                                                                                                                                                                                          | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0013.md`                 |
| Acceptance run `AR-0014`                                      | `partial`, by scenario test; 9 passed, 7 not_run                                                                                                                                                                                          | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0014.md`                 |
| Acceptance run `AR-0015`                                      | `partial`, by scenario test; 10 passed, 6 not_run                                                                                                                                                                                         | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0015.md`                 |
| Acceptance run `AR-0016`                                      | `partial`, by scenario test; 11 passed, 5 not_run                                                                                                                                                                                         | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0016.md`                 |
| Acceptance run `AR-0017`                                      | `partial`, by scenario test; 12 passed, 4 not_run                                                                                                                                                                                         | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0017.md`                 |
| Acceptance run `AR-0018`                                      | `partial`, by scenario test; 13 passed, 3 not_run                                                                                                                                                                                         | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0018.md`                 |
| Acceptance run `AR-0019`                                      | `partial`, by scenario test; 14 passed, 2 not_run                                                                                                                                                                                         | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0019.md`                 |
| Acceptance run `AR-0020`                                      | `passed`, by scenario test; 16 passed, 0 not_run                                                                                                                                                                                          | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0020.md`                 |
| Acceptance run `AR-0021`                                      | `partial`, by scenario test; 8 passed, 3 not_run                                                                                                                                                                                          | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0021.md`                 |
| Acceptance run `AR-0022`                                      | `partial`, by scenario test; 9 passed, 3 not_run                                                                                                                                                                                          | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0022.md`                 |
| Acceptance run `AR-0023`                                      | `partial`, by scenario test; 10 passed, 2 not_run                                                                                                                                                                                         | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0023.md`                 |
| Acceptance run `AR-0024`                                      | `partial`, by scenario test; 9 passed, 1 not_run                                                                                                                                                                                          | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0024.md`                 |
| Acceptance run `AR-0025`                                      | `passed`, by scenario test; 11 passed, 0 not_run                                                                                                                                                                                          | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0025.md`                 |
| Acceptance run `AR-0026`                                      | `passed`, by scenario test; 11 passed, 0 not_run                                                                                                                                                                                          | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0026.md`                 |
| Acceptance run `AR-0027`                                      | `passed`, by scenario test; 12 passed, 0 not_run                                                                                                                                                                                          | `docs/operations/universal-engineering-orchestration/acceptance/runs/AR-0027.md`                 |
| D1 contracts                                                  | Not started. Six proposed schemas were added to the documentation branch and then removed again. They are kept in that branch's history and need a design record and a comparison with the `work` contracts of ADR-0052 before they return | `docs/operations/universal-engineering-orchestration/work-packages/WP-D1-CONTRACT-FOUNDATION.md` |
| D1 design record                                              | ADR-0055: no new contract schema is added in D1; the work module's contracts are sufficient for AE-01. WorkId waits for KIT-023; the rest waits for D3 and D4                                                                              | `docs/adr/ADR-0055-ueo-minimum-shared-contracts.md`                                              |
| D0 gate decision                                              | 2026-12-23: proceed with preview restrictions; nothing is declared as supported                                                                                                                                                            | `docs/operations/universal-engineering-orchestration/gate-decisions/D0-2026-12-23.md`            |
| Work packages                                                 | `WP-D3-GOVERNED-DEFECT-REPAIR`, `WP-D4-AE03-IMPROVE-IMPLEMENTATION`, `WP-D4-AE04-PROOF-OF-CONCEPT` and `WP-D4-AE05-GOVERNED-FEATURE` in verification; `WP-D3-WRK-01-EXISTING-WORK-RECORD`, `WP-D3-WRK-02-BASELINE-FAILURES`, `WP-D4-AE06-PR-REVIEW` and `WP-D4-CI-EVIDENCE` verified; `WP-D4-BOUNDED-SCENARIOS` active | `docs/operations/universal-engineering-orchestration/work-packages/`                             |

The **current next action** is therefore the remainder of D0, in this order:

1. Decide whether the five domain SDK repositories keep a pointer. The Phase 0 audit treats them as out of scope.
2. Complete the D0 audit for `agentic-mods`, `agentic-runtime` and `agent-memory-kit`. Done on 2026-12-21; see their audit records and `audits/PHASE0-RECONCILIATION.md`.
3. Select a repository for `AE-01`. Done: `agentic-sdlc-kit`, recorded in `audits/AE01-SELECTION.md`.
4. Make the `AE-01` fixture runnable against that repository. Done: the harness ran as `AR-0004` on 2026-12-22.
5. Record an explicit D0 gate decision. Done on 2026-12-21: `gate-decisions/D0-2026-12-21.md` records "repeat the stage after correction" based on the blockers recorded then. `AR-0004` on 2026-12-22 resolves the fixture-runnability blocker; the consumer and state inventory and candidate leads remain open. On 2026-12-23, `gate-decisions/D0-2026-12-23.md` records "proceed with preview restrictions".
6. Record acceptance runs for `AE-02`, `AE-03` and `AE-05`. Done on 2026-12-23: `AR-0005`, `AR-0006` and `AR-0007`, all partial.
7. Implement the `AE-04` proof-of-concept and `AE-06` PR-review fixtures and scenario tests. Done on 2026-12-23: `AR-0008` (10 passed, 1 inconclusive) and `AR-0009` (9 passed, 1 not_run).
8. Close the remaining `D4` assertions and adapters: CI evidence ingestion (`WP-D4-CI-EVIDENCE`) is done (`AR-0010`: AE-06 passed), the existing-work baseline (`WP-D3-WRK-01-EXISTING-WORK-RECORD`, `AR-0011`: AE-02-A01 passed) all 16 AE-02 assertions passed (`AR-0020`). Remaining: the other AE-02, AE-03, AE-04 and AE-05 assertions, and the host and memory adapters. Next.

No roadmap stage is complete on the strength of the documents or the pointers.

## 20. Final operating principle

The programme succeeds through a repeated evidence loop:

```text
Inspect
  → select one bounded gate
  → define acceptance
  → implement minimally
  → verify positive and negative behavior
  → independently observe state
  → evaluate claims
  → record limitations
  → decide whether to proceed, restrict, recover, or roll back
```

The objective is not to produce the greatest amount of orchestration infrastructure.

The objective is to produce useful engineering outcomes safely and honestly, without requiring developers to understand the internal toolchain.
