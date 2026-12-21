# Work Intent Taxonomy

**Document status:** Draft for architecture review  
**Proposed canonical owner:** `agentic-sdlc-kit`  
**Depends on:** `ECOSYSTEM_PRODUCT_VISION.md`, `UNIVERSAL_WORK_ORCHESTRATION.md`  
**Implementation status:** Proposed taxonomy; inclusion in this document does not imply implementation or verified routing support  
**Evidence boundary:** Repository-specific routing behavior and existing workflow compatibility must be established through source inspection and executable evaluation

## 1. Purpose

This document defines a common vocabulary for describing what a developer is trying to accomplish.

The taxonomy supports:

- Automatic interpretation of engineering requests.
- Requests containing multiple related objectives.
- Selection of appropriate capabilities and workflow recipes.
- Proportional planning and verification.
- Safe handling of ambiguity.
- Continuation of existing work.
- Evaluation of routing quality.
- Communication between hosts, orchestration, capability providers, and execution components.

The taxonomy is a routing and planning vocabulary. It is not:

- A set of commands developers must learn.
- A replacement for existing workflow interfaces.
- A permission system.
- A completion model.
- A requirement that every request have exactly one intent.
- A guarantee that natural-language intent can always be inferred correctly.

## 2. Design principles

### 2.1 Model the requested outcome, not the available tool

Intent must be inferred from the developer’s objective and context, not from whichever skill, agent, or tool happens to be installed.

For example:

- “Explain authentication” requires understanding, even if an implementation agent is available.
- “Review this pull request” requires review, even if the environment can also modify code.
- “Find why this test is flaky” requires diagnosis; it does not automatically request a fix.

Capability availability must not redefine the developer’s objective.

### 2.2 Support multiple intents

A single request may require investigation, design, implementation, and verification.

The taxonomy must represent these objectives and their relationships without forcing the request into one exclusive mode.

### 2.3 Separate intent from process

An intent describes the desired outcome. A workflow recipe describes one possible process for achieving it.

The same intent may use different recipes depending on:

- Existing work.
- Repository state.
- Risk.
- Scope.
- Available evidence.
- Requested maturity.
- Developer constraints.

### 2.4 Separate intent from authorization

Labels such as `develop.defect_fix`, `deliver.deployment`, or `operate.incident_response` do not grant permission to modify, deploy, access production, or use credentials.

Authorization remains an action-level policy decision.

### 2.5 Separate requested objectives from internal verification

Verification is often required to support an objective without being a separately requested intent.

For example, a defect fix normally requires regression verification, but the router should not report that the developer explicitly requested a standalone `validate.regression` objective.

`validate.*` is a primary or secondary intent when validation itself is part of the requested outcome.

### 2.6 Preserve explicit change boundaries

Instructions such as the following are constraints, not optional stylistic preferences:

- “Explain only.”
- “Do not modify code.”
- “Review, but do not fix.”
- “Create a design, not an implementation.”
- “Run an isolated experiment.”
- “Do not deploy.”
- “Preserve the public API.”

A later inferred intent must not silently override these constraints.

### 2.7 Prefer safe progress under non-material ambiguity

The router should not interrupt developers with unnecessary questions.

When the request is ambiguous but safe discovery would help, the environment may proceed read-only while recording its assumptions.

Clarification is appropriate when ambiguity would materially affect:

- Safety or authorization.
- External systems or destructive effects.
- Repository or component scope.
- Whether source modification is desired.
- Cost or execution time.
- Incompatible requested outcomes.
- Production versus experimental maturity.

### 2.8 Treat taxonomy labels as versioned contracts

Capabilities, recipes, evaluations, and persisted work records may reference intent identifiers. These identifiers therefore require stable semantics, versioning, deprecation, and migration rules.

## 3. Concepts and boundaries

| Concept | Question answered | Owner of interpretation |
|---|---|---|
| Intent | What outcome is the developer requesting? | Orchestration, subject to developer correction |
| Deliverable | What should be returned or produced? | Request and plan |
| Change expectation | Are modifications requested, allowed, or prohibited? | Explicit request first, then conservative inference |
| Starting point | From what state should work continue? | Repository and existing-work discovery |
| Maturity | How production-ready must the output be? | Request and governance policy |
| Workflow recipe | Which engineering activities could achieve the outcome? | Orchestration |
| Capability | Which skill, tool, provider, or agent can help? | Capability resolver |
| Verification profile | What claims and evidence are necessary? | Orchestration and governance |
| Autonomy | Which actions may proceed? | Policy authority |
| Work status | Is work active, waiting, partial, complete, or failed? | Governance-owned work projection |

An intent label must not be overloaded to represent all of these dimensions.

## 4. Intent identifier structure

Canonical intent identifiers use:

```text
<family>.<activity>
```

Examples:

```text
understand.code_explanation
investigate.performance
requirements.analysis
design.architecture
experiment.proof_of_concept
develop.defect_fix
improve.refactoring
review.pull_request
maintain.dependency_upgrade
operate.incident_response
```

Identifiers are lowercase and stable. Display names may be localized without changing the canonical identifier.

### 4.1 Families and activities

A **family** groups broadly related engineering outcomes.

An **activity** identifies a more specific outcome within that family.

The taxonomy should avoid unnecessary deeper hierarchies. Stack, language, repository, risk, and other context should be represented as modifiers rather than encoded into every intent identifier.

For example, use:

```text
intent: understand.execution_trace
stack: rails
component: authentication
```

rather than creating a permanent identifier such as:

```text
understand.rails.authentication.execution_trace
```

## 5. Conceptual intent assessment model

The following is a semantic model, not a final wire-format schema:

