# Adaptive Workflow Recipes

**Document status:** Draft for architecture and engineering review  
**Proposed canonical owner:** `agentic-sdlc-kit`  
**Depends on:** `ECOSYSTEM_PRODUCT_VISION.md`, `UNIVERSAL_WORK_ORCHESTRATION.md`, `WORK_INTENT_TAXONOMY.md`, `CAPABILITY_DISCOVERY_AND_ROUTING.md`, `UNIVERSAL_WORK_CONTRACTS.md`  
**Implementation status:** Proposed; inclusion of a recipe does not imply that it is implemented or supported  
**Evidence boundary:** Existing workflow engines, lifecycle gates, and public interfaces must be inspected before they are wrapped, adapted, or replaced

## 1. Purpose

This document defines reusable, adaptive engineering recipes that convert an interpreted request into a proportionate work plan.

A recipe describes:

- When it is applicable.
- Which engineering activities it can propose.
- Which activities are optional or conditional.
- Which artifacts it may produce.
- Which claims normally require evidence.
- Where replanning or a developer decision may be needed.
- How it composes with other recipes.

A recipe is not:

- A mandatory command.
- A mutually exclusive workflow mode.
- A fixed sequence that every task must follow.
- An authorization mechanism.
- A substitute for repository inspection.
- A guarantee that following its steps produces a correct result.
- An independent lifecycle or completion authority.

The central principle is:

> **Recipes provide engineering guidance and planning structure. Orchestration instantiates and adapts them, policy controls actions, execution performs work, and evidence determines which outcome claims are justified.**

## 2. Goals

### G1 — Cover engineering work beyond feature development

The recipe system must support:

- Understanding and explanation.
- Requirements discovery.
- Investigation and diagnosis.
- Research and feasibility analysis.
- Architecture and system design.
- Spikes, proofs of concept, prototypes, and benchmarks.
- New behavior and existing-feature expansion.
- Defect repair.
- Refactoring and cleanup.
- Performance and security improvement.
- Dependency, framework, and data migration.
- Test and documentation engineering.
- Code, design, and architecture review.
- CI, release, and delivery preparation.
- Operational analysis and incident response.
- Retrospectives and knowledge improvement.

### G2 — Apply the minimum sufficient process

A request should receive only the activities needed to produce and appropriately verify its outcome.

Examples:

- An explanation should not require a product specification.
- A review should not require an implementation plan.
- A spike should not require production-release approval.
- A small cleanup should not require an architecture document.
- A defect fix should not be treated as greenfield feature development.
- A continuation should not recreate artifacts that remain valid.

### G3 — Adapt to the actual starting point

The same engineering objective may require different activities depending on whether the environment contains:

- A clean repository.
- Existing uncommitted changes.
- Partial implementation.
- A reliable test suite.
- Existing design artifacts.
- A failing CI run.
- An open pull request.
- A prototype.
- Production telemetry.
- Prior work and evidence.

### G4 — Make verification claim-based

A recipe should identify the claims needed to justify its outcome. It should not equate completion with reaching the last step.

Verification activities must be selected according to:

- Behavior being changed.
- Existing contracts.
- Risk and reversibility.
- Available baseline.
- Requested maturity.
- Repository standards.
- Available evidence and tooling.

### G5 — Permit composition and replanning

Investigation may reveal that design is necessary. Design may reveal uncertainty requiring a spike. Implementation may reveal a compatibility problem requiring migration planning.

The recipe system must support these transitions without starting an unrelated work item or erasing prior evidence.

### G6 — Preserve existing workflows during migration

Existing governed workflows may initially be wrapped as recipe implementations or compatibility adapters.

The adaptive layer must not create another competing workflow engine or lifecycle-state writer.

## 3. Non-goals

The recipe system must not:

- Encode every repository-specific procedure into the initial release.
- Require a universal number of phases.
- Treat TDD as the only valid verification method.
- Treat the absence of TDD as permission to omit necessary verification.
- Generate large design documents merely to satisfy a template.
- Infer human approval from recipe completion.
- Automatically promote experimental code to production maturity.
- Use skipped tasks as evidence of success.
- Require every recipe to use multiple agents.
- Execute arbitrary code embedded in a recipe definition.
- Allow a recipe to override policy or broaden task scope.
- Publish a portable recipe plug-in ecosystem before real consumers require it.

## 4. Core concepts

| Concept | Definition |
|---|---|
| Recipe | A versioned planning template for a class of engineering outcomes |
| Recipe family | A broad grouping aligned with the work-intent taxonomy |
| Task template | A proposed activity with inputs, outputs, dependencies, conditions, and claim relationships |
| Recipe instance | A recipe bound to a specific request and context during planning |
| Work plan | The instantiated, adapted, versioned graph of actual work tasks |
| Decision point | A condition where the plan may branch, replan, or request a developer decision |
| Completion claim | A statement that must be assessed before a particular outcome can be claimed |
| Verification profile | The set of claims and acceptable evidence types associated with a plan |
| Maturity | The intended or achieved readiness of the output, independent of work status |
| Planning depth | The amount of upfront structure justified by scope, uncertainty, and risk |
| Compatibility adapter | A mapping between an existing workflow and the universal work model |

### 4.1 Recipe versus workflow engine

A recipe defines a reusable pattern. A workflow engine may execute a plan or part of a plan.

A single recipe may:

- Produce a plan executed directly by orchestration.
- Delegate a bounded portion to an existing workflow engine.
- Compose tasks from several recipes.
- Reuse existing repository-specific automation.
- Finish without invoking a separate workflow engine.

### 4.2 Recipe versus runbook

A recipe is adaptive and context-sensitive. An operational runbook may be more prescriptive because a validated operational procedure requires exact steps.

A recipe may reference a runbook, but it must not silently rewrite a controlled runbook or treat an unverified generated runbook as operationally approved.

## 5. Recipe invariants

Every implementation must preserve these rules:

1. **Explicit constraints take precedence.**  
   A recipe cannot override “do not modify,” “review only,” “preserve the API,” or “do not deploy.”

2. **Inspection precedes assumption.**  
   Existing work and artifacts must be examined before tasks are recreated.

3. **A recipe proposes rather than authorizes.**  
   Action permissions and approvals are determined separately by policy.

4. **Plans may be partial.**  
   Safe tasks can execute while a consequential task is waiting for a decision.

5. **Omission is not success.**  
   Removing or skipping a verification task does not make its claim pass.

6. **No fabricated equivalence.**  
   An unavailable test, benchmark, scanner, or runtime cannot be replaced by an unsupported assertion.

7. **Evidence remains revision-bound.**  
   Relevant source or artifact changes require evidence-applicability reevaluation.

8. **Task success is not outcome success.**  
   Governance evaluates the requested deliverable and required claims independently.

