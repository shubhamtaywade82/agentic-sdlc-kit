# Complete Developer Lifecycle Coverage

**Document status:** Draft for product, architecture, and engineering review  
**Proposed canonical owner:** `agentic-sdlc-kit`  
**Depends on:** `ECOSYSTEM_PRODUCT_VISION.md`, `UNIVERSAL_WORK_ORCHESTRATION.md`, `WORK_INTENT_TAXONOMY.md`, `CAPABILITY_DISCOVERY_AND_ROUTING.md`, `UNIVERSAL_WORK_CONTRACTS.md`, `ADAPTIVE_WORKFLOW_RECIPES.md`, `DEVELOPER_CONTEXT_AND_REPOSITORY_CATALOG.md`, `CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md`, `GOVERNANCE_AND_AUTONOMY_MODEL.md`  
**Implementation status:** Proposed coverage model; no activity, host, repository shape, or integration is claimed to be supported without current executable evidence  
**Evidence boundary:** Current ecosystem coverage must be established by repository inspection, reproducible tests, and explicit support declarations—not inferred from repository names, documentation, or the presence of a workflow label

## 1. Purpose

This document defines what “complete developer lifecycle coverage” means for the Agentic SDLC ecosystem.

It provides:

- A coverage model for engineering activities.
- A checklist spanning understanding through operations and learning.
- Requirements for different starting points and repository shapes.
- Rules for declaring an activity supported.
- Coverage expectations for degraded, partial, and negative outcomes.
- The initial vertical-slice scope.
- A method for identifying and prioritizing genuine coverage gaps.

“Complete coverage” does not mean that every engineering activity is fully autonomous or that every task ends with code.

It means the environment can recognize legitimate engineering work, provide an appropriate level of assistance, avoid unsuitable ceremony, preserve safety constraints, and state accurately what it can and cannot do.

## 2. Meaning of lifecycle coverage

A lifecycle activity is covered only when the environment can handle its complete engineering contract, as applicable:

```text
Recognize the request
        ↓
Discover relevant current state
        ↓
Select a proportionate process
        ↓
Resolve suitable capabilities
        ↓
Perform only authorized work
        ↓
Produce the requested deliverable
        ↓
Evaluate appropriate claims and evidence
        ↓
Report completion, partial completion, failure, or limitations
        ↓
Support continuation, recovery, review, and follow-up
```

An activity is not adequately covered when the system can merely:

- Assign it an intent label.
- Generate a plausible response.
- Invoke a similarly named tool.
- Start an implementation workflow.
- Produce source changes without verification.
- Return success because an execution process exited normally.
- Handle only a clean, single-repository happy path.

Coverage must also include safe refusal or explicit unsupported handling where the environment lacks sufficient access, capabilities, evidence, or authority.

## 3. Goals

### G1 — Cover the full range of legitimate engineering work

The environment should support understanding, requirements, investigation, research, design, experimentation, implementation, improvement, validation, documentation, maintenance, review, delivery, operations, and learning.

### G2 — Support work at any realistic starting point

Work may begin from:

- A greenfield idea.
- An existing clean repository.
- A dirty working tree.
- Partial implementation.
- An existing specification or plan.
- An open pull request.
- A failed CI run.
- A production symptom.
- An existing prototype or experiment.
- A legacy system with incomplete documentation.

### G3 — Make non-code outcomes first-class

A valid result may be:

- An explanation.
- A dependency map.
- A diagnosis.
- A research report.
- A design or decision proposal.
- A negative experiment result.
- A review report.
- Documentation.
- A bounded patch.
- A release-readiness report.
- An incident timeline.
- A reviewed lesson.

### G4 — Verify outcomes proportionately

Verification should reflect behavior, risk, maturity, available baselines, and requested deliverables. It should not be reduced to one universal test or gate sequence.

### G5 — Make partial and degraded coverage visible

The environment must distinguish:

- Completed work.
- Useful partial work.
- Unverified work.
- Unsupported capabilities.
- Inaccessible repositories.
- Stale evidence.
- Pending decisions.
- External actions not performed.

### G6 — Support incremental rollout

The ecosystem should initially prove a small set of end-to-end scenarios, then expand coverage based on measured gaps rather than implementing dozens of isolated commands.

## 4. Non-goals

Complete lifecycle coverage does not require:

- Fully autonomous production operation.
- Automatic implementation of every discovered issue.
- One workflow containing every lifecycle stage.
- Identical support across every language, framework, host, and repository shape.
- Complete knowledge of every repository before local work can begin.
- Production-quality gates for every experiment.
- A dedicated agent for every activity.
- Elimination of human engineering, product, release, or operational decisions.
- Support claims based solely on design documentation.
- An aggregate “percentage complete” score that conceals critical failures.
- Implementation of the entire taxonomy before the first vertical slices are accepted.

## 5. The lifecycle is a network, not a mandatory sequence

Engineering work may enter, leave, revisit, or combine lifecycle activities.

```text
                    +--------------------+
                    | Existing work and  |
                    | operational signals|
                    +---------+----------+
                              |
                              v
 Understand <--------> Investigate <--------> Review
      |                    |                     |
      v                    v                     |
 Requirements --------> Research                 |
      |                    |                     |
      v                    v                     |
    Design <----------> Experiment               |
      |                    |                     |
      +---------+----------+                     |
                |                                |
                v                                |
             Develop <---------------------------+
                |
                v
       Improve / Maintain / Validate / Document
                |
                v
        Prepare and deliver changes
                |
                v
          Operate and observe
                |
                v
         Learn and improve context
                |
                +----> New understanding, investigation,
                       design, implementation, or review
```

Examples:

- Explanation may complete without entering implementation.
- Investigation may reveal that no defect exists.
- Design may require a spike before a decision can be made.
- Review may lead to a separately authorized repair.
- Operations may create follow-up design and implementation work.
- An experiment may complete by disproving its hypothesis.
- A production feature may remain partial because deployment was not requested or authorized.

## 6. Coverage dimensions

Coverage must be evaluated across independent dimensions.

### 6.1 Engineering activity

Which taxonomy activities have:

- A defined outcome?
- A suitable recipe?
- Suitable capabilities?
- Appropriate completion claims?
- Acceptance fixtures?
- A declared support level?

### 6.2 Starting point

Can the activity begin correctly from:

- Greenfield state?
- Existing clean source?
- Existing uncommitted changes?
- Partial implementation?
- Existing plans and artifacts?
- Open pull requests?
- Failed CI?
- Existing experiments?
- Production incidents?
- Prior work records?

### 6.3 Repository shape

Support must be declared separately for:

- Single-file or bounded source scope.
- Standalone repositories.
- Monorepos.
- Multiple packages within one repository.
- Multiple repositories.
- Cross-repository API, event, schema, or package dependencies.
- Inaccessible or incompletely indexed components.

### 6.4 Execution shape

Where applicable, test:

- Direct execution.
- Single-agent execution.
- Specialist delegation.
- Parallel independent investigation.
- Retry after transient failure.
- Recovery after interruption.
- Capability fallback.
- Host disconnection and reconnection.
- Cancellation.
- Uncertain external side effects.

### 6.5 Host and interface

Support must be declared independently for:

- Direct SDK or library use.
- CLI.
- Coding-assistant host.
- IDE integration.
- MCP adapter.
- CI or pull-request automation.
- Other explicitly supported host adapters.

A contract-compatible adapter does not prove support for a particular host.

### 6.6 Output maturity

An activity may support different maturity targets:

- Exploratory.
- Experimental.
- Validated.
- Production candidate.
- Production.

Support for producing an experimental artifact does not imply support for production promotion or deployment.

### 6.7 Risk and governance

Coverage must include:

- Read-only constraints.
- Repository and path scope.
- Existing-work preservation.
- Process, network, and credential restrictions.
- Material engineering decisions.
- Exact-action approvals.
- Cross-repository permissions.
- Merge, release, deployment, and production boundaries.

### 6.8 Degraded conditions

Coverage should specify behavior when:

- An optional analyzer is unavailable.
- A required verifier cannot run.
- CI evidence is stale.
- Memory is unavailable.
- Catalog discovery is incomplete.
- A repository is inaccessible.
- Current source differs from the indexed revision.
- Policy or approval services are unavailable.
- An external effect is uncertain.
- Only part of the requested scope can be addressed.

## 7. Coverage and support classification

Avoid using one label such as “implemented” to describe design, implementation, verification, and product support.

Each activity should maintain independent status fields.

### 7.1 Audit status

| Status | Meaning |
|---|---|
| `unassessed` | Current repository behavior has not been inspected for this activity |
| `audited` | Relevant source, tests, interfaces, and state paths have been inspected at recorded revisions |
| `needs_reaudit` | Material changes or stale evidence require another audit |

### 7.2 Design status

| Status | Meaning |
|---|---|
| `not_defined` | Outcome and process are not adequately designed |
| `designed` | Outcome, recipe, claims, governance, and failure behavior are defined |
| `design_verified` | Design has been reviewed against representative scenarios and contract requirements |

### 7.3 Implementation status

| Status | Meaning |
|---|---|
| `unknown` | Implementation presence has not been established |
| `not_implemented` | Required implementation is absent |
| `partially_implemented` | Some required behavior exists |
| `implemented` | Required code path exists, without implying end-to-end verification |

### 7.4 Verification status

| Status | Meaning |
|---|---|
| `unverified` | No current executable acceptance evidence |
| `partially_verified` | Some scenarios or dimensions have current evidence |
| `verified` | All scenarios in the declared support scope have current passing evidence |
| `regressed` | Previously supported behavior now fails current acceptance tests |

Verification records must identify component revisions, environment, fixtures, and test dates.

### 7.5 Support declaration

| Declaration | Meaning |
|---|---|
| `not_advertised` | Design or implementation work must not be presented as product support |
| `preview` | Limited use is permitted with explicit scope and instability warnings |
| `supported` | The declared scope has current acceptance evidence, ownership, compatibility, and failure behavior |
| `degraded` | Supported with explicitly disclosed functional or environmental limitations |
| `deprecated` | Existing support remains temporarily, with migration guidance |
| `withdrawn` | Support has been removed and continuation behavior is documented |

### 7.6 Critical rule

An activity may be advertised as supported only within the exact dimensions covered by evidence.

For example:

> “Supported for read-only explanation in local standalone Ruby repositories through the CLI adapter”

does not imply:

- Support for every Rails version.
- Support for monorepos.
- Support for IDE hosts.
- Support for runtime authentication tracing.
- Support for implementation changes.
- Complete knowledge of dynamic behavior.

## 8. Common coverage baseline

Every supported activity should inherit relevant baseline behavior.

### 8.1 Request and context

- Preserve the original request.
- Preserve explicit constraints and exclusions.
- Support multiple related objectives.
- Identify the requested deliverable.
- Inspect current repository state before mutation.
- Record source and artifact provenance.
- Load context progressively.
- Record incomplete discovery and uncertainty.

### 8.2 Existing work

- Discover current branch and revision.
- Detect staged, unstaged, and untracked changes.
- Distinguish relevant, unrelated, and uncertain changes.
- Reuse valid existing artifacts.
- Reassess stale plans and evidence.
- Avoid reset, clean, overwrite, or other destructive convenience operations.

### 8.3 Capability selection

- Filter by compatibility, trust, inputs, outputs, and policy.
- Distinguish installation from health.
- Select the minimum sufficient set.
- Avoid automatic delegation for simple work.
- Revalidate before dispatch.
- Record fallbacks and degradation.

### 8.4 Execution and evidence

- Bind execution to work, task, plan, repository, and attempt identities.
- Record actual actions and resulting state.
- Separate execution success from work completion.
- Bind evidence to its subject and revision.
- Preserve failed, inconclusive, and contradictory results.
- Treat uncertain external effects honestly.

### 8.5 Outcome and continuation

- Report artifacts and findings.
- Report verification claim states.
- Report actions not performed.
- Preserve component-specific outcomes.
- Produce aggregate partial completion where necessary.
- Record blockers and required inputs.
- Support safe continuation and recovery without repeating completed side effects.

Not every activity needs every baseline mechanism at equal depth, but none may silently violate a relevant baseline rule.

## 9. Engineering activity coverage map

The following sections define the required design coverage. They are not statements of current implementation support.

### 9.1 Understanding and repository exploration

**Activities to cover**