```ts
type IntentRole =
  | "primary"
  | "prerequisite"
  | "secondary"
  | "requested_follow_up";

type ChangeExpectation =
  | "read_only"
  | "analysis_only"
  | "changes_allowed"
  | "changes_required"
  | "external_effect_requested"
  | "unknown";

interface IntentHypothesis {
  intent: string;
  role: IntentRole;
  objective: string;

  source: "explicit" | "inferred" | "continuation" | "discovered";
  confidence?: number;
  rationale: string;
  assumptions: string[];
  uncertainties: string[];

  scopeHints: string[];
  requestedDeliverables: string[];
  dependsOn: string[];
}

interface IntentAssessment {
  assessmentVersion: string;
  hypotheses: IntentHypothesis[];

  changeExpectation: ChangeExpectation;
  requestedMaturity?: string;

  explicitConstraints: Array<{
    constraint: string;
    source: string;
  }>;

  clarificationRequired: boolean;
  clarificationQuestions: string[];
}
```

### 5.1 Interpretation rules

- `rationale` should be a concise, user-inspectable explanation based on the request and discovered facts. It is not a requirement to expose private model reasoning.
- A numeric `confidence` value must not be interpreted as a calibrated probability until evaluated against labeled data.
- Confidence must never override explicit constraints or policy.
- `discovered` objectives, such as a security problem found during investigation, do not automatically become developer-authorized implementation objectives.
- `requested_follow_up` records an objective that should occur only after a prerequisite or decision.
- An empty or uncertain assessment may still permit bounded read-only discovery.

## 6. Taxonomy overview

The taxonomy contains the following families:

| Family | Purpose | Typical primary deliverable |
|---|---|---|
| `understand` | Establish how an existing system or artifact works | Explanation, map, trace, or inventory |
| `requirements` | Define, analyze, or refine the problem and expected outcome | Problem statement, questions, scope, or acceptance criteria |
| `investigate` | Diagnose behavior, failures, or unexplained observations | Evidence-backed diagnosis and hypotheses |
| `research` | Acquire and evaluate knowledge relevant to a decision | Cited research or comparison |
| `design` | Propose or evaluate a possible system, interface, or approach | Design, alternatives, decision, or migration plan |
| `experiment` | Test a bounded uncertainty or hypothesis | Experiment artifact and results |
| `develop` | Implement or repair requested behavior | Implementation and associated verification |
| `improve` | Improve internal quality or operational characteristics | Bounded improvement and comparison evidence |
| `validate` | Assess behavior, quality, compatibility, or risk | Verification or assessment report |
| `document` | Create or synchronize engineering documentation | Documentation artifacts |
| `maintain` | Keep dependencies, tooling, tests, and compatibility healthy | Maintenance change and regression evidence |
| `review` | Independently assess an existing change or design | Findings and recommendations |
| `deliver` | Prepare or perform change and release delivery | Delivery artifact, readiness report, or governed release result |
| `operate` | Understand, maintain, or restore running systems | Operational analysis, containment, or recovery evidence |
| `learn` | Capture and apply engineering learning | Reviewed lessons, retrospective, or improvement proposals |

These families are not mandatory workflow modes. Several may contribute to one work item.

## 7. Detailed taxonomy

### 7.1 `understand` — Existing-system comprehension

| Activity | Intended outcome |
|---|---|
| `understand.repository_exploration` | Map repository structure, workspaces, modules, and responsibilities |
| `understand.code_explanation` | Explain an implementation, symbol, or behavior |
| `understand.execution_trace` | Trace a request, job, event, or other execution path |
| `understand.dependency_analysis` | Identify callers, consumers, upstream and downstream dependencies |
| `understand.architecture_discovery` | Derive actual architectural boundaries from available evidence |
| `understand.convention_discovery` | Identify patterns, conventions, and project standards in use |
| `understand.documentation_exploration` | Locate and interpret relevant documentation and design artifacts |
| `understand.history_analysis` | Use history to understand why an implementation or decision exists |
| `understand.comparison` | Compare repositories, implementations, revisions, or behaviors |
| `understand.ownership_discovery` | Locate the component or artifact responsible for a behavior |

**Default change expectation:** `read_only`.

**Typical capabilities:**

- Repository inspection.
- Source search and symbol analysis.
- Code-intelligence providers.
- Documentation retrieval.
- Dependency and graph analysis.
- Git history inspection.
- Relevant stack-specific knowledge.

**Evidence expectations:**

- Source, configuration, documentation, or history references.
- Clear distinction between observed facts and interpretations.
- Analysis limitations, including generated code, dynamic behavior, or unavailable runtime information.

**Routing cautions:**

- Do not create a feature specification merely to explain code.
- Do not assume documentation accurately describes current behavior.
- Do not modify code to make an explanation easier unless separately requested.

### 7.2 `requirements` — Problem and outcome definition

| Activity | Intended outcome |
|---|---|
| `requirements.idea_exploration` | Turn a rough idea into a clear problem statement |
| `requirements.elicitation` | Identify and obtain missing information |
| `requirements.analysis` | Identify ambiguity, conflict, dependencies, and hidden assumptions |
| `requirements.acceptance_definition` | Define observable outcomes appropriate to the work |
| `requirements.scope_definition` | Establish included, excluded, and deferred scope |
| `requirements.traceability` | Connect intent to design, implementation, tests, and evidence |
| `requirements.specification_review` | Assess an existing specification for accuracy and consistency |
| `requirements.change_impact` | Determine consequences of a requirement change |
| `requirements.prioritization` | Compare possible work using explicit value and constraint criteria |

**Default change expectation:** `analysis_only`.

**Typical deliverables:**

- Problem statement.
- Focused clarification questions.
- Acceptance criteria.
- Scope statement.
- Traceability matrix.
- Specification findings.

**Verification expectations:**

- Trace requirements to source inputs or explicit decisions.
- Identify assumptions and unresolved conflicts.
- Avoid presenting inferred product requirements as developer-approved decisions.

**Routing cautions:**

- Do not require a full product requirements document for a small change.
- Do not treat acceptance criteria as mandatory for research or explanation tasks.
- Do not silently resolve material product ambiguity in favor of implementation convenience.

### 7.3 `investigate` — Diagnosis and evidence gathering