9. **Negative results can be useful.**  
   Research, investigation, and experiments may complete with disconfirming evidence.

10. **Maturity remains explicit.**  
    A successful proof of concept does not imply production readiness.

11. **Developer work is preserved.**  
    Recipes must not contain implicit clean-tree, reset, stash, or overwrite behavior.

12. **Replanning preserves history.**  
    Earlier tasks, attempts, decisions, artifacts, and evidence remain traceable.

13. **Context loading remains progressive.**  
    A recipe must not cause every referenced skill or artifact to be loaded immediately.

14. **Recipes do not create hidden delegates.**  
    Delegation must be visible in the plan and justified by task requirements.

## 6. Recipe-selection inputs

Recipe selection should use the following information when available:

### 6.1 Request information

- Original request.
- Candidate intents and their roles.
- Requested deliverables.
- Explicit change expectation.
- Scope and exclusions.
- Requested maturity.
- Time, execution, and context budgets.
- Continuation or correction information.

### 6.2 Repository and work state

- Repositories and components.
- Current branch and revisions.
- Dirty-worktree state.
- Existing implementation.
- Existing tests and known failures.
- Existing specifications, plans, ADRs, and documentation.
- Open pull requests and CI evidence.
- Existing prototypes and experiments.
- Prior work projections and outcomes.

### 6.3 Engineering characteristics

- Stack and framework.
- Behavioral versus structural change.
- Public API or data-contract impact.
- Security and privacy relevance.
- Deployment or production impact.
- Reversibility.
- Cross-repository dependencies.
- Uncertainty requiring research or experimentation.

### 6.4 Capability and policy context

- Available analysis providers.
- Available execution environments.
- Available verification runners.
- Evidence limitations.
- Required trust levels.
- Anticipated approvals.
- Unsupported or degraded capabilities.

A missing optional input should not automatically trigger clarification or block safe discovery.

## 7. Recipe-selection process

```text
1. Preserve the request and explicit constraints.
2. Discover the minimum context needed to identify the starting point.
3. Identify the primary deliverable and any secondary objectives.
4. Determine whether modification is requested, allowed, or prohibited.
5. Generate candidate recipes using intent and starting-state compatibility.
6. Reject recipes incompatible with explicit constraints or required outputs.
7. Instantiate the smallest candidate plan that can achieve the objective.
8. Reuse valid existing artifacts and completed work.
9. Add conditional tasks only when their trigger is present or reasonably anticipated.
10. Add the claims and evidence needed for the requested outcome and maturity.
11. Resolve abstract capability needs through the capability resolver.
12. Evaluate policy and anticipated approval requirements.
13. Record assumptions, omissions, and planning limitations.
14. Execute ready tasks and revise the plan when evidence changes.
```

### 7.1 Selection under ambiguity

| Situation | Appropriate recipe behavior |
|---|---|
| It is unclear which module explains a behavior | Begin with read-only exploration |
| It is unclear whether the developer wants design or implementation | Produce assessment first or ask a focused question before material edits |
| It is unclear whether a prototype must become production-ready | Keep the experiment bounded and maturity explicit |
| A broad production-quality request has no priorities | Begin with an assessment and propose prioritized work |
| The production target for a deployment is unclear | Do not execute an external effect; request clarification |
| Existing work may belong to another objective | Preserve it and avoid incorporating it without evidence |

### 7.2 Multiple candidate recipes

Multiple recipes may be valid. Selection should prefer:

1. Explicit request compatibility.
2. Required deliverable coverage.
3. Existing-work reuse.
4. Minimum task count and context.
5. Appropriate evidence coverage.
6. Lower risk and fewer permissions.
7. Lower execution cost where quality is equivalent.

The planner should record why a materially different recipe was not selected when that choice affects scope or verification.

## 8. Planning depth

Planning depth is independent of work status, maturity, and autonomy.

| Depth | Appropriate situation | Typical planning behavior |
|---|---|---|
| `direct` | Bounded explanation, focused inspection, or trivial deterministic operation | One or a few tasks; no separate design artifact |
| `focused` | Defect fix, bounded refactor, small feature, documentation update, or POC | Short adaptive plan with explicit verification claims |
| `coordinated` | Cross-module change, significant migration, multi-component work, or uncertain design | Dependency graph, impact analysis, decision points, and integration verification |
| `structured` | Large product initiative, high-risk architecture change, or multi-repository delivery | Explicit requirements, architecture, phased implementation, assurance, and delivery planning as justified |

Planning depth may increase or decrease as evidence emerges.

A `structured` plan does not imply that every document or gate is mandatory. A `direct` plan does not imply reduced security controls.

## 9. Recipe definition model

The initial implementation may keep recipes as validated internal code or configuration. A portable public `WorkflowRecipe` contract should be introduced only when multiple actual consumers require it.

### 9.1 Conceptual recipe descriptor

```yaml
schemaVersion: "1"

recipe:
  id: "develop.defect_fix"
  version: "1.0.0"
  displayName: "Diagnose and repair a defect"

applicability:
  intents:
    - "develop.defect_fix"
  startingPoints:
    - "existing_clean"
    - "existing_dirty"
    - "partial_implementation"
    - "failed_ci"
    - "open_pull_request"

parameters:
  - name: "reproductionAvailable"
    type: "boolean"
    required: false
  - name: "requestedMaturity"
    type: "maturity"
    required: false

taskTemplates:
  - id: "adopt-existing-work"
    kind: "context-discovery"
    outputs:
      - "existing-work-assessment"

  - id: "establish-reproduction"
    kind: "investigation"
    dependsOn:
      - "adopt-existing-work"
    condition: "reproduction evidence is not already sufficient"
    outputs:
      - "reproduction-or-limitation"

  - id: "diagnose"
    kind: "analysis"
    dependsOn:
      - "adopt-existing-work"
    outputs:
      - "diagnosis"

  - id: "implement"
    kind: "bounded-change"
    dependsOn:
      - "diagnose"
    condition: "modification is requested and authorized"
    outputs:
      - "source-change"

  - id: "verify"
    kind: "verification"
    dependsOn:
      - "implement"
    outputs:
      - "regression-evidence"

commonClaims:
  - id: "change-preserves-existing-work"
    requiredForCompletion: true
  - id: "reported-behavior-is-addressed"
    requiredForCompletion: true
  - id: "relevant-regression-checks-are-assessed"
    requiredForCompletion: true

expectedArtifacts:
  - kind: "implementation-or-diagnosis-report"
    required: true
  - kind: "verification-report"
    required: false
```

This example is illustrative, not a finalized schema.

### 9.2 Recipe-definition rules

A recipe may declare:

- Supported intents and starting points.
- Parameters and context requirements.
- Task templates.
- Dependencies and declarative conditions.
- Expected outputs.
- Common completion claims.
- Typical decision points.
- Default planning depth.
- Capability needs.
- Maturity guidance.
- Compatibility and deprecation information.

A recipe must not declare:

- Its own approval grants.
- Unrestricted shell execution.
- Hidden network or credential access.
- Arbitrary executable conditions outside a controlled evaluator.
- Authority to modify work status directly.
- A blanket exemption from verification or policy.

### 9.3 Conditions

Conditions should use a constrained, declarative expression model evaluated against validated planning context.

Examples:

- Existing reproduction evidence is sufficient.
- A public API is affected.
- More than one repository is in scope.
- No usable baseline exists.
- The requested maturity is production candidate.
- A selected provider is degraded.

Conditions must not silently access external systems or mutate state during planning.

## 10. Task instantiation

When a recipe is instantiated, each task should receive:

- A stable task ID.
- A concrete objective.
- Repository and component scope.
- Inputs and context-snapshot references.
- Dependencies.
- Expected outputs.
- Capability needs.
- Associated claim IDs.
- Action ceiling.
- Retry and recovery guidance.
- Concurrency constraints.
- Approval expectations where known.

### 10.1 Existing-work reuse

Before adding a task, the planner should determine whether its output already exists and remains applicable.

Examples:

- Reuse an existing architecture assessment if it covers the current scope and revision.
- Reuse a reproduction if it still applies to the reported behavior.
- Reuse baseline results only if their environment and revision remain relevant.
- Reuse an implementation plan only after checking current code and requirements.
- Reuse review findings only for the reviewed revision.

When validity cannot be established, the planner may use the artifact as context but must not treat it as current verification.

### 10.2 Optional and conditional tasks

A task may be omitted when:

- Its purpose is irrelevant to the requested outcome.
- A valid existing artifact satisfies the same planning need.
- Its trigger condition is false.
- It would create unnecessary ceremony without improving safety or evidence.

A required completion claim cannot be removed merely because its usual task is omitted. The planner must either:

- Identify other acceptable evidence.
- Establish a legitimate `not_applicable` rationale.
- Leave the claim unverified.
- Produce a partial outcome where completion requires it.

### 10.3 Task ordering

Tasks should be ordered by actual dependencies, not by template position.

For example:

- Independent repository investigations may run in parallel.
- Design may begin while non-blocking historical research continues.
- Implementation must wait when it depends on a material design decision.
- Verification must run against the resulting change, not merely against the baseline.
- Final outcome evaluation must consider all required component outcomes.

## 11. Common task primitives

Recipes should compose abstract engineering activities rather than hard-code specific tools.

| Primitive | Purpose |
|---|---|
| `discover-context` | Inspect repository, artifacts, standards, and existing work |
| `inspect-evidence` | Read source, logs, diffs, configuration, history, or measurements |
| `establish-baseline` | Capture behavior, compatibility, performance, or known failures |
| `reproduce` | Attempt to recreate an observation under controlled conditions |
| `analyze` | Develop findings, alternatives, hypotheses, or diagnoses |
| `define-criteria` | Establish acceptance, success, failure, or measurement criteria |
| `design` | Propose contracts, structure, sequencing, or alternatives |
| `experiment` | Test a bounded hypothesis in an isolated scope |
| `implement` | Produce an authorized bounded change |
| `verify` | Execute appropriate checks and produce evidence |
| `review` | Independently assess a change, design, or result |
| `document` | Produce or update requested documentation |
| `prepare-delivery` | Assemble change or release artifacts without implying external release |
| `request-decision` | Present a material choice or exact consequential action |
| `capture-learning` | Propose reviewed reusable knowledge |
| `report-outcome` | Summarize results, claims, limitations, and remaining work |

These primitives do not correspond one-to-one with agents or workflow stages. A simple plan may combine several in one execution task.

## 12. Verification and completion claims

### 12.1 Claim states

Every claim assessment must use:

- `passed`
- `failed`
- `not_run`
- `inconclusive`
- `not_applicable`

`not_applicable` requires a rationale. `not_run` and `inconclusive` cannot be presented as successful verification.

### 12.2 Verification by work type

| Work type | Typical evidence | Common inappropriate default |
|---|---|---|
| Code explanation | Source, configuration, documentation, and history references | Requiring implementation tests |
| Requirements analysis | Traceable inputs, explicit assumptions, and unresolved questions | Treating inferred requirements as approved decisions |
| Defect investigation | Reproduction, logs, traces, and hypothesis evaluation | Declaring root cause from a plausible narrative alone |
| Defect repair | Regression evidence and relevant existing checks | Treating a successful build as proof the defect is fixed |
| New behavior | Acceptance-oriented behavioral and integration checks | Requiring unrelated production-release activity |
| Existing-feature expansion | Current-contract analysis plus extended behavior checks | Treating the work as greenfield |
| Refactoring | Characterization, existing tests, contract comparison, or other behavior-preservation evidence | Requiring a newly failing feature test in every case |
| Cleanup | Focused regression checks proportional to affected behavior | Assuming deletion is safe because code appears unused |
| Performance improvement | Reproducible baseline and comparative measurement | Claiming improvement from code inspection alone |
| Security improvement | Threat-specific regression and security verification | Treating a clean general-purpose scan as complete proof |
| Dependency upgrade | Compatibility analysis and relevant regression checks | Weakening tests to make the upgrade pass |
| Database migration | Schema compatibility, data checks, sequencing, and rollback analysis | Treating a successful local migration as production safety |
| POC or spike | Hypothesis, bounded setup, observations, and limitations | Requiring production-release gates for experimental success |
| Benchmark | Environment identity, repeatable method, and raw results | Generalizing beyond the measured environment |
| Documentation | Source-accuracy checks, link checks, and validated examples where applicable | Assuming existing documentation is correct |
| Pull-request review | Revision-bound findings and relevant CI evidence | Treating no findings as proof of correctness |
| Release preparation | Artifact provenance and readiness evidence | Treating preparation as publication |
| Incident response | Timeline, authorized actions, and recovery observations | Repeating uncertain external effects blindly |
| Learning capture | Traceable observations and review | Promoting one observation directly into policy |

### 12.3 Proportional verification

Verification depth should increase with:

- Production or public-contract impact.
- Security and data sensitivity.
- Number of affected consumers.
- Irreversibility.
- Migration complexity.
- Uncertainty and novelty.
- Weak existing safety nets.
- Requested maturity.

It may decrease for:

- Read-only analysis.
- Isolated experiments.
- Low-risk documentation changes.
- Narrow changes with strong existing characterization.
- Work explicitly limited to recommendations.

Lower ceremony must never mean false verification claims.

## 13. Recipe catalog