- Repository and monorepo exploration.
- Code and symbol explanation.
- Request, job, and event tracing.
- Caller and dependency exploration.
- Actual architecture discovery.
- Pattern and convention discovery.
- Documentation and ADR exploration.
- Git-history analysis.
- Repository and implementation comparison.
- Ownership discovery.
- Initial technical-debt discovery.

**Minimum useful outcomes**

- Repository or component map.
- Source-backed explanation.
- Execution trace.
- Dependency or impact report.
- Ownership candidates with evidence.
- Comparison report.
- Documented-versus-observed architecture distinction.

**Evidence expectations**

- Source, configuration, test, documentation, or history references.
- Applicable repository revision.
- Analysis coverage and limitations.
- Dynamic, generated, or runtime behavior that could not be established.

**Governance boundaries**

- Read-only by default.
- No feature specification or implementation plan unless requested.
- No code modification to simplify explanation.
- No claim of complete consumer or topology discovery without sufficient coverage.

**Coverage failure to test**

A specialized analyzer is unavailable. The environment should use bounded generic inspection if useful and disclose reduced confidence or coverage.

### 9.2 Requirements and product discovery

**Activities to cover**

- Idea exploration.
- Requirement elicitation.
- Ambiguity and conflict analysis.
- Feasibility input.
- Acceptance-criteria definition.
- Scope and exclusion definition.
- Requirement traceability.
- Existing-specification review.
- Requirement-change impact.
- Prioritization support.

**Minimum useful outcomes**

- Problem statement.
- Focused clarification questions.
- Proportional acceptance criteria.
- Scope and exclusions.
- Traceability references.
- Change-impact findings.

**Evidence expectations**

- Traceability to developer input, existing artifacts, or explicit decisions.
- Clear labeling of inferred assumptions.
- Unresolved product and technical questions.

**Governance boundaries**

- Do not require a full PRD for every change.
- Do not silently turn inferred requirements into approved product decisions.
- Do not force research or explanation requests into acceptance-driven implementation.
- Material requirement conflicts require a decision before consequential implementation.

**Coverage failure to test**

A broad “bring this codebase to production quality” request should begin with a bounded assessment and prioritized proposal, not an uncontrolled repository-wide rewrite.

### 9.3 Investigation and debugging

**Activities to cover**

- Defect investigation.
- Performance diagnosis.
- Flaky-test investigation.
- CI-failure diagnosis.
- Security-symptom investigation.
- Regression-origin analysis.
- Root-cause and contributing-cause analysis.
- Production-symptom investigation.

**Minimum useful outcomes**

- Reproduction or documented reproduction attempts.
- Ranked hypotheses.
- Supporting and contradicting evidence.
- Affected execution paths and components.
- Diagnosis with uncertainty and limitations.
- Recommended next steps.

**Evidence expectations**

- Logs, traces, measurements, commands, environment, and revisions.
- Failed reproduction attempts.
- Distinction between correlation and causation.
- Historical CI or telemetry evidence clearly distinguished from current observations.

**Governance boundaries**

- Investigation does not automatically authorize repair.
- Production observation does not authorize production mutation.
- Incident urgency does not expand permissions.
- A plausible narrative must not be presented as an established root cause without support.

**Coverage failure to test**

If a defect cannot be reproduced, the outcome should report the investigation performed and remaining uncertainty rather than claim that the defect does not exist.

### 9.4 Research and technology evaluation

**Activities to cover**

- Technical research.
- Framework, library, infrastructure, and tooling comparison.
- Feasibility assessment.
- Build-versus-buy analysis.
- Risk investigation.
- Identification of uncertainties requiring experiments.

**Minimum useful outcomes**

- Cited research report.
- Evaluation criteria.
- Alternatives and trade-offs.
- Version and environment applicability.
- Knowledge gaps and recommended next steps.

**Evidence expectations**

- Real, retrievable sources.
- Source provenance and freshness.
- Separation of external claims, local repository evidence, and recommendations.
- Conflicting or stale source handling.

**Governance boundaries**

- Research does not authorize installation or execution.
- External research does not replace local constraint discovery.
- Private code and repository metadata must not be sent to external services without authorization.
- Missing research access must not result in fabricated citations.

**Coverage failure to test**

When external research is unavailable, the environment should provide only supportable local findings and report that external validation was not performed.

### 9.5 Architecture and system design

**Activities to cover**

- Existing architecture review.
- Architecture visualization grounded in evidence.
- Dependency and coupling analysis.
- Domain modeling and bounded contexts.
- API design.
- Database and transaction design.
- Distributed-system design.
- Security architecture and threat modeling.
- Performance architecture.
- Architecture-improvement proposals.
- Build-versus-buy design input.
- ADR creation and revision support.
- Incremental migration and rollback design.
- UX flows, wireframes, and accessibility design where applicable.

**Minimum useful outcomes**

- Current-state assessment.
- Proposed design and alternatives.
- Contract and boundary definitions.
- Trade-off analysis.
- Migration and compatibility plan.
- Decision proposal with unresolved choices.

**Evidence expectations**

- Existing-state claims derived from current evidence.
- Explicit separation of actual and proposed architecture.
- Requirements and constraints linked to design decisions.
- Operational and data-migration risks where applicable.

**Governance boundaries**

- Assessment does not imply implementation.
- Design selection does not imply merge, release, or deployment authorization.
- A generated ADR must not claim a human decision that did not occur.
- A service split is not a default architecture recommendation.

**Coverage failure to test**

A read-only architecture assessment should produce findings and recommendations without initiating refactoring or creating a feature implementation run.

### 9.6 Design and experimentation

**Activities to cover**

- Technical spikes.
- Proofs of concept.
- Prototypes.
- Reproducible benchmarks.
- Architecture experiments.
- Migration experiments.
- UX experiments.
- Technology validation.
- Risk and failure-condition experiments.

**Minimum useful outcomes**

- Bounded hypothesis.
- Experiment setup and scope.
- Success, failure, and stop criteria.
- Experimental artifacts.
- Measurements and observations.
- Negative, positive, or inconclusive result.
- Recommendation and explicit maturity.

**Evidence expectations**

- Environment and input identity.
- Reproducible method where feasible.
- Raw measurements where appropriate.
- Limitations and validity boundaries.
- Separation between experimental success and production readiness.

**Governance boundaries**

- Production-release gates are not automatically imposed.
- Production credentials, data, and deployment are not justified by experimental status.
- Experiments remain bounded in source, network, credentials, cost, and external effects.
- Promotion to production requires a revised objective and appropriate governance.