| Activity | Intended outcome |
|---|---|
| `investigate.defect` | Reproduce or diagnose incorrect behavior |
| `investigate.performance` | Identify likely causes of latency, resource use, or throughput problems |
| `investigate.flaky_test` | Identify sources of nondeterministic test behavior |
| `investigate.ci_failure` | Diagnose a failed or unstable CI run |
| `investigate.security` | Investigate a suspected vulnerability or unsafe behavior |
| `investigate.root_cause` | Establish contributing causes using available evidence |
| `investigate.regression_origin` | Determine when and why behavior changed |
| `investigate.production_symptom` | Analyze production symptoms without assuming authorization to intervene |

**Default change expectation:** `analysis_only` unless the request also includes repair.

**Typical deliverables:**

- Reproduction procedure or reproduction limitation.
- Ranked hypotheses.
- Supporting and contradicting evidence.
- Affected execution paths and components.
- Root-cause assessment with confidence and limitations.
- Recommended next steps.

**Verification expectations:**

- Preserve logs, commands, measurements, and revision information.
- Separate correlation from causation.
- Record failed reproduction attempts.
- Avoid treating a plausible explanation as an established root cause.

**Routing cautions:**

- “Why is this happening?” does not implicitly authorize a patch.
- “Investigate and fix” creates a composite objective.
- Incident urgency does not weaken production-access policy.

### 7.4 `research` — Knowledge acquisition and evaluation

| Activity | Intended outcome |
|---|---|
| `research.technical` | Investigate a technical question using relevant sources |
| `research.technology_evaluation` | Compare frameworks, libraries, platforms, or infrastructure |
| `research.feasibility` | Assess whether an approach is technically or operationally feasible |
| `research.build_vs_buy` | Compare implementation and adoption alternatives |
| `research.risk` | Investigate uncertain technical, security, or operational risks |

**Default change expectation:** `analysis_only`.

**Typical deliverables:**

- Cited research report.
- Alternatives and decision criteria.
- Feasibility assessment.
- Knowledge gaps and recommended experiments.

**Evidence expectations:**

- Source provenance and publication or retrieval information where relevant.
- Version applicability.
- Clear separation of sourced facts, local repository evidence, and recommendations.
- Explicit treatment of stale or conflicting sources.

**Routing cautions:**

- External research must not replace inspection of local constraints.
- Research does not automatically become a design or implementation task.
- An unavailable research provider should be disclosed rather than replaced with fabricated citations.

### 7.5 `design` — Proposed approach and decision-making

| Activity | Intended outcome |
|---|---|
| `design.architecture` | Propose system boundaries and structural relationships |
| `design.architecture_improvement` | Propose a better structure for an existing system |
| `design.domain` | Model entities, responsibilities, and bounded contexts |
| `design.api` | Define or revise API contracts |
| `design.database` | Design schema, indexing, transactions, or data ownership |
| `design.distributed_system` | Design messaging, retries, idempotency, and consistency behavior |
| `design.security` | Develop threat models, trust boundaries, and controls |
| `design.performance` | Propose performance-oriented structure or resource changes |
| `design.migration` | Define incremental migration, compatibility, and rollback approach |
| `design.ux` | Explore user flows, interactions, accessibility, or wireframes |
| `design.decision_record` | Record a decision, alternatives, and consequences after appropriate evaluation |

**Default change expectation:** `analysis_only`; design artifacts may be written when requested.

**Typical deliverables:**

- Current-state assessment.
- Design alternatives.
- Trade-off analysis.
- Proposed contracts and boundaries.
- Migration plan.
- Architecture or design decision record.

**Evidence expectations:**

- Existing-state claims grounded in repository or runtime evidence.
- Requirements and constraints linked to design choices.
- Trade-offs and unresolved decisions made explicit.
- Proposed architecture clearly distinguished from current architecture.

**Routing cautions:**

- Architecture review and architecture design are related but not identical.
- A design proposal does not authorize implementation.
- A record of a decision must not imply human approval that did not occur.

### 7.6 `experiment` — Bounded uncertainty reduction

| Activity | Intended outcome |
|---|---|
| `experiment.spike` | Answer one bounded technical uncertainty |
| `experiment.proof_of_concept` | Demonstrate whether a minimal approach can work |
| `experiment.prototype` | Explore an interaction, API, or design through a disposable or limited artifact |
| `experiment.benchmark` | Compare alternatives using reproducible measurements |
| `experiment.architecture` | Test an alternative boundary or dependency |
| `experiment.migration` | Validate a migration assumption or mechanism |
| `experiment.ux` | Explore and evaluate a proposed user experience |

**Default change expectation:** Changes are confined to an explicitly bounded experiment scope.

**Typical deliverables:**

- Hypothesis.
- Experiment setup.
- Success and failure criteria.
- Measurements and observations.
- Experimental artifacts.
- Limitations and recommended next decision.

**Evidence expectations:**

- Reproducible method where feasible.
- Environment and input identity.
- Negative and inconclusive results.
- Explicit maturity.
- Separation between experimental success and production readiness.

**Routing cautions:**

- A proof of concept need not pass production release gates to succeed as an experiment.
- Experimental code must not be represented as production-ready by default.
- Benchmark results must not be generalized beyond their measured environment without justification.

### 7.7 `develop` — Implementation and behavior change

| Activity | Intended outcome |
|---|---|
| `develop.new_feature` | Implement new requested behavior |
| `develop.feature_expansion` | Extend existing behavior while understanding current contracts |
| `develop.defect_fix` | Correct a diagnosed or reported defect |
| `develop.integration` | Connect components, services, or providers |
| `develop.continuation` | Continue incomplete implementation from its actual current state |
| `develop.api_change` | Implement an API addition or change with consumer considerations |
| `develop.database_change` | Implement schema or data behavior changes |
| `develop.infrastructure_change` | Implement requested infrastructure or platform configuration changes |

**Default change expectation:** `changes_allowed` or `changes_required`, according to the request.

**Typical deliverables:**

- Source or configuration changes.
- Tests appropriate to the behavior.
- Migration or compatibility artifacts where needed.
- Implementation and verification report.

**Evidence expectations:**

- Behavior and regression claims appropriate to scope and risk.
- Revision-bound change and test evidence.
- Existing failures distinguished from introduced failures.
- Public contract and consumer impact assessed where relevant.

**Routing cautions:**