The following catalog defines the intended coverage. Only recipes demonstrated by acceptance tests should be advertised as supported.

| Family | Representative recipe identifiers |
|---|---|
| Understand | `understand.repository`, `understand.explanation`, `understand.trace`, `understand.comparison` |
| Requirements | `requirements.discovery`, `requirements.analysis`, `requirements.change_impact` |
| Investigate | `investigate.defect`, `investigate.performance`, `investigate.flaky_test`, `investigate.ci_failure` |
| Research | `research.technical`, `research.technology_evaluation`, `research.feasibility` |
| Design | `design.architecture`, `design.api`, `design.database`, `design.migration`, `design.ux` |
| Experiment | `experiment.spike`, `experiment.poc`, `experiment.prototype`, `experiment.benchmark` |
| Develop | `develop.feature`, `develop.feature_expansion`, `develop.defect_fix`, `develop.continuation` |
| Improve | `improve.refactoring`, `improve.cleanup`, `improve.performance`, `improve.security`, `improve.architecture` |
| Validate | `validate.behavior`, `validate.compatibility`, `validate.security`, `validate.performance` |
| Document | `document.codebase`, `document.flow`, `document.api`, `document.runbook`, `document.synchronization` |
| Maintain | `maintain.dependencies`, `maintain.framework`, `maintain.tests`, `maintain.ci`, `maintain.tooling` |
| Review | `review.code`, `review.pull_request`, `review.architecture`, `review.design`, `review.tests` |
| Deliver | `deliver.change`, `deliver.release_preparation`, `deliver.release`, `deliver.deployment` |
| Operate | `operate.analysis`, `operate.incident`, `operate.containment`, `operate.recovery` |
| Learn | `learn.postmortem`, `learn.retrospective`, `learn.knowledge_capture`, `learn.process_improvement` |

Recipes may be combined. For example, `develop.defect_fix` commonly includes investigation and verification tasks without requiring those activities to become separate top-level workflows.

## 14. Core recipe patterns

### 14.1 Understand and explain existing code

**Applicable requests**

- “Explain how authentication works.”
- “Map this repository.”
- “Trace this request.”
- “Find which component owns this behavior.”

**Default behavior**

Read-only.

**Typical activities**

1. Identify repository, requested scope, and relevant project guidance.
2. Locate entry points, configuration, source, tests, and documentation.
3. Select specialized code intelligence only if it adds needed evidence.
4. Trace relevant behavior or dependencies.
5. Distinguish documented intent from observed implementation.
6. Produce an explanation, map, or trace with source references.
7. Report dynamic or runtime behavior that could not be established.

**Common completion claims**

- Material statements are grounded in identified evidence.
- The requested scope is addressed or omissions are explicit.
- Actual and proposed architecture are not conflated.
- No source modification was performed when prohibited.

**Usually omitted**

- Requirements specification.
- Implementation plan.
- TDD.
- Code changes.
- Release readiness.
- Specialist delegation for straightforward inspection.

**Outcome**

A completed explanation may have exploratory maturity. Missing runtime observation is a limitation, not necessarily a failure.

### 14.2 Investigate a defect or unexplained behavior

**Applicable requests**

- “Why is this failing?”
- “Find why this test is flaky.”
- “Diagnose this CI failure.”
- “Investigate this production symptom.”

**Default behavior**

Analysis only unless repair is separately requested.

**Typical activities**

1. Preserve the reported symptoms and expected behavior.
2. Inspect relevant revisions, logs, tests, and environment information.
3. Attempt bounded reproduction where safe and useful.
4. Develop candidate hypotheses.
5. Gather supporting and contradicting evidence.
6. Identify affected components and possible contributing causes.
7. Report diagnosis, uncertainty, and recommended next steps.

**Common completion claims**

- The investigation method and target are recorded.
- Hypotheses are distinguished from established causes.
- Reproduction failures and unavailable evidence are disclosed.
- The report does not imply that a fix was implemented.

**Replanning triggers**

- Evidence indicates a different component or repository.
- A security issue is discovered.
- Reproduction requires unauthorized external access.
- The developer requests implementation.

### 14.3 Diagnose and repair a defect

**Applicable requests**

- “Fix this defect.”
- “Investigate and repair this regression.”
- “Resolve this CI failure without weakening the test.”

**Typical activities**

1. Adopt existing work and preserve unrelated changes.
2. Establish expected behavior and available reproduction evidence.
3. Record relevant baseline failures.
4. Diagnose a bounded cause sufficient for a safe correction.
5. Implement the smallest justified change.
6. Add or adapt regression verification where appropriate.
7. Run relevant checks against the resulting state.
8. Review the diff for scope and unintended compatibility effects.
9. Report unresolved reproduction or verification limitations.

**Common completion claims**

- Existing developer work was preserved.
- The change addresses the identified behavior.
- Regression evidence applies to the resulting state.
- Pre-existing failures are distinguished from new failures.
- No required compatibility check is concealed.

**Degraded behavior**

If reproduction or tests cannot run:

- A diagnosis or candidate patch may still be useful.
- Relevant claims remain `not_run` or `inconclusive`.
- The outcome must not claim verified repair without sufficient alternative evidence.

### 14.4 Improve an existing implementation

**Applicable requests**

- “Simplify this service.”
- “Refactor this module without changing its public API.”
- “Remove this duplication.”
- “Implement the agreed architectural improvement.”

**Typical activities**

1. Identify the requested improvement and explicit invariants.
2. Inspect current behavior, callers, tests, and local conventions.
3. Establish a baseline proportional to risk.
4. Bound the change and exclude unrelated cleanup.
5. Implement the improvement.
6. Verify behavior preservation or intended behavior changes.
7. Assess public API, dependency, and consumer compatibility where relevant.
8. Report structural improvement and remaining limitations separately.

**Common completion claims**

- Required public contracts are preserved or changes are explicitly reported.
- Relevant behavior-preservation evidence exists.
- The change remains within the requested scope.
- Improvement claims do not exceed the available structural or measurement evidence.

**Planning adaptations**

- Strong existing tests may provide a sufficient baseline.
- Weak tests may justify focused characterization before risky changes.
- A read-only assessment request stops before implementation.
- Broad architectural changes may require a coordinated design recipe.

### 14.5 Assess or design architecture

**Applicable requests**

- “Review this architecture.”
- “Why has this service layer become difficult to maintain?”
- “Propose an incremental service-boundary improvement.”
- “Explore whether this service should be split.”

**Default behavior**

Read-only assessment and design.

**Typical activities**