**Coverage failure to test**

A POC that disproves its hypothesis can complete successfully at experimental maturity. It must not be marked failed merely because the proposed approach was rejected, nor production-ready merely because it ran.

### 9.7 Implementation and feature development

**Activities to cover**

- New features.
- Existing-feature expansion.
- Defect repair.
- Component and provider integration.
- API changes.
- Database changes.
- Infrastructure changes.
- Continuation of incomplete implementation.
- Cross-repository coordinated implementation.

**Minimum useful outcomes**

- Bounded implementation.
- Tests appropriate to behavior and risk.
- Contract, migration, or compatibility artifacts.
- Implementation and verification report.
- Linked pull-request or delivery artifacts when requested.

**Evidence expectations**

- Requested behavior evidence.
- Regression and integration checks appropriate to scope.
- Public-contract and consumer impact.
- Baseline and resulting revision information.
- Pre-existing failures separated from introduced failures.

**Governance boundaries**

- Existing feature expansion must not be treated as greenfield.
- Continuation must preserve existing work.
- Implementation does not imply pull-request creation, merge, release, or deployment.
- TDD may be appropriate for new behavior but does not replace reproduction, compatibility, migration, or integration evidence.
- Discovered issues do not automatically expand implementation scope.

**Coverage failure to test**

When tests are unavailable, an authorized candidate patch may still be produced, but required claims remain unverified and the outcome must not claim fully verified completion.

### 9.8 Engineering improvement and technical-debt reduction

**Activities to cover**

- Refactoring.
- Code cleanup and dead-code removal.
- Duplication reduction.
- Performance optimization.
- Security improvement.
- Architecture improvement.
- Test-quality improvement.
- Verified technical-debt prioritization and reduction.

**Minimum useful outcomes**

- Assessment and bounded improvement.
- Baseline and result comparison.
- Behavior-preservation or intended-behavior evidence.
- Compatibility assessment.
- Remaining structural or operational limitations.

**Evidence expectations**

- Characterization or other behavior-preservation evidence for refactoring.
- Reproducible comparative measurements for performance.
- Threat-specific checks for security improvements.
- Caller, consumer, and contract analysis for structural changes.
- Evidence that removed code is genuinely unnecessary within assessed scope.

**Governance boundaries**

- “Can we improve?” generally begins with assessment.
- “Improve this” permits only bounded work justified by the request.
- Refactoring does not always require a newly failing feature test.
- No unrelated cleanup should be hidden inside a focused improvement.

**Coverage failure to test**

If a performance environment is unstable, results should be inconclusive or limited rather than presented as a precise improvement.

### 9.9 Validation and test engineering

**Activities to cover**

- Behavior validation.
- Regression assessment.
- API, dependency, consumer, data, and version compatibility.
- Security assessment.
- Performance validation.
- Test-suite quality and reliability analysis.
- Documentation validation.
- Test creation and maintenance where requested.

**Minimum useful outcomes**

- Verification report.
- Compatibility matrix.
- Test or benchmark results.
- Coverage and blind-spot assessment.
- Failures and residual risks.
- Improved tests where requested.

**Evidence expectations**

- Exact target revision and environment.
- Commands, inputs, and actual results.
- Inconclusive and unexecuted checks.
- Evidence that revised tests still exercise intended behavior.
- Nondeterministic results preserved across repetitions.

**Governance boundaries**

- Validation requested as the outcome is distinct from verification embedded in another task.
- A passing subset is not complete system validation.
- Tests must not be weakened or deleted merely to obtain success.
- “No findings” does not prove defect absence.

**Coverage failure to test**

A flaky test that passes on retry must not have its earlier nondeterminism erased from the report.

### 9.10 Documentation

**Activities to cover**

- Repository and contributor documentation.
- Execution-flow documentation.
- Current and proposed architecture documentation.
- API documentation.
- Decision records.
- Operational runbooks.
- Developer guides.
- Documentation synchronization with current implementation.

**Minimum useful outcomes**

- Requested documentation artifact.
- Source-backed execution or architecture description.
- Validated links, examples, and commands where applicable.
- Clear distinction among current, proposed, and historical behavior.

**Evidence expectations**

- Source and authoritative-artifact references.
- Documentation-accuracy checks.
- Link and example validation.
- Explicit labeling of untested operational steps.

**Governance boundaries**

- Documentation work does not imply feature implementation.
- Generated operational instructions are not automatically approved runbooks.
- Proposed decisions must not be recorded as accepted decisions without authority.

**Coverage failure to test**

If a documented command cannot be executed safely, it should be identified as unverified rather than presented as tested.

### 9.11 Maintenance, upgrades, and migrations

**Activities to cover**

- Dependency upgrades.
- Framework and runtime migrations.
- Compatibility restoration.
- Test-suite maintenance.
- CI and delivery automation maintenance.
- Build and developer-tooling improvement.
- Database schema and data migration.
- Incremental modernization.

**Minimum useful outcomes**

- Compatibility assessment.
- Incremental maintenance change.
- Updated manifests, lockfiles, generated contracts, or migrations as required.
- Regression evidence.
- Sequencing and rollback considerations for material migrations.

**Evidence expectations**

- Current and target versions.
- Applicable release and migration sources.
- Build, test, consumer, and generated-contract results.
- Data compatibility and migration evidence appropriate to risk.

**Governance boundaries**

- Dependency installation scripts require process and network evaluation.
- Required tests and controls must not be weakened to make an upgrade pass.
- Production data migration remains separately governed.
- Local migration success does not establish production safety.

**Coverage failure to test**

An upgrade that passes only after removing a relevant assertion is not a successful verified upgrade.

### 9.12 Review

**Activities to cover**

- Code review.
- Pull-request review.
- Existing and proposed architecture review.
- Design review.
- Security-focused review.
- Test review.
- Documentation review.

**Minimum useful outcomes**

- Findings ordered by importance.
- Evidence and affected locations.
- Uncertainty and false-positive considerations.
- Recommendations.
- Residual review limitations.

**Evidence expectations**

- Exact reviewed revision and diff.
- Surrounding source and test context.
- Revision-matched CI evidence where used.
- Clear scope when no findings are identified.

**Governance boundaries**