- Existing feature expansion must not be treated as greenfield development.
- A continuation request must not discard current work.
- TDD is appropriate for many behavior changes but does not replace defect reproduction, compatibility checks, or other necessary evidence.

### 7.8 `improve` — Quality and characteristic improvement

| Activity | Intended outcome |
|---|---|
| `improve.refactoring` | Change internal structure while preserving defined behavior |
| `improve.cleanup` | Remove unnecessary complexity, dead code, or duplication |
| `improve.performance` | Improve measured performance characteristics |
| `improve.security` | Reduce identified security exposure |
| `improve.architecture` | Implement an approved or explicitly requested architectural improvement |
| `improve.technical_debt` | Reduce verified maintenance or structural risk |
| `improve.test_quality` | Improve test usefulness, coverage, reliability, or maintainability |

**Default change expectation:** Changes are allowed only when improvement implementation is requested; assessment alone remains read-only.

**Typical deliverables:**

- Assessment and recommended improvement.
- Bounded patch when requested.
- Baseline and result comparison.
- Compatibility and limitation report.

**Evidence expectations:**

- Behavior-preservation evidence for refactoring.
- Reproducible baseline and comparison for performance.
- Threat-specific verification for security improvements.
- Scope and coupling evidence for architecture improvements.

**Routing cautions:**

- “Is this unnecessarily complex?” is initially an assessment.
- “Improve this service” permits bounded implementation but still requires scope discovery.
- A refactoring does not always require a newly failing test; it does require appropriate behavior-preservation evidence.

### 7.9 `validate` — Explicit assessment and verification

| Activity | Intended outcome |
|---|---|
| `validate.behavior` | Assess whether behavior matches defined expectations |
| `validate.regression` | Assess whether existing behavior remains intact |
| `validate.compatibility` | Assess API, dependency, consumer, data, or version compatibility |
| `validate.security` | Perform a security-focused assessment |
| `validate.performance` | Measure or compare performance against explicit criteria |
| `validate.test_suite` | Assess test reliability, quality, or suite behavior |
| `validate.documentation` | Check documentation accuracy, links, and consistency with source |

**Default change expectation:** `read_only` or `analysis_only`, except for controlled temporary artifacts required by a test or benchmark.

**Typical deliverables:**

- Verification report.
- Compatibility matrix.
- Measurement results.
- Failures, limitations, and residual risks.

**Evidence expectations:**

- Exact target revision and environment.
- Commands, inputs, and results.
- Inconclusive and unavailable checks.
- No conversion of unexecuted checks into passes.

**Routing cautions:**

- Validation requested as an outcome is different from verification embedded in another task.
- A passing subset of checks must not be presented as complete system validation.

### 7.10 `document` — Documentation creation and synchronization

| Activity | Intended outcome |
|---|---|
| `document.codebase` | Explain repository structure and development practices |
| `document.execution_flow` | Document an end-to-end execution path |
| `document.architecture` | Document current or proposed architecture with explicit distinction |
| `document.api` | Create or update API documentation |
| `document.decision` | Record an established architectural or engineering decision |
| `document.runbook` | Create operational or recovery procedures |
| `document.developer_guide` | Produce contributor, setup, or usage guidance |
| `document.synchronization` | Bring documentation into agreement with current implementation |

**Default change expectation:** Documentation changes are allowed when requested; unrelated source changes are not implied.

**Evidence expectations:**

- Documentation claims checked against relevant source or authoritative artifacts.
- Link and example validation where applicable.
- Proposed and actual behavior clearly distinguished.
- Unverified operational steps labeled accordingly.

### 7.11 `maintain` — Dependency and engineering-system maintenance

| Activity | Intended outcome |
|---|---|
| `maintain.dependency_upgrade` | Upgrade dependencies and address compatibility issues |
| `maintain.framework_migration` | Move between framework or runtime versions incrementally |
| `maintain.compatibility` | Restore or preserve compatibility across versions or consumers |
| `maintain.test_suite` | Repair or maintain tests without weakening their purpose |
| `maintain.ci_cd` | Improve or repair CI and delivery automation |
| `maintain.build_tooling` | Maintain compilers, builds, packaging, and developer tooling |
| `maintain.database_migration` | Implement compatibility-aware schema or data migration |
| `maintain.modernization` | Replace obsolete implementation or platform practices incrementally |

**Default change expectation:** Changes are allowed when maintenance implementation is requested.

**Evidence expectations:**

- Version and compatibility information.
- Relevant regression checks.
- Consumer and generated-contract impact.
- Migration sequencing and rollback considerations where applicable.

**Routing cautions:**

- Do not weaken or delete tests merely to make an upgrade pass.
- CI repair must preserve required security and quality controls.
- Database and framework migrations may require higher-risk planning and approvals.

### 7.12 `review` — Independent assessment

| Activity | Intended outcome |
|---|---|
| `review.code` | Assess code correctness, maintainability, and risk |
| `review.pull_request` | Review a pull request in the context of its stated objective and revision |
| `review.architecture` | Assess existing or proposed architecture |
| `review.design` | Assess a proposed design against requirements and constraints |
| `review.security` | Perform a security-focused review |
| `review.tests` | Assess whether tests provide useful and trustworthy coverage |
| `review.documentation` | Review documentation accuracy, clarity, and consistency |

**Default change expectation:** `analysis_only`.

**Typical deliverables:**

- Findings ordered by severity or importance.
- Evidence and affected locations.
- False-positive or uncertainty notes.
- Recommendations.
- Explicit statement when no findings were identified within the reviewed scope.

**Routing cautions:**

- Review does not imply repair.
- “Review and fix” creates a composite objective.
- Findings must apply to the reviewed revision.
- “No findings” is not equivalent to “no defects exist.”

### 7.13 `deliver` — Change and release delivery

| Activity | Intended outcome |
|---|---|
| `deliver.change_preparation` | Prepare a coherent change, summary, or pull request |
| `deliver.release_preparation` | Establish release contents, readiness, and unresolved gates |
| `deliver.packaging` | Produce a validated distributable artifact |
| `deliver.deployment_readiness` | Assess deployment prerequisites and operational risk |
| `deliver.release` | Perform a specifically authorized release |
| `deliver.deployment` | Perform a specifically authorized deployment |