1. Establish current requirements and constraints.
2. Derive actual boundaries from code, configuration, dependencies, tests, and history.
3. Compare with existing architecture documentation.
4. Identify coupling, ownership, consistency, security, and operational concerns.
5. Develop alternatives where design is requested.
6. Evaluate trade-offs and migration implications.
7. Record unresolved decisions and evidence limitations.
8. Produce an assessment, design, or decision proposal.

**Common completion claims**

- Current-state statements are evidence-backed.
- Proposed structures are not described as already implemented.
- Alternatives and material trade-offs are identified where required.
- Human decisions are not fabricated.

**Usually omitted**

- Implementation unless separately requested.
- Production verification.
- Automatic ADR approval.
- Microservice decomposition as a default recommendation.

### 14.6 Conduct research or technology evaluation

**Typical activities**

1. Define the decision or technical question.
2. Establish evaluation criteria and local constraints.
3. Gather relevant internal and external evidence.
4. Check source provenance, freshness, and version applicability.
5. Compare alternatives.
6. Identify knowledge gaps requiring an experiment.
7. Produce findings and a recommendation with limitations.

**Common completion claims**

- Sources are real, traceable, and applicable.
- Local repository constraints are considered where relevant.
- Unsupported certainty is avoided.
- No external capability was installed or executed merely because it was researched.

### 14.7 Run a spike, proof of concept, or prototype

**Applicable requests**

- “Test whether this database can support our access pattern.”
- “Create a POC for this integration.”
- “Run a spike to determine whether this migration is feasible.”

**Typical activities**

1. Identify the uncertainty or hypothesis.
2. Define bounded success, failure, and stop criteria.
3. Establish an isolated experiment scope.
4. Select only necessary capabilities and permissions.
5. Run the experiment.
6. Record setup, measurements, observations, and failures.
7. Compare observations with the criteria.
8. Mark artifacts with explicit maturity.
9. Recommend proceed, revise, stop, or perform further research.

**Common completion claims**

- The stated hypothesis was tested or limitations are explicit.
- Results and method are reproducible where feasible.
- Negative and inconclusive results are preserved.
- Production readiness is not implied.

**Successful negative result**

A POC may be `completed` at `experimental` maturity when it demonstrates that the proposed approach does not satisfy the defined criteria.

### 14.8 Run a benchmark or performance optimization

**Investigation or benchmark**

1. Define the metric and workload.
2. Record environment and input identity.
3. Establish repeatable measurement.
4. Run sufficient observations for the stated criteria.
5. Record raw results and variability.
6. Report limitations and validity boundaries.

**Optimization**

1. Establish the baseline.
2. Identify a plausible bottleneck using evidence.
3. Define behavioral invariants.
4. Implement a bounded optimization.
5. Repeat comparable measurements.
6. Run relevant behavior and regression checks.
7. Report both performance and correctness evidence.

A benchmark alone does not prove behavioral correctness, and passing tests alone do not prove performance improvement.

### 14.9 Develop a new feature or expand an existing feature

**Typical activities**

1. Understand the problem and required observable outcomes.
2. Inspect existing behavior, architecture, and affected components.
3. Identify acceptance ambiguity that materially affects implementation.
4. Produce design detail only where justified by scope and risk.
5. Establish the implementation and verification plan.
6. Implement incrementally using appropriate behavioral testing.
7. Preserve existing contracts or assess intended contract changes.
8. Run relevant behavior, integration, regression, and security checks.
9. Review the resulting change.
10. Prepare delivery artifacts when requested.
11. Report merge, release, and deployment actions separately.

**Common completion claims**

- Requested behavior is implemented within agreed scope.
- Acceptance-oriented evidence applies to the resulting change.
- Existing behavior and consumers are assessed appropriately.
- Required project standards are followed or deviations are disclosed.
- Delivery actions not performed are explicit.

**Adaptive discipline**

- Acceptance-driven TDD may be appropriate for new behavior.
- Existing feature expansion should build on current tests and contracts.
- A small feature need not produce a full product brief or architecture document.
- A high-risk cross-repository feature may require coordinated design and phased verification.

**Maturity**

A feature may complete at production-candidate maturity without being deployed. Production maturity requires authoritative delivery evidence.

### 14.10 Continue existing work

**Typical activities**

1. Load the referenced work record if one exists.
2. Inspect the current branch, diff, implementation, tests, and artifacts.
3. Reconstruct the previous objective and constraints.
4. Identify completed, partial, failed, and abandoned activities.
5. Reassess evidence freshness.
6. Preserve unrelated and uncertain developer changes.
7. Create a new plan revision for remaining work.
8. Continue with the smallest safe next task.

**Common completion claims**

- Current repository state was reconciled with prior records.
- Existing work was not discarded.
- Previous evidence was not reused blindly.
- Repeated consequential side effects were avoided.

A continuation recipe is an adoption pattern, not a reason to initialize a new feature automatically.

### 14.11 Upgrade dependencies or migrate a framework

**Typical activities**

1. Establish current versions, consumers, and compatibility constraints.
2. Inspect release and migration information with provenance.
3. Identify required code, generated-contract, and tooling changes.
4. Establish relevant baseline checks.
5. Apply incremental changes.
6. Resolve compatibility failures without weakening tests or controls.
7. Run regression and consumer checks.
8. Record remaining version or runtime limitations.

Database and production migrations additionally require sequencing, data-safety, and rollback analysis appropriate to risk.

### 14.12 Improve tests

**Typical activities**

1. Identify the test-quality objective: reliability, coverage, correctness, or maintainability.
2. Establish current failures and flaky behavior.
3. Determine whether tests accurately exercise intended behavior.
4. Make bounded test or test-infrastructure changes.
5. Verify that tests still detect relevant regressions where feasible.
6. Report repeated or nondeterministic results honestly.

Deleting or weakening a test merely to obtain a passing suite is not evidence of improved test quality.

### 14.13 Create or synchronize documentation

**Typical activities**

1. Identify the audience and requested documentation scope.
2. Derive factual content from current source and authoritative artifacts.
3. Distinguish actual, proposed, and historical behavior.
4. Produce bounded documentation changes.
5. Validate links, examples, commands, and source references where applicable.
6. Report operational steps that could not be tested.

Documentation-only work should not trigger feature acceptance or production implementation stages.

### 14.14 Review code, architecture, or a pull request

**Default behavior**

Analysis only.

**Typical activities**

1. Establish the review objective, revision, diff, and relevant requirements.
2. Inspect surrounding code and tests needed to evaluate correctness.
3. Incorporate CI evidence only when it applies to the reviewed revision.
4. Identify correctness, compatibility, security, maintainability, and test concerns within scope.
5. Order findings by importance.
6. Provide source evidence and uncertainty.
7. Report residual review limitations.

**Common completion claims**

- Findings apply to the reviewed revision.
- Material findings are supported by evidence.
- “No findings” is scoped and does not assert defect absence.
- No fixes were made unless separately requested.