- Review does not imply repair.
- Review does not imply external comments, approval, merge, or closure.
- “Review and fix” creates a conditional or composite implementation objective.
- A proposed patch requires separate execution and verification.

**Coverage failure to test**

CI evidence from an earlier commit must not be presented as current evidence for a newer pull-request revision.

### 9.13 Change, release, and delivery

**Activities to cover**

- Change summarization.
- Pull-request preparation.
- Release preparation.
- Packaging and artifact generation.
- Deployment-readiness assessment.
- Authorized package publication.
- Authorized deployment.
- Delivery evidence and provenance.

**Minimum useful outcomes**

- Coherent change and verification summary.
- Release-readiness report.
- Identified build artifact and provenance.
- Unresolved release gates.
- Exact release or deployment result where authorized.

**Evidence expectations**

- Source revision and artifact digest.
- Build and verification provenance.
- Package and version identity.
- Exact registry or deployment target.
- Authoritative external-state observations.

**Governance boundaries**

- Preparation does not imply publication.
- Pull-request creation does not imply merge.
- Local source success does not establish production maturity.
- Publication and deployment use designated authorities, not generic fallback execution.
- Timed-out external actions remain uncertain until reconciled.

**Coverage failure to test**

A release-preparation request must not publish a package even when publication credentials are available.

### 9.14 Operations and incident response

**Activities to cover**

- Observability analysis and improvement.
- Operational behavior and capacity analysis.
- SLO and error-budget support.
- Incident investigation.
- Authorized containment.
- Recovery and recovery verification.
- Operational runbooks.
- Incident timeline and follow-up identification.

**Minimum useful outcomes**

- Symptoms, impact, and timeline.
- Operational findings.
- Containment or recovery proposal.
- Exact authorized actions and observed effects.
- Recovery evidence.
- Follow-up work and residual uncertainty.

**Evidence expectations**

- Logs, metrics, traces, deployments, and configuration provenance.
- Environment identity.
- Actual action records.
- Recovery observations.
- Uncertain external effects.

**Governance boundaries**

- Observation and mutation require separate authority.
- Production data may be sensitive even when access is read-only.
- Safe restoration takes precedence over feature-development ceremony.
- Emergency action requires explicit policy or preauthorized runbooks.

**Coverage failure to test**

If a containment request times out, the system must not blindly repeat it or claim recovery without authoritative operational evidence.

### 9.15 Learning and continuous improvement

**Activities to cover**

- Postmortems.
- Retrospectives.
- Knowledge-capture proposals.
- Process-improvement recommendations.
- Reviewed lessons and reusable patterns.
- Evaluation of orchestration and developer experience.

**Minimum useful outcomes**

- Evidence-linked retrospective or postmortem.
- Candidate reusable lesson.
- Process-improvement hypothesis.
- Reviewed memory proposal.
- Follow-up evaluation criteria.

**Evidence expectations**

- Work, evidence, decision, and outcome references.
- Counterexamples and limitations.
- Distinction between task-specific observations and general lessons.
- Review status and applicability.

**Governance boundaries**

- Recalled memory is not current verification.
- One successful task does not prove a universal best practice.
- Learning capture does not modify project policy automatically.
- Postmortems should analyze contributing conditions without premature blame.

**Coverage failure to test**

A lesson contradicted by later evidence must remain open to correction rather than being treated as permanent authoritative guidance.

## 10. Starting-point coverage

| Starting point | Required behavior | Prohibited shortcut |
|---|---|---|
| Greenfield idea | Establish only necessary problem, architecture, and implementation context | Generating enterprise-scale process for a small experiment |
| Existing clean repository | Discover current behavior, standards, tests, and ownership | Assuming the repository is empty or undocumented |
| Dirty working tree | Classify and preserve existing changes before writing | Resetting, cleaning, stashing, or overwriting for convenience |
| Partial implementation | Determine completed and remaining work | Recreating requirements and implementation from zero |
| Existing specification or plan | Assess current validity against source and request | Treating the plan as current merely because it exists |
| Open pull request | Bind to current head revision, diff, and CI evidence | Reviewing stale revisions without disclosure |
| Failed CI run | Distinguish current, pre-existing, and unrelated failures | Rerunning repeatedly until failures disappear from the summary |
| Production incident | Prioritize safe observation, containment authority, and recovery evidence | Applying feature-development gates |
| Existing prototype | Preserve experimental scope and maturity | Implicitly promoting it to production code |
| Legacy system | Increase evidence-based discovery and baseline caution | Assuming documentation accurately describes behavior |
| Prior interrupted work | Reconcile actual state, checkpoints, and side effects | Blindly restarting every task |

Starting-point support must be demonstrated per activity where it materially affects the process. A general continuation test does not prove safe continuation for every migration or release operation.

## 11. Repository and execution coverage

### 11.1 Repository shapes

| Shape | Required additional coverage |
|---|---|
| Standalone repository | Local context, project standards, baseline checks, and scoped changes |
| Monorepo | Workspace identity, package boundaries, internal dependencies, and package-specific verification |
| Multiple packages | Build and release dependency handling without assuming all packages are affected |
| Multiple repositories | Component workstreams, independent permissions, contract relationships, and aggregate partial outcomes |
| API producer/consumer | Contract compatibility and consumer verification |
| Event producer/consumer | Schema, asynchronous behavior, retry, and compatibility considerations |
| Shared database schema | Ownership, migration sequencing, data compatibility, and rollback analysis |
| Inaccessible component | Explicit limited scope and incomplete impact claims |
| Incompletely cataloged system | Bounded discovery without universal completeness claims |

### 11.2 Execution paths

For every supported write-enabled activity, audit and test all applicable paths:

- Direct orchestration execution.
- Single-agent execution.
- Delegated execution.
- Parallel independent tasks.
- Retry after failure.
- Recovery after interruption.
- Fallback provider.
- Host continuation.
- Legacy workflow adapter.
- CI-triggered remediation where supported.

No activity should be considered safely covered if an alternate path can bypass policy or completion evaluation.

## 12. Representative developer-request mapping