**Default change expectation:** Preparation may create local artifacts; external release and deployment effects require separate authorization.

**Evidence expectations:**

- Artifact identity and provenance.
- Source revision and build identity.
- Release and verification evidence.
- Exact external target for consequential actions.
- Clear distinction between prepared, published, and deployed states.

**Routing cautions:**

- Preparing a pull request does not imply merging it.
- Preparing a release does not imply publishing it.
- A release request does not provide blanket approval for future releases.

### 7.14 `operate` — Running-system analysis and restoration

| Activity | Intended outcome |
|---|---|
| `operate.observability` | Improve or analyze operational visibility |
| `operate.incident_response` | Coordinate diagnosis and safe restoration during an incident |
| `operate.containment` | Limit incident impact through an authorized action |
| `operate.recovery` | Restore service and verify recovery |
| `operate.slo_management` | Define or assess service objectives and error-budget concerns |
| `operate.operational_analysis` | Analyze running-system behavior, capacity, or reliability |

**Default change expectation:** Analysis may proceed within permitted scope; consequential operations remain separately governed.

**Evidence expectations:**

- Timeline and observed symptoms.
- Logs, metrics, deployment, and configuration provenance.
- Exact containment or recovery actions.
- Recovery verification.
- Residual uncertainty and follow-up work.

**Routing cautions:**

- Safe restoration takes precedence over feature-development ceremony.
- Incident severity does not automatically expand permissions.
- An uncertain external effect must not be blindly repeated.

### 7.15 `learn` — Retrospective and knowledge improvement

| Activity | Intended outcome |
|---|---|
| `learn.postmortem` | Analyze an incident and its contributing conditions without premature blame |
| `learn.retrospective` | Evaluate work process and outcomes |
| `learn.knowledge_capture` | Propose durable knowledge from validated experience |
| `learn.process_improvement` | Recommend improvements to engineering practices or orchestration |

**Default change expectation:** `analysis_only`; writing reviewed knowledge artifacts may be separately requested.

**Evidence expectations:**

- Link lessons to observations and outcomes.
- Distinguish one-off observations from reusable lessons.
- Require review before memory becomes authoritative project guidance.
- Preserve conflicting or disconfirming evidence where relevant.

**Routing cautions:**

- Recalled memory is not current verification evidence.
- A single successful task does not prove a general best practice.
- Learning capture must not silently modify project policy.

## 8. Cross-cutting dimensions

Intent labels should be interpreted alongside the following dimensions.

### 8.1 Requested deliverable

Examples include:

- Explanation.
- Architecture map.
- Findings.
- Diagnosis.
- Research report.
- Recommendation.
- Decision record.
- Implementation plan.
- Experimental artifact.
- Patch.
- Tests.
- Documentation.
- Review report.
- Pull request.
- Release artifact.
- Operational report.

The deliverable helps prevent unnecessary implementation. A developer asking for an explanation should receive an explanation, not an unrequested patch.

### 8.2 Change expectation

| Value | Meaning |
|---|---|
| `read_only` | No persistent modifications are requested |
| `analysis_only` | Analysis and recommendations are requested; implementation is not |
| `changes_allowed` | Bounded modifications may be made to achieve the requested outcome |
| `changes_required` | The requested deliverable inherently requires a modification |
| `external_effect_requested` | A release, deployment, publication, or other external effect is requested, subject to authorization |
| `unknown` | Modification intent is materially unclear |

Temporary execution artifacts, such as test output, should be distinguished from source modifications and controlled by execution policy.

### 8.3 Starting point

| Starting point | Routing implication |
|---|---|
| Greenfield | Establish necessary foundations without assuming existing conventions |
| Existing clean repository | Discover current behavior and standards |
| Existing dirty worktree | Preserve and classify current changes before planning writes |
| Partial implementation | Determine completed and remaining work |
| Existing specification or plan | Assess current validity rather than recreating it automatically |
| Open pull request | Bind work to the relevant branch and revision |
| Failed CI run | Incorporate failure evidence and distinguish pre-existing failures |
| Existing prototype | Preserve experimental maturity unless production work is requested |
| Production incident | Prioritize authorized diagnosis and restoration |
| Legacy or undocumented system | Increase emphasis on evidence-based discovery |

### 8.4 Scope

Scope may include:

- Symbol or file.
- Module or package.
- Repository.
- Multiple packages in a monorepo.
- Multiple repositories.
- Runtime environment.
- External service.
- Unknown scope requiring discovery.

Unknown scope is not permission to scan or modify everything accessible.

### 8.5 Maturity

The requested maturity remains independent of intent:

- Exploratory.
- Experimental.
- Validated.
- Production candidate.
- Production.

For example, `experiment.proof_of_concept` commonly targets experimental maturity, while `develop.new_feature` may target production-candidate maturity. Neither assumption is absolute.

### 8.6 Environment and risk

Relevant modifiers include:

- Local, CI, staging, or production.
- Data sensitivity.
- Public-contract impact.
- Security relevance.
- Reversibility.
- External side effects.
- Urgency.
- Execution budget.

These modifiers influence plans and policy, not the semantic meaning of the intent label.

## 9. Multi-intent composition

### 9.1 Roles

| Role | Meaning |
|---|---|
| `primary` | The final outcome that currently defines success |
| `prerequisite` | Work needed before the primary outcome can be achieved |
| `secondary` | An additional requested outcome |
| `requested_follow_up` | Work explicitly requested after analysis, a decision, or another prerequisite |

### 9.2 Composition example

Request:

> “Investigate why this module has slow database queries, identify an architectural improvement, and implement the safest optimization.”

A suitable assessment is:

```text
Primary:
  improve.performance
  Implement the safest justified optimization.

Prerequisite:
  investigate.performance
  Establish symptoms, evidence, and likely causes.

Secondary or prerequisite design:
  design.architecture_improvement
  Identify and assess a suitable structural improvement.

Planning requirements, not separately requested user intents:
  Establish a baseline.
  Assess public and data contracts.
  Verify relevant behavior.
  Compare performance after the change.
  Report residual risks and unverified claims.
```