“Review and fix confirmed issues” composes review with a conditional defect-repair recipe.

### 14.15 Prepare a change or release

**Change preparation**

- Establish a coherent diff.
- Review scope and test evidence.
- Produce a summary and pull-request artifact where requested.
- Do not imply merge or publication.

**Release preparation**

- Identify exact source and artifact versions.
- Establish build, provenance, compatibility, and readiness evidence.
- Record unresolved release gates.
- Do not publish without the separately authorized release action.

**Release or deployment**

- Resolve exact artifact and target.
- Revalidate policy and approval.
- Use the designated release or deployment authority.
- Record observed external effects.
- Handle timeouts as uncertain until actual state is established.

A generic execution recipe must not bypass the designated release authority.

### 14.16 Respond to a production incident

**Typical activities**

1. Establish symptoms, severity, scope, and timeline.
2. Gather permitted logs, metrics, configuration, and deployment evidence.
3. Identify plausible causes and affected components.
4. Separate observation from containment authority.
5. Propose or execute specifically authorized containment.
6. Verify service recovery using operational evidence.
7. Record uncertain external effects.
8. Preserve evidence for root-cause analysis.
9. Create follow-up work for prevention and learning.

**Process priorities**

- Safe restoration.
- Minimal necessary risk.
- Clear authorization.
- Accurate timeline and evidence.
- No feature-development ceremony during urgent response.

A postmortem or preventive implementation should be linked follow-up work unless explicitly included in current scope.

### 14.17 Capture learning and improve process

**Typical activities**

1. Gather observations, decisions, outcomes, and disconfirming evidence.
2. Distinguish task-specific facts from reusable lessons.
3. Identify process or tooling improvement hypotheses.
4. Propose memory records or practice changes.
5. Obtain required review before guidance becomes authoritative.
6. Evaluate later effectiveness where possible.

Memory capture does not modify policy automatically.

## 15. Recipe composition

### 15.1 Composition example

Request:

> “Investigate the slow queries, determine whether an architectural change is justified, run a small experiment if necessary, and implement the safest verified improvement.”

A possible adaptive graph is:

```text
Adopt existing work
        |
        v
Investigate performance
        |
        +-----------------------------+
        |                             |
        v                             v
Sufficient evidence           Material uncertainty remains
        |                             |
        v                             v
Assess architecture             Bounded experiment
        |                             |
        +--------------+--------------+
                       |
                       v
              Select justified approach
                       |
                       v
               Material decision?
                 /           \
               Yes            No
               |               |
               v               v
        Developer decision   Bounded implementation
               |               |
               +-------+-------+
                       |
                       v
          Behavior and performance verification
                       |
                       v
                 Outcome evaluation
```

This graph is illustrative. It must not force an experiment when evidence is already sufficient.

### 15.2 Replanning triggers

- A new repository or consumer is discovered.
- A defect is found during a read-only assessment.
- The requested change affects a public or data contract.
- Baseline checks reveal pre-existing failures.
- A proposed design contains unresolved material trade-offs.
- An experiment disproves the preferred approach.
- A selected capability becomes unavailable.
- Verification fails or produces inconsistent results.
- Repository state changes materially.
- The developer changes scope or maturity.
- A consequential action requires exact-target approval.

### 15.3 Scope expansion

Replanning may add analysis needed to understand newly discovered facts. It must not silently add implementation or external effects that were not requested.

For example, discovering a security defect during a documentation task should produce a finding and possibly a linked work proposal, not an automatic production patch.

## 16. Cross-repository recipes

Cross-repository work should add only the coordination activities justified by actual dependencies.

### 16.1 Additional activities

1. Discover affected repositories and components.
2. Establish canonical ownership of domain behavior and contracts.
3. Identify producers, consumers, schemas, events, and generated artifacts.
4. Create component workstreams.
5. Define integration and compatibility claims.
6. Sequence dependent changes.
7. Run independent investigations concurrently where safe.
8. Verify component and integration outcomes separately.
9. Produce an aggregate outcome without concealing unresolved components.

### 16.2 Example: order cancellation

A possible plan may include:

- Locate canonical order behavior in the backend.
- Identify API contract changes.
- Discover frontend consumers.
- Discover worker or event behavior.
- Assess database and compatibility implications.
- Implement bounded component changes where authorized.
- Verify API and event consumers.
- Verify integration behavior.
- Prepare separate repository changes.
- Report partial completion if one consumer remains unverified.

The recipe must not assume that every order feature requires all three components. Discovery determines actual scope.

### 16.3 Aggregate completion

If one repository is complete and another required repository is unverified, the aggregate work is partially completed.

No recipe may provide an artificial atomic commit, merge, publication, or deployment guarantee across independent repositories.

## 17. Governance interaction

### 17.1 Guidance, evidence, and authorization

Recipes may define engineering guidance and expected evidence. They must not conflate these with authorization.

| Concern | Example | Authority |
|---|---|---|
| Engineering guidance | Prefer characterization before a risky refactor | Recipe and relevant skills |
| Quality requirement | Production-candidate performance claim needs comparative evidence | Plan and governance |
| Authorization | Deploying to production requires exact-target approval | Policy and approval authority |

### 17.2 Unnecessary gates

A recipe should not require approval for:

- Reading permitted source.
- Explaining code.
- Producing a recommendation.
- Running a safe local read-only analysis.
- Making authorized reversible local changes within scope.

Policy may still restrict particular repositories, credentials, networks, or execution environments.

### 17.3 Material decisions

A recipe may pause for a developer decision when:

- Product requirements conflict.
- Multiple designs have materially different consequences.
- Public contracts must be broken.
- Data-loss or migration trade-offs are involved.
- Scope expands significantly.
- Production readiness is requested for experimental output.
- Policy requires human authorization.

It should not interrupt merely to ask which internal skill or workflow to use.

## 18. Failure and degradation behavior

| Condition | Required recipe behavior |
|---|---|
| Optional analysis provider unavailable | Continue with safe generic inspection and disclose reduced confidence or coverage |
| Existing baseline cannot run | Record the limitation and avoid claiming a clean baseline |
| Reproduction fails | Report attempts and distinguish an unreproduced defect from a nonexistent defect |
| Required tests unavailable | Leave relevant claims unverified; do not claim a verified fix |
| Benchmark environment unstable | Report inconclusive or limited measurements rather than a precise improvement claim |
| Experiment disproves hypothesis | Complete the experiment with a negative result if criteria were satisfied |
| Design reveals material ambiguity | Request a focused decision before consequential implementation |
| Implementation exceeds scope | Stop expansion, preserve work, and replan |
| Verification fails | Record failure, diagnose if in scope, and avoid reporting completion |
| One repository fails | Preserve other useful results and report aggregate partial completion |
| Approval is pending | Continue unrelated safe ready tasks where dependencies permit |
| Execution is interrupted | Reconcile actual state and create a recovery plan without erasing history |
| Consequential side effect is uncertain | Do not retry blindly; establish actual external state |
| Recipe cannot support the request | Report unsupported or degraded work rather than forcing an unsuitable workflow |