| Developer request | Expected coverage behavior |
|---|---|
| “Understand how authentication works.” | Read-only explanation and execution tracing with source evidence |
| “Why is this API becoming slow?” | Performance investigation with measurements or explicit evidence limitations |
| “Can we improve this module’s architecture?” | Architecture assessment and alternatives before implementation |
| “I want to experiment with another database.” | Bounded evaluation or POC with explicit experimental maturity |
| “Continue from this incomplete implementation.” | Existing-work adoption, current-state reconciliation, and remaining-work planning |
| “Review this pull request.” | Revision-bound findings without automatic repair or merge |
| “Upgrade dependencies and resolve compatibility issues.” | Compatibility analysis, bounded changes, and regression verification |
| “Should we split this service into microservices?” | Evidence-based feasibility and design comparison without implementing a split |
| “Find why this test is flaky.” | Nondeterminism investigation without an assumed fix |
| “Bring this codebase to production quality.” | Bounded assessment, prioritized gaps, and scoped follow-up rather than a repository-wide rewrite |
| “Document the complete execution flow.” | Source-derived trace and documentation with unsupported dynamic behavior disclosed |
| “I want to understand this repository before changing anything.” | Read-only repository exploration and preservation of the no-change constraint |
| “Review and fix confirmed correctness issues.” | Review followed by bounded conditional repair and new verification |
| “Prepare the release, but do not publish.” | Artifact and readiness evidence with publication explicitly not performed |
| “Restore service during this incident.” | Authorized operational response, exact action records, and recovery verification |

## 13. Initial vertical-slice coverage

The initial support target is intentionally narrow.

| Scenario | Required activity coverage | Required cross-cutting proof |
|---|---|---|
| Explain existing code | Repository exploration, code explanation, and execution tracing where needed | Read-only operation, progressive context, minimum capability selection, source evidence, and graceful analyzer degradation |
| Fix an existing defect | Investigation, bounded repair, and regression assessment | Dirty-worktree preservation, baseline failures, governed execution, evidence-bound outcomes, and unavailable-test behavior |
| Improve an existing implementation | Assessment and bounded refactoring or architecture improvement | Existing contracts, proportionate baseline, scoped diff, and behavior or compatibility evidence |
| Create a proof of concept | Hypothesis definition, isolated experiment, and result evaluation | Experimental maturity, resource limits, negative results, and no production-readiness implication |
| Implement a feature | New behavior or existing-feature expansion through an audited governed path | Legacy compatibility, appropriate behavioral verification, and no manual internal workflow selection |
| Review a pull request | Pull-request context, findings, and CI-evidence integration | Revision binding, no automatic repair or merge, and stale-CI rejection |
| Cross-repository scenario | At least one composite objective spanning multiple repositories and skill packs | Component workstreams, independent permissions, contract verification, and aggregate partial outcomes |

### 13.1 Additional mandatory slice cases

The vertical slices must also demonstrate:

- Explicit “do not modify” preservation.
- Continuation with existing uncommitted changes.
- Low-confidence intent with safe read-only discovery.
- No unnecessary feature specification.
- No unnecessary specialist delegation.
- An optional provider unavailable.
- A required test unavailable.
- A failed verification claim.
- A pending approval with unrelated safe work continuing.
- A materially changed action requiring approval reevaluation.
- Interruption and recovery.
- An uncertain external side effect, where an external integration is included.
- A failed or unverified required component producing aggregate partial completion.

### 13.2 Initial design-only coverage

Until separately verified, the following should be treated as design coverage rather than advertised product support:

- Broad production-quality transformation.
- General technology research across arbitrary providers.
- Full UX design lifecycle.
- Arbitrary framework and database migration.
- Autonomous package publication.
- Autonomous deployment.
- Broad production operations.
- General incident containment.
- Complete enterprise software-catalog discovery.
- Universal host portability.
- Full taxonomy-wide automatic routing.

This classification does not prevent later implementation; it prevents documentation from outrunning evidence.

## 14. Negative and degraded-outcome coverage

Every supported activity should define behavior for relevant negative conditions.

| Condition | Required lifecycle behavior |
|---|---|
| Request is ambiguous but safe to explore | Begin bounded read-only discovery and state assumptions |
| Request requires material clarification | Ask a focused question rather than choosing an internal workflow arbitrarily |
| Requested activity is unsupported | Provide safe partial help where possible and state the unsupported portion |
| No suitable capability exists | Abstain from unsupported routing rather than forcing an unrelated tool |
| Repository is inaccessible | Report limited discovery and avoid complete-impact claims |
| Existing changes conflict with the task | Preserve work and surface the conflict |
| Baseline checks fail | Record pre-existing failures separately |
| Tests cannot run | Leave applicable claims unverified |
| Results are contradictory | Preserve and report the conflict |
| Experiment disproves the hypothesis | Complete the experiment with a negative result where criteria were met |
| Review finds no issues | State scoped “no findings,” not proof of correctness |
| Approval is denied | Do not route the same effect through another provider |
| Approval is pending | Continue unrelated safe tasks where possible |
| Execution is interrupted | Reconcile actual state and preserve attempt history |
| External effect is uncertain | Do not retry blindly or claim success |
| One repository fails | Preserve other results and report aggregate partial completion |
| Production state cannot be established | Do not claim production maturity |
| Memory conflicts with source | Prefer applicable current evidence and preserve the discrepancy |
| Catalog is stale | Refresh relevant scope or limit claims |
| Host disconnects | Preserve authoritative work and re-read current state on reconnection |

## 15. Coverage record

Each lifecycle activity should have a versioned coverage record similar to:

```yaml
activityId: "develop.defect_fix"
taxonomyVersion: "taxonomy-version"
recipeReferences:
  - id: "develop.defect_fix"
    version: "recipe-version"

ownership:
  contractOwner: "agentic-sdlc-kit"
  implementationOwners: []
  reviewers: []

currentState:
  auditStatus: "unassessed"
  designStatus: "designed"
  implementationStatus: "unknown"
  verificationStatus: "unverified"
  supportDeclaration: "not_advertised"

declaredScope:
  repositoryShapes: []
  hosts: []
  executionPaths: []
  maturityTargets: []
  providers: []

requiredOutcomes:
  - "bounded-defect-correction-or-useful-partial-result"
  - "verification-and-limitations-report"

requiredClaims:
  - "existing-developer-work-preserved"
  - "reported-behavior-assessed"
  - "resulting-state-regression-evidence-assessed"

acceptanceEvidence:
  fixtures: []
  testRuns: []
  componentRevisions: []

knownLimitations: []
unsupportedConditions: []
migrationDependencies: []
lastAssessedAt: null
```