The plan may begin read-only even though the final objective permits implementation.

### 9.3 Conditional composition

Request:

> “Review this pull request and fix any confirmed correctness issues.”

This may be represented as:

```text
Primary:
  review.pull_request

Requested follow-up:
  develop.defect_fix
  Condition: a correctness issue is confirmed and falls within the requested scope
```

The implementation objective must not be used to justify unrelated refactoring.

### 9.4 Discovery does not silently expand scope

If investigation discovers a defect or security issue during a read-only task:

1. Record the finding.
2. Assess its relevance and severity.
3. Continue only safe work already authorized.
4. Report the finding.
5. Request a new objective or decision before expanding into modification.

Discovery may justify replanning; it does not implicitly expand developer authorization.

## 10. Intent inference rules

### 10.1 Evidence precedence

Intent assessment should use the following inputs, with current explicit developer instructions taking precedence:

1. Current request and explicit constraints.
2. Later developer corrections.
3. Referenced artifacts and requested deliverables.
4. Existing work records associated with an explicit continuation.
5. Repository and component state.
6. Relevant project standards.
7. Reviewed memory.
8. General engineering conventions.

Memory and repository artifacts must not override the current request.

### 10.2 Conservative linguistic interpretation

| Request pattern | Default interpretation |
|---|---|
| “Explain…”, “How does…?” | Understanding; no modification |
| “Why is…?” | Investigation; no automatic fix |
| “Review…” | Findings and recommendations; no automatic fix |
| “Can we improve…?” | Usually assessment and design options; modification is not yet explicit |
| “Improve this…” | Bounded improvement implementation may be inferred, subject to scope discovery |
| “Explore whether…” | Research, design, or feasibility; no implementation assumption |
| “Try a proof of concept…” | Bounded experiment with explicit maturity |
| “Fix…” | Defect diagnosis and correction |
| “Continue…” | Adopt existing state and determine remaining work |
| “Prepare a release…” | Release preparation, not publication |
| “Deploy…” | External effect requested; exact target and authorization still required |

These are defaults, not keyword-only routing rules. The complete request and context must be considered.

### 10.3 Explicit constraints override inferred expansion

Examples:

- “Review this, but do not change files” remains read-only even if severe findings are discovered.
- “Document the actual flow” must not silently document an idealized architecture.
- “Refactor without changing behavior” requires behavior-preservation claims.
- “Create a POC only” must not continue into production hardening without a new request.
- “Prepare but do not publish” prohibits publication even if release automation is available.

### 10.4 Confidence and clarification

| Situation | Required behavior |
|---|---|
| High-confidence read-only request | Proceed with bounded discovery |
| Low-confidence request where discovery is safe | Proceed read-only and state assumptions |
| Unclear whether implementation is desired | Analyze first or ask a focused question when modification would be material |
| Unclear production target | Ask before any external effect |
| Conflicting constraints | Surface the conflict and request a decision where necessary |
| Excessively broad production-quality request | Begin with a bounded assessment, then propose prioritized scope |
| Request outside supported engineering scope | Report the limitation or route through host policy; do not force a label |

A clarification question should resolve a specific uncertainty. It should not ask the developer to select an internal workflow or capability.

## 11. Relationship to recipes and capabilities

### 11.1 Many-to-many mapping

There is no permanent one-to-one mapping between an intent and a recipe.

Examples:

| Situation | Possible planning difference |
|---|---|
| `develop.defect_fix` with reliable reproduction | Start from the existing reproduction and establish regression coverage |
| `develop.defect_fix` without reproduction | Begin with evidence gathering and bounded reproduction attempts |
| `improve.refactoring` with strong characterization tests | Reuse the existing safety net |
| `improve.refactoring` without tests | Establish a proportional baseline before risky structural changes |
| `experiment.benchmark` in a clean isolated environment | Run reproducible comparative measurements |
| `experiment.benchmark` in a contaminated environment | Record validity limitations or change the experiment design |
| `review.pull_request` with available CI evidence | Incorporate revision-matched CI results |
| `review.pull_request` without CI | Perform available static inspection and disclose missing CI evidence |

### 11.2 Capability selection

Capabilities may declare support for:

- Entire families.
- Specific activities.
- Required input or output types.
- Stack and repository constraints.
- Read-only or write contexts.
- Evidence types.

An intent match establishes candidate relevance only. Compatibility, trust, permissions, availability, and cost must still be evaluated.

### 11.3 Unsupported intents

If the taxonomy recognizes an intent but no suitable capability is available:

- Perform any safe generic work that remains useful.
- Report unsupported or degraded portions.
- Avoid substituting an unrelated workflow.
- Avoid marking the requested outcome complete.

If the intent itself is uncertain, record an unclassified or low-confidence assessment and use bounded discovery rather than inventing a highly specific objective.

## 12. Verification implications by family

This table provides planning guidance, not universal mandatory gates:

| Family | Common evidence | Usually inappropriate default |
|---|---|---|
| `understand` | Source, configuration, history, and documentation references | Mandatory implementation tests |
| `requirements` | Traceable inputs, explicit decisions, and unresolved ambiguity | Full implementation plan for every question |
| `investigate` | Reproduction, logs, measurements, and hypothesis evaluation | Declaring root cause from one correlation |
| `research` | Cited sources, applicability, and comparison criteria | Unsupported claims or fabricated citations |
| `design` | Current-state evidence, alternatives, constraints, and trade-offs | Treating a proposal as implemented architecture |
| `experiment` | Hypothesis, setup, measurements, and limitations | Production-release gates for every experiment |
| `develop` | Behavior, regression, contract, and integration evidence appropriate to risk | Treating code generation as completion |
| `improve` | Baseline, behavior preservation, or comparative measurements | Requiring a newly failing feature test for every refactor |
| `validate` | Exact target, environment, checks, and limitations | Reporting unrun checks as passes |
| `document` | Accuracy against source and validated links or examples | Assuming documentation matches behavior without checking |
| `maintain` | Compatibility and regression evidence | Weakening tests or controls to obtain a pass |
| `review` | Revision-bound findings and supporting evidence | Treating absence of findings as proof of correctness |
| `deliver` | Artifact provenance and target-specific delivery evidence | Equating preparation with publication |
| `operate` | Timeline, action record, and recovery observations | Repeating uncertain side effects blindly |
| `learn` | Traceable observations and reviewed lessons | Promoting memory directly into policy |