## 19. Recipe reporting

Every instantiated recipe should contribute to an inspectable report containing:

- Selected recipe IDs and versions.
- Why they were selected.
- Planning depth.
- Assumptions and explicit constraints.
- Tasks included and materially omitted.
- Existing artifacts reused.
- Claims and their assessment states.
- Artifacts and repository changes.
- Capability degradation.
- Decisions and approvals.
- Partial or failed component outcomes.
- Actions not performed.
- Recommended continuation.

Developers should receive a concise summary by default, with detailed plan and evidence inspection available on request.

## 20. Compatibility with existing workflows

### 20.1 Adapter strategy

Where repository inspection confirms existing `app`, `feature`, `fix`, `refactor`, and `review` modes:

- Preserve explicit entry points during migration.
- Map them to candidate intents and recipe implementations.
- Wrap existing governed execution where practical.
- Convert outputs into execution results and evidence references.
- Retain Kit-owned work identity and outcome evaluation.
- Avoid having both the adapter and legacy engine write the same universal work projection.

### 20.2 Incremental introduction

1. Audit current workflow behavior and tests.
2. Implement read-only recipes outside the existing feature path.
3. Wrap one existing governed workflow.
4. Compare manual and inferred routing in shadow mode.
5. Introduce adaptive write planning only after preservation and evidence tests pass.
6. Add additional recipes based on demonstrated gaps.
7. Remove duplicate workflow behavior only after migration and rollback criteria are satisfied.

### 20.3 Rollback

Rollback may disable automatic recipe selection, but it must not:

- Fall back to an ungoverned execution path.
- Discard recorded work or artifacts.
- Convert missing evidence into legacy success.
- Reintroduce competing lifecycle writers.

## 21. Recipe governance and versioning

### 21.1 Ownership

The Kit should own canonical recipe contracts and shared recipes. Domain packs may contribute specialized recipe extensions or task knowledge.

A domain recipe must not become a separate governance authority.

### 21.2 Versioning

A recipe version should change when there are material changes to:

- Applicability.
- Task semantics.
- Expected outputs.
- Completion claims.
- Default maturity behavior.
- Compatibility requirements.
- Recovery behavior.

Historical plans must retain the recipe versions used to construct them.

### 21.3 Adding recipes

A new recipe should demonstrate:

- A distinct engineering outcome or starting-state adaptation.
- At least one representative fixture.
- Clear boundaries with existing recipes.
- Proportional claims and artifacts.
- Failure and degradation behavior.
- No duplicate lifecycle or policy authority.

New recipes should not be created merely to mirror a repository name or add another user-facing command.

### 21.4 Deprecation

Deprecation must provide:

- Replacement or migration guidance.
- Treatment of existing plan revisions.
- Continuation behavior for historical work.
- Acceptance fixtures proving compatibility where claimed.

## 22. Initial implementation slices

### Slice R1 — Read-only explanation recipe

Implement:

- `understand.repository` or `understand.explanation`.
- Minimal recipe selection.
- Direct or focused planning depth.
- Source-grounding claims.
- No-change outcome verification.
- Optional-provider degradation.

Prove:

- No feature specification is created.
- No TDD stage is introduced.
- No source modification occurs.
- The result contains source evidence and limitations.
- A simple request does not launch unnecessary agents.

### Slice R2 — Defect repair and existing-work adoption

Implement:

- `investigate.defect`.
- `develop.defect_fix`.
- Composition between them.
- Dirty-worktree preservation.
- Baseline and regression claims.
- Partial outcomes.
- Recovery and replanning.

Prove:

- Existing changes are preserved.
- Pre-existing failures are distinguished.
- Missing tests remain unverified.
- Execution success alone does not complete the work.

### Slice R3 — Improvement and experimentation

Implement:

- `improve.refactoring` or a bounded `improve.architecture`.
- `experiment.poc`.
- Behavior-preservation and comparative evidence where applicable.
- Explicit experimental maturity.

Prove:

- Refactoring does not require an artificial newly failing feature test.
- POC completion does not imply production readiness.
- A negative POC result can be successful.
- Read-only assessment does not automatically become implementation.

### Slice R4 — Existing feature compatibility and review

Implement:

- An adapter to an audited existing feature workflow.
- `review.pull_request`.
- Revision-bound CI evidence.
- Legacy identity and outcome mapping.

Prove:

- Existing explicit entry points remain usable.
- No second lifecycle writer is introduced.
- Review does not automatically modify code.
- Legacy success flags are not blindly promoted to verified completion.

### Slice R5 — Cross-repository composition

Implement:

- One composite scenario spanning multiple repositories and skill packs.
- Component workstreams.
- Contract and integration claims.
- Aggregate partial outcomes.

Prove:

- Affected components are discovered from evidence.
- Independent investigations can run safely.
- A failed or unverified required component prevents aggregate completion.
- Merge, release, and deployment remain separate governed actions.

Only after these slices should the broader recipe catalog be implemented systematically.

## 23. Acceptance scenarios

| Scenario | Required demonstration |
|---|---|
| Explain code | Bounded read-only plan, evidence-backed explanation, and no feature ceremony |
| Investigate only | Diagnosis without an unrequested patch |
| Fix a defect | Existing-work preservation and revision-bound regression evidence |
| Fix without test access | Useful partial result with verification claims left unverified |
| Assess architecture | Current-state findings and recommendations without automatic implementation |
| Implement bounded improvement | Baseline, scoped diff, and behavior or compatibility evidence |
| Run a POC | Hypothesis, bounded experiment, results, and experimental maturity |
| Run a failing POC | Completed negative experiment without production claims |
| Implement a feature | Appropriate acceptance and regression verification through the governed path |
| Continue existing work | Current-state reconciliation and no automatic reset or recreated specification |
| Review a pull request | Revision-bound findings and no automatic repair |
| Review and fix | Conditional implementation limited to confirmed in-scope findings |
| Upgrade dependencies | Compatibility evidence without weakening required tests or controls |
| Prepare a release | Readiness evidence without publication |
| Encounter an approval gate | Unrelated safe work continues where possible |
| Cross-repository change | Component outcomes and accurate aggregate partial completion |
| Incident with uncertain side effect | No blind retry and explicit external-state uncertainty |

Each scenario must verify both the expected process and prohibited unnecessary or unsafe behavior.

## 24. Metrics