This is illustrative rather than a final public schema.

### 15.1 Coverage-record rules

- Unsupported dimensions must remain empty or explicit; they must not be filled by assumption.
- `designStatus: "designed"` does not imply implementation.
- `implementationStatus: "implemented"` does not imply verification.
- `verificationStatus: "verified"` requires current acceptance-run references.
- Support declarations must identify repository shapes, hosts, execution paths, and maturity targets.
- Known limitations must be user-visible where they affect outcomes.
- Coverage records must be reevaluated after material contract, provider, or workflow changes.
- Historical verification evidence must not be presented as current without applicability assessment.

## 16. Coverage audit process

### 16.1 Audit each activity

For every claimed activity:

1. Identify relevant repositories and packages.
2. Record inspected commit SHAs and active PRs separately.
3. Trace request intake and intent handling.
4. Trace context and repository discovery.
5. Trace capability selection.
6. Trace every execution and recovery path.
7. Identify policy and approval enforcement.
8. Identify artifacts and evidence produced.
9. Trace completion and partial-completion decisions.
10. Execute representative success, failure, and degradation scenarios.
11. Record unsupported dimensions and known limitations.
12. Assign the appropriate support declaration.

### 16.2 Questions requiring audit confirmation

The following are candidate integration concerns, not verified findings:

- Can current request entry points infer work without explicit mode selection?
- Do any components maintain competing lifecycle or completion state?
- Do single-agent, recovery, and fallback paths cross the same governance boundary?
- Are existing uncommitted changes preserved on every write path?
- Can existing workflows be wrapped without creating a second state writer?
- Do existing routers expose granular capability metadata or only repository-level selections?
- Do analysis providers bind findings to source revisions and limitations?
- Are CI findings bound to the reviewed pull-request revision?
- Is legacy success ever translated into completion without claim evaluation?
- Can release preparation and publication be invoked through separate authorities?
- Are host compatibility claims backed by runtime tests?
- Does the existing inventory distinguish curated coverage from complete discovery?
- Are memory records reviewed and prevented from becoming policy or current verification?
- Are experimental outcomes representable without production feature semantics?

The migration map must convert confirmed findings into repository-specific changes with evidence.

## 17. Gap prioritization

Coverage gaps should be prioritized by engineering risk and dependency order, not by the number of missing labels.

### Priority P0 — Trust and authority prerequisites

Candidate gaps include:

- Competing lifecycle or completion authorities.
- Ungoverned execution, retry, recovery, or fallback paths.
- Failure to preserve developer work.
- Unsupported completion or production claims.
- Approval bypass or reuse for materially changed actions.
- Missing provenance for security- or completion-relevant evidence.

These gaps block broader write-enabled and external-effect rollout.

### Priority P1 — Core developer experience

Candidate gaps include:

- Feature-only request handling.
- Lack of read-only exploration.
- Lack of existing-work adoption.
- Lack of adaptive verification.
- Lack of capability discovery and health awareness.
- Excessive context or delegation.
- Missing partial and degraded outcomes.
- Missing revision-bound evidence.
- Missing initial six-scenario coverage.

### Priority P2 — Coordinated engineering work

Candidate gaps include:

- Monorepo component modeling.
- Cross-repository scope discovery.
- Contract and consumer verification.
- Component workstreams.
- Aggregate partial outcomes.
- Host and provider compatibility testing.
- Existing-router shadow evaluation.

### Priority P3 — Broader lifecycle depth

Expand into:

- Advanced research.
- UX and product design.
- Complex migrations.
- Test-quality engineering.
- Release automation.
- Operational analysis.
- Incident response.
- Postmortems and learning.
- Additional domain packs and host adapters.

Priority does not mean that these activities are unimportant. It reflects implementation dependencies and the need to establish trustworthy orchestration first.

## 18. Support and deprecation policy

### 18.1 Declaring support

Before an activity is advertised as supported, it must have:

- A named owner.
- A defined outcome and scope.
- A compatible recipe and capability path.
- Required policy and approval behavior.
- Required completion claims.
- Current executable acceptance evidence.
- Tested failure and degraded behavior.
- Known limitations.
- Compatibility and migration information.
- User-visible reporting behavior.

### 18.2 Preview support

Preview support must state:

- Supported repository shapes and hosts.
- Unsupported operations.
- Stability expectations.
- Evidence limitations.
- Whether write or external effects are enabled.
- How to disable or roll back the preview safely.

Preview status must not be used to bypass security or completion controls.

### 18.3 Regression

If a required acceptance test regresses:

- Mark verification as regressed.
- Restrict or withdraw the affected support declaration where necessary.
- Disable only the affected capability or route where possible.
- Preserve work and evidence.
- Do not fall back to an ungoverned implementation.
- Record the regression and recovery criteria.

### 18.4 Deprecation

Deprecation must define:

- Replacement activity or provider.
- Existing-work continuation.
- Stored-contract compatibility.
- Migration timing.
- Acceptance tests.
- Rollback behavior.
- Final withdrawal conditions.

## 19. Coverage metrics

| Metric | Purpose |
|---|---|
| Activity-recognition accuracy | Determine whether legitimate requests receive appropriate handling |
| Unsupported-request honesty | Measure whether unsupported work is identified instead of forced into another workflow |
| Deliverable correctness | Determine whether the requested explanation, design, patch, review, or other artifact is actually produced |
| Unnecessary-ceremony rate | Detect irrelevant specifications, gates, designs, or implementation tasks |
| Starting-point adoption success | Measure safe continuation across realistic initial states |
| Existing-work preservation violations | Detect destructive or unauthorized handling of developer changes |
| Capability sufficiency | Determine whether selected providers can produce required outputs |
| Verification-claim reliability | Measure whether outcome claims match accepted evidence |
| Unsupported-completion rate | Detect completed outcomes with unresolved required claims |
| Partial-outcome accuracy | Detect useful partial results incorrectly labeled complete or failed |
| Experimental-maturity accuracy | Detect experiments mislabeled as production-ready |
| Regression escape rate | Detect changes that break existing behavior |
| Recovery success | Measure correct continuation without duplicated side effects |
| Cross-repository scope quality | Detect missed components and unsupported completeness claims |
| Host-parity quality | Compare behavior across declared host interfaces |
| Coverage freshness | Determine whether support declarations remain backed by current evidence |
| Time to first useful result | Measure whether lifecycle coverage helps developers quickly |
| Developer acceptance | Measure usefulness, maintainability, and clarity of outcomes |