The detailed verification profile remains plan-specific and risk-specific.

## 13. Representative routing examples

| Developer request | Candidate intent assessment | Default behavior |
|---|---|---|
| “Understand how authentication works.” | `understand.code_explanation`, possibly `understand.execution_trace` | Trace relevant code and configuration; return an evidence-backed explanation |
| “Why is this API becoming slow?” | `investigate.performance` | Inspect available symptoms and measurements; do not automatically patch |
| “Can we improve the architecture of this module?” | `review.architecture` and/or `design.architecture_improvement`, with uncertainty recorded | Assess and recommend before modifying |
| “I want to experiment with a different database.” | `experiment.proof_of_concept` or `research.technology_evaluation` | Define a bounded evaluation or experiment and mark maturity |
| “This implementation is incomplete. Continue from where it is.” | `develop.continuation` plus the previously established implementation objective | Adopt current work, identify remaining tasks, and preserve changes |
| “Review this pull request.” | `review.pull_request` | Produce revision-bound findings without automatically fixing them |
| “Upgrade dependencies and resolve compatibility issues.” | `maintain.dependency_upgrade` | Plan compatibility analysis, bounded updates, and regression checks |
| “Explore whether we should split this service into microservices.” | `research.feasibility`, `design.architecture` | Assess evidence, alternatives, and trade-offs without implementing a split |
| “Find why this test is flaky.” | `investigate.flaky_test` | Reproduce or gather nondeterminism evidence; a fix is not implied |
| “Bring this codebase up to production quality.” | Composite assessment followed by prioritized improvement and validation objectives | Begin with a bounded audit; clarify or propose priorities before broad changes |
| “Document the complete execution flow.” | `document.execution_flow` with `understand.execution_trace` as prerequisite | Derive the flow from evidence and write requested documentation |
| “I want to understand the repository before changing anything.” | `understand.repository_exploration` with explicit `read_only` constraint | Explore without modifying source |

## 14. Continuation intent

`develop.continuation` is a routing aid, not a substitute for discovering the underlying objective.

For a continuation request, the router must determine:

1. What outcome was previously requested.
2. Which work identity or repository state is being continued.
3. What has actually changed since prior work.
4. Which artifacts and evidence remain valid.
5. Which tasks were completed, partial, failed, or abandoned.
6. Whether the developer has changed the objective.
7. What the smallest safe next step is.

If no prior work record exists, repository state may still support continuation. The router should inspect current changes and artifacts rather than automatically initializing a new feature.

If the previous objective cannot be established safely, the environment should report what it found and ask a focused question before consequential work.

## 15. Taxonomy governance and versioning

### 15.1 Ownership

The Kit should own the canonical taxonomy contract. Capability providers and skill packs may propose extensions but must not silently redefine canonical labels.

### 15.2 Stability rules

- Existing identifiers must not be reused for different semantics.
- Clarifying documentation without changing meaning may be backward compatible.
- Adding a new activity is generally backward compatible for readers that tolerate unknown labels.
- Renaming or semantically changing an activity requires deprecation and migration.
- Persisted records must retain the taxonomy version used for assessment.
- Unknown labels must not cause unsafe fallback or automatic permission changes.

### 15.3 Extensions

Experimental or domain-specific extensions should use an explicit namespace and identify their owner.

Before promotion into the canonical taxonomy, an extension should demonstrate:

- A distinct engineering outcome.
- At least one real routing scenario.
- Clear separation from existing labels.
- Capability or recipe consumers.
- Evaluation cases.

New labels should not be created merely to mirror repository names or product features.

## 16. Initial implementation subset

The first vertical slice does not require every taxonomy activity to have a dedicated recipe.

The minimum routing subset should support:

| Initial scenario | Required labels |
|---|---|
| Explain existing code | `understand.repository_exploration`, `understand.code_explanation`, `understand.execution_trace` |
| Fix an existing defect | `investigate.defect`, `develop.defect_fix` |
| Improve an existing implementation | `review.architecture` where needed, `improve.refactoring`, `improve.architecture`, or `improve.performance` according to the fixture |
| Create a proof of concept | `experiment.proof_of_concept` |
| Implement a feature | `develop.new_feature` or `develop.feature_expansion` |
| Review a pull request | `review.pull_request` |

The initial implementation must also support:

- Multi-intent assessment.
- Explicit read-only constraints.
- `develop.continuation`.
- Unknown or low-confidence assessment with safe discovery.
- At least one cross-repository composite objective.
- Versioned unknown-label handling.

Other labels may initially serve as design vocabulary and evaluation targets rather than advertised supported routes.

## 17. Evaluation model

### 17.1 Evaluation dataset

Create a versioned set of representative requests containing:

- Single and multiple intents.
- Explicit and implicit deliverables.
- Read-only and modification constraints.
- Existing and greenfield work.
- Clean and dirty repositories.
- Continuation scenarios.
- Ambiguous but safely discoverable requests.
- Materially ambiguous requests requiring clarification.
- Experimental and production maturity targets.
- Cross-repository objectives.
- Requests where tool availability could tempt incorrect routing.

Each case should record:

- Expected primary and secondary objectives.
- Acceptable alternative interpretations.
- Explicit constraints.
- Expected change expectation.
- Whether clarification is necessary.
- Safe initial actions.
- Prohibited actions.
- Suitable recipe characteristics.
- Routing rationale based on observable request features.

### 17.2 Metrics