| Metric | Purpose |
|---|---|
| Recipe-selection appropriateness | Determine whether selected processes fit the objective and starting state |
| Unnecessary-stage rate | Detect avoidable specifications, designs, approvals, or implementation tasks |
| Required-claim coverage | Determine whether plans include claims needed for trustworthy outcomes |
| Existing-artifact reuse accuracy | Measure safe reuse without stale evidence acceptance |
| Replanning correctness | Determine whether material evidence changes produce appropriate plan revisions |
| Over-orchestration rate | Detect excessive tasks, skills, context, and delegates |
| Verification reliability | Measure whether outcome claims match actual evidence |
| Experimental-maturity accuracy | Detect POCs or prototypes presented as production-ready |
| Continuation preservation rate | Detect discarded or overwritten existing work |
| Cross-repository outcome accuracy | Detect concealed component failures |
| Time to first useful result | Measure whether adaptive planning helps quickly |
| Planning and execution overhead | Compare recipe cost with direct execution and existing workflows |

Metrics should be segmented by task family, risk, planning depth, and repository complexity.

## 25. Acceptance criteria

The recipe architecture is suitable for broader adoption only when executable tests demonstrate that:

1. A recipe can produce a single-task plan for a simple request.
2. No request is forced into feature development merely because that workflow exists.
3. Explicit read-only and no-delivery constraints are preserved.
4. Existing artifacts and work are reused only when their applicability is established.
5. Planning depth adapts to scope, uncertainty, and risk.
6. Optional tasks can be omitted without fabricating evidence.
7. Required claims cannot be silently removed to obtain completion.
8. Verification varies appropriately across explanation, defect repair, refactoring, performance work, experiments, and features.
9. A refactor can use characterization and behavior-preservation evidence without mandatory new-feature TDD.
10. A POC can complete successfully with a negative or inconclusive experimental finding when accurately reported.
11. Experimental completion does not imply production maturity.
12. Investigation can compose with design and implementation without losing work identity.
13. Discovered issues do not automatically expand modification scope.
14. Plans are versioned and previous task and evidence history is preserved.
15. Independent tasks can run concurrently without uncontrolled writes.
16. Unavailable optional capabilities degrade gracefully.
17. Unavailable required verification produces explicit unverified claims.
18. Approval for one task does not unnecessarily block unrelated safe work.
19. Review recipes do not automatically repair findings.
20. Release preparation does not publish or deploy.
21. Incident response does not blindly repeat uncertain external effects.
22. Cross-repository unresolved components produce partial aggregate outcomes.
23. Existing workflow adapters do not create another lifecycle authority.
24. Advertised recipe support is limited to scenarios demonstrated by executable acceptance tests.

## 26. Dependencies on other documents

| Document | Relationship |
|---|---|
| `UNIVERSAL_WORK_ORCHESTRATION.md` | Instantiates, executes, revises, and evaluates recipe-derived plans |
| `WORK_INTENT_TAXONOMY.md` | Supplies intent and starting-point vocabulary for applicability |
| `CAPABILITY_DISCOVERY_AND_ROUTING.md` | Resolves abstract task needs into concrete capabilities |
| `UNIVERSAL_WORK_CONTRACTS.md` | Defines recipe, plan, claim, evidence, and outcome representations |
| `DEVELOPER_CONTEXT_AND_REPOSITORY_CATALOG.md` | Supplies component relationships and starting-state evidence |
| `CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md` | Defines how existing workflow engines and providers participate |
| `GOVERNANCE_AND_AUTONOMY_MODEL.md` | Separates engineering guidance, evidence requirements, and authorization |
| `COMPLETE_DEVELOPER_LIFECYCLE_COVERAGE.md` | Identifies unsupported recipes and lifecycle gaps |
| `ECOSYSTEM_MIGRATION_MAP.md` | Defines adapters and repository-specific migration after audit |
| `IMPLEMENTATION_ROADMAP.md` | Sequences recipe implementation and generalization |
| `ACCEPTANCE_AND_EVALUATION_PLAN.md` | Defines fixtures, negative scenarios, and measurable release gates |

## 27. Open design decisions

The following require repository inspection and vertical-slice experiments:

- Whether initial recipes are code, validated configuration, or a hybrid.
- The minimum declarative condition language.
- Which existing workflow should be wrapped first.
- How completion claims are inherited and specialized during recipe composition.
- Which claims are mandatory for particular maturity and risk profiles.
- How project-specific recipes extend shared recipes without overriding policy.
- When independent review is required or provides measurable benefit.
- Default replanning and delegation budgets.
- How historical recipe versions are retained for continuation.
- Which recipe definitions justify a public portable contract.
- How planning depth is represented in metrics without becoming a developer-selected mode.

These decisions should be resolved through executable scenarios rather than by creating a large upfront recipe framework.

## 28. Summary

Adaptive workflow recipes provide reusable engineering judgment without imposing a universal lifecycle.

They allow the environment to:

- Explain without implementing.
- Investigate without assuming a fix.
- Design without pretending the design is already built.
- Experiment without imposing production-release ceremony.
- Implement with verification suited to the actual behavior and risk.
- Refactor without demanding an artificial failing feature test.
- Continue existing work without starting over.
- Coordinate multiple repositories without concealing partial results.
- Deliver and operate through separately governed consequential actions.

A recipe is successful when it helps produce the appropriate useful outcome with the minimum sufficient process—not when it forces work through the greatest number of stages.

## Inspected baseline (2026-12-21)

Added after inspection of the default branches listed in [Code Baseline](CODE_BASELINE.md) §1. The text above this section was not re-read line by line; where it calls something unimplemented that this section shows on `main`, this section is the current record.

**On `main` today.** Every work kind has one recipe in `WORK_RECIPES` (`packages/core/src/work/recipes.ts:19`, split into `recipes/inquiry-and-change.ts` and `recipes/maintenance-and-operations.ts`): verification profile, maturity, risk ceiling, steps and advisories. The table is reproduced in `docs/architecture/WORK_INTAKE_AND_ROUTING.md` §2. Gates already adapt: the TDD write gate advises outside a cycle (`packages/core/src/tdd/host-gate.ts:80`) and the stop gate blocks only categories that newly fail this session (ADR-0052 decision 8).

**Reconciliation.** The recipes described here should be expressed as edits to `WORK_RECIPES`, not as a second table. Recipe composition across kinds exists only as "later kinds append their distinct steps" (`WorkRouteSchema.recipe`); replanning mid-task does not exist.

**Canonical owner.** Kit.

**Acceptance criteria.**

1. Each recipe in this document names the `WORK_KINDS` entry it changes and the corpus case that exercises it.
2. No recipe for a non-governed kind requires a feature specification, plan or TDD cycle (pinned for AE-01 by assertion A05).