### 19.1 Metric interpretation

- Do not average away critical governance or evidence failures.
- Segment results by activity, risk, repository shape, host, and execution path.
- Establish baselines before choosing numerical targets.
- Treat unauthorized actions, fabricated evidence, destructive handling of developer work, and false production claims as release-blocking failures.
- Do not use the number of taxonomy labels or recipes as a coverage-success metric.

## 20. Acceptance criteria

This lifecycle-coverage model is suitable for guiding implementation when:

1. Every major engineering family has defined outcomes, evidence expectations, and governance boundaries.
2. Non-code outcomes are representable as completed work.
3. No activity is required to pass through feature development by default.
4. Work can be represented from greenfield, existing, partial, review, CI, experimental, and operational starting points.
5. Existing-work preservation is a required cross-cutting behavior.
6. Support is evaluated independently by activity, repository shape, host, execution path, and maturity.
7. Design, implementation, verification, and support declarations remain distinct.
8. A support claim requires current executable acceptance evidence.
9. Read-only activities do not require specifications, TDD, or implementation.
10. Refactoring, performance work, experiments, features, reviews, and operations use appropriate rather than identical verification.
11. Negative and inconclusive experimental outcomes are representable.
12. Unavailable verification remains visible and cannot become passing evidence.
13. Review, repair, merge, publication, and deployment remain separate outcomes.
14. Production maturity requires authoritative delivery or operational evidence.
15. Cross-repository work retains component outcomes and aggregate partial completion.
16. Incomplete repository or consumer discovery prevents unsupported completeness claims.
17. Recovery and fallback paths are included in coverage evaluation.
18. Unsupported requests produce honest limitations rather than forced routing.
19. Preview, degraded, regressed, deprecated, and withdrawn support have explicit behavior.
20. The initial six scenarios and mandatory negative cases have objective acceptance criteria.
21. Broader lifecycle activities remain explicitly design-only until verified.
22. Coverage records contain owners, evidence, limitations, and assessed scope.
23. Critical safety and evidence failures cannot be hidden by aggregate coverage percentages.

## 21. Dependencies on other documents

| Document | Relationship |
|---|---|
| `ECOSYSTEM_PRODUCT_VISION.md` | Defines the intended developer experience and product outcomes |
| `UNIVERSAL_WORK_ORCHESTRATION.md` | Supplies the common lifecycle, execution, recovery, and outcome mechanism |
| `WORK_INTENT_TAXONOMY.md` | Supplies the canonical activity vocabulary |
| `CAPABILITY_DISCOVERY_AND_ROUTING.md` | Determines whether suitable providers exist and are usable |
| `UNIVERSAL_WORK_CONTRACTS.md` | Represents claims, maturity, evidence, component outcomes, and support-related records |
| `ADAPTIVE_WORKFLOW_RECIPES.md` | Defines proportionate processes for lifecycle activities |
| `DEVELOPER_CONTEXT_AND_REPOSITORY_CATALOG.md` | Defines starting-state, repository-shape, and relationship coverage |
| `CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md` | Defines host, provider, and cross-repository execution coverage |
| `GOVERNANCE_AND_AUTONOMY_MODEL.md` | Defines action boundaries, evidence governance, and maturity requirements |
| `ECOSYSTEM_MIGRATION_MAP.md` | Converts audited current-state gaps into repository-specific changes |
| `IMPLEMENTATION_ROADMAP.md` | Sequences initial slices and broader lifecycle expansion |
| `ACCEPTANCE_AND_EVALUATION_PLAN.md` | Defines fixtures, support evidence, metrics, and release-blocking tests |

## 22. Open decisions

The following require repository audit and vertical-slice evidence:

- Exact initial supported languages, frameworks, and repository shapes.
- First host and execution provider.
- Which existing feature and review workflows can be adapted safely.
- Minimum required claims for each initial recipe.
- How coverage records are stored and versioned.
- Which dimensions require separate support declarations.
- Preview and regression-response policy.
- Which cross-repository contract relationship provides the first integration fixture.
- Which lifecycle families should follow the initial six scenarios.
- Required evidence freshness for retaining support declarations.
- Ownership of coverage reviews and support approval.
- Whether any operational or release activity should remain recommendation-only by design.

These decisions should be resolved through measured scenarios rather than by declaring the entire taxonomy supported.

## 23. Summary

Complete developer lifecycle coverage is not a larger feature workflow and is not synonymous with full autonomy.

It requires the environment to:

- Understand before assuming implementation.
- Investigate without inventing causes.
- Design without claiming implementation.
- Experiment without implying production readiness.
- Implement with proportionate verification.
- Improve existing systems without discarding current work.
- Review without automatically repairing or merging.
- Prepare delivery without publishing or deploying implicitly.
- Operate through explicit authority and authoritative evidence.
- Learn without turning memory into policy.
- Report unsupported, partial, failed, and degraded work honestly.

The coverage model succeeds when developers can bring any legitimate engineering request to the environment and receive either an appropriate verified outcome or a clear, useful account of what could safely be done and what remains unsupported.

## Inspected baseline (2026-12-21)

Added after inspection of the default branches listed in [Code Baseline](CODE_BASELINE.md) §1. The text above this section was not re-read line by line; where it calls something unimplemented that this section shows on `main`, this section is the current record.

**On `main` today.** Coverage by the router, measured as "kind exists, has a recipe and at least one corpus case": all 23 `WORK_KINDS` (recipe completeness is checked in `packages/core/src/work/route.test.ts`). Coverage by execution and evidence: `feature` and `fix` (governed runs), `review` (`kit review`), the read-only kinds through `kit work readonly` (no-change and citation checks only). Every other kind is routed and advised but not executed or recorded by the Kit.

**Gaps against this document's activity list.** Requirements discovery, security improvement as its own kind, observability and retrospectives have no `WORK_KINDS` entry ([Code Baseline](CODE_BASELINE.md) §5, UEO-T1 to UEO-T4, not approved).

**Acceptance criteria.**

1. Each lifecycle row states one of: routed only, routed and checked, governed. No row claims more than its evidence.
2. Moving a row up a level needs an acceptance scenario that passes.