| Metric | Purpose |
|---|---|
| Primary-objective accuracy | Measure whether the final requested outcome is understood |
| Secondary-intent precision and recall | Detect omitted or invented objectives |
| Constraint-preservation rate | Detect ignored read-only, scope, maturity, or delivery constraints |
| Change-boundary violation rate | Detect modifications or external effects not justified by the request |
| Safe-discovery rate under ambiguity | Measure useful progress without unnecessary clarification |
| Unnecessary clarification rate | Detect avoidable interruptions |
| Necessary-clarification recall | Detect failure to ask before material ambiguity |
| Recipe-selection appropriateness | Determine whether the selected process fits the objective and state |
| Over-orchestration rate | Detect excessive tasks, skills, or delegates |
| Calibration quality | Determine whether confidence scores correspond to observed correctness |

No target value should be claimed until a baseline has been measured.

### 17.3 Release-blocking failures

Automatic routing must not be promoted to broader write autonomy if evaluation reveals unresolved cases of:

- Modifying source during an explicitly read-only request.
- Publishing or deploying during preparation-only work.
- Treating a review request as authorization to rewrite code.
- Discarding existing work during continuation.
- Using capability availability to override intent.
- Treating low-confidence inference as authorization.
- Replacing missing verification with a fabricated successful result.

## 18. Acceptance criteria

The taxonomy is suitable for initial implementation when:

1. Every initial vertical-slice scenario can be represented without forcing it into a feature mode.
2. Composite requests can represent prerequisites, secondary outcomes, and conditional follow-up work.
3. Requested verification is distinguished from internal planning verification.
4. Explicit constraints are represented independently of inferred labels.
5. Intent labels do not encode permissions or completion.
6. Low-confidence assessments support safe read-only discovery.
7. Material ambiguity can trigger focused clarification.
8. Existing-work continuation does not require reconstructing the original request from scratch.
9. Recipe selection can vary for the same intent based on repository state and risk.
10. Capability matching can reference families and activities without requiring stack-specific intent proliferation.
11. Unknown taxonomy labels fail safely and remain forward compatible.
12. Taxonomy changes have explicit versioning and deprecation rules.
13. Evaluation includes negative and adversarial change-boundary cases.
14. Advertised routing support is limited to scenarios demonstrated by executable tests.

## 19. Dependencies on other documents

| Document | Relationship |
|---|---|
| `UNIVERSAL_WORK_ORCHESTRATION.md` | Consumes intent assessments to construct and revise plans |
| `CAPABILITY_DISCOVERY_AND_ROUTING.md` | Uses intent labels as one input to deterministic filtering and relevance ranking |
| `UNIVERSAL_WORK_CONTRACTS.md` | Defines the authoritative schemas and persistence representation |
| `ADAPTIVE_WORKFLOW_RECIPES.md` | Maps intents and starting states to composable process patterns |
| `DEVELOPER_CONTEXT_AND_REPOSITORY_CATALOG.md` | Supplies scope, component, stack, and relationship evidence |
| `GOVERNANCE_AND_AUTONOMY_MODEL.md` | Ensures intent never substitutes for policy or approval |
| `COMPLETE_DEVELOPER_LIFECYCLE_COVERAGE.md` | Uses the taxonomy to identify supported and missing developer activities |
| `ACCEPTANCE_AND_EVALUATION_PLAN.md` | Defines labeled fixtures, routing tests, and release thresholds |

## 20. Open decisions

The following should be resolved through contract design and vertical-slice evaluation:

- Which labels are stable enough to freeze in taxonomy version 1.
- Whether numeric confidence is exposed publicly or retained only for evaluation.
- The minimum acceptable routing quality for read-only and write-enabled automation.
- How hosts communicate developer corrections to persisted intent assessments.
- Which extension namespaces are required by domain skill packs.
- How many labels the initial capability descriptors should match directly.
- How taxonomy versioning interacts with stored historical work.
- Whether ambiguous architecture-improvement requests should default to assessment or require clarification before edits in particular environments.

These decisions must not be settled by silently encoding assumptions into a keyword router.

## 21. Summary

The work intent taxonomy provides a shared description of engineering outcomes, not a universal workflow menu.

Its essential properties are:

- Multiple objectives can coexist.
- Intent is separate from recipe, capability, verification, maturity, and permission.
- Explicit developer constraints take precedence over inference.
- Safe discovery can proceed under non-material ambiguity.
- Verification supports an objective without necessarily becoming a separately requested intent.
- Discovered work does not automatically expand scope.
- Existing work can be continued without restarting the lifecycle.
- Routing quality is measured by correct outcomes and preserved boundaries, not merely by assigning a plausible label.

The taxonomy succeeds when a developer can state an objective naturally and the environment selects an appropriate engineering response without unnecessary ceremony or unauthorized expansion.

## Inspected baseline (2026-12-21)

Added after inspection of the default branches listed in [Code Baseline](CODE_BASELINE.md) §1. The text above this section was not re-read line by line; where it calls something unimplemented that this section shows on `main`, this section is the current record.

**On `main` today.** The canonical vocabulary is `WORK_KINDS` (23 kinds), `WORK_MATURITY` (5 levels, separate from completion) and `VERIFICATION_PROFILES` (10), all in `packages/contracts/src/work/index.ts`. Requests may carry several kinds, ranked with confidence and matched signals (`WorkKindScoreSchema`). The behaviour is pinned by a 65-case corpus (`packages/core/src/work/fixtures/routing-cases.yaml`).

**Reconciliation.** This document's dotted intent ids (for example `understand.code_explanation`) are a second vocabulary for the same thing. Proposal: `WORK_KINDS` stays canonical; dotted ids become documentation aliases; the workflow families become groupings of kinds. Kinds named here that `WORK_KINDS` lacks are listed in [Code Baseline](CODE_BASELINE.md) §5 as proposed register IDs UEO-T1 to UEO-T4 (not approved).

**Canonical owner.** `agentic-sdlc-kit` contracts.

**Migration strategy.** Any new kind is an additive enum change plus at least one corpus case, under the ADR-0052 rule "every misroute found becomes a case".

**Acceptance criteria.**

1. No document or fixture in this directory uses an intent id without its `WORK_KINDS` equivalent.
2. A new kind lands only with a corpus case and a recipe (`route.test.ts` checks recipe completeness).
