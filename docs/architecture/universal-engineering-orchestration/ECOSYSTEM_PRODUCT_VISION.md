# Ecosystem Product Vision

**Document status:** Draft for architecture and product review  
**Proposed canonical owner:** `agentic-sdlc-kit`  
**Implementation status:** Proposed; this document does not claim that the described capabilities are implemented  
**Evidence boundary:** Current-state statements about repositories, pull requests, runtime behavior, and integrations must be confirmed through the repository audit and executable acceptance scenarios

## 1. Purpose

This document defines the product vision for the Agentic SDLC ecosystem.

It establishes:

- The developer experience the ecosystem should provide.
- The engineering activities it should support.
- The principles governing automation, autonomy, and verification.
- The boundaries between product responsibilities.
- The outcomes by which the product should be evaluated.
- The initial scenarios that must demonstrate the vision.

This is a product and architectural direction document. Detailed contracts, routing algorithms, workflow recipes, migration steps, and implementation plans are defined in their respective documents.

## 2. Vision statement

A developer should be able to provide any legitimate software-engineering request without knowing the ecosystem’s internal toolchain.

The environment should:

1. Understand the requested outcome.
2. Inspect the available repository and work state.
3. Identify relevant components and constraints.
4. Select the minimum sufficient engineering capabilities.
5. Choose an engineering process appropriate to the work.
6. Execute only authorized actions.
7. Preserve existing developer work.
8. Verify claims using appropriate evidence.
9. Report completed, partial, failed, and unverified outcomes honestly.
10. Preserve enough context to resume or continue the work.

The developer provides intent and constraints. The environment supplies engineering orchestration.

The intended experience is one coherent engineering environment, internally composed of specialized and replaceable capabilities.

## 3. Product problem

Engineering work is broader than feature implementation.

Developers also need to:

- Understand unfamiliar systems.
- Trace behavior and dependencies.
- Diagnose defects and production symptoms.
- Investigate performance and reliability.
- Evaluate technologies and architectural alternatives.
- Run spikes, proofs of concept, and benchmarks.
- Improve existing implementations.
- Upgrade dependencies and migrate frameworks.
- Review designs and pull requests.
- Repair CI and developer tooling.
- Document systems and operational procedures.
- Prepare releases and respond to incidents.

A feature-centric interaction model creates several product risks:

- Requests are forced into unsuitable workflows.
- Developers must understand internal repositories, skills, agents, or tools.
- Existing work is treated as though it started from a clean state.
- Governance introduces unnecessary ceremony for safe work.
- Verification strategies are applied indiscriminately.
- Components can develop overlapping state or completion authority.
- An execution step finishing can be mistaken for the requested outcome being achieved.
- Cross-repository work loses coherent context and evidence.
- Experimental work is misrepresented as production-ready, or production work is reported complete despite missing verification.

The product must address these problems without replacing the ecosystem with a monolithic assistant or requiring a wholesale rewrite.

## 4. Product goals

### G1 — Intent-driven interaction

A developer must not be required to select a workflow mode, skill pack, agent, repository integration, or MCP server for ordinary work.

The environment must infer candidate intents and allow the developer to correct them.

### G2 — Complete engineering-activity coverage

The environment must support understanding, investigation, research, design, experimentation, implementation, improvement, validation, documentation, maintenance, review, delivery, operations, and learning.

These activities must not all be represented as feature-development runs.

### G3 — Adoption of existing work

The environment must be able to join work already in progress by inspecting relevant state, including:

- Existing branches.
- Uncommitted changes.
- Partially implemented code.
- Existing specifications and plans.
- Test results.
- Open pull requests.
- CI failures.
- Research artifacts and prototypes.
- Prior execution and verification evidence.

It must not discard, reset, or overwrite developer work without explicit authorization.

### G4 — Automatic capability selection

The environment must discover and select relevant capabilities using compatibility, trust, permissions, availability, inputs, outputs, and task relevance.

Capability selection must prefer the minimum sufficient set rather than loading every available skill or launching multiple agents by default.

### G5 — Adaptive engineering discipline

The environment must select verification appropriate to the actual work.

Examples include:

- Reproduction and regression testing for defects.
- Characterization and behavior-preservation checks for refactoring.
- Benchmarks for performance claims.
- Source evidence for architecture assessments.
- Defined hypotheses and measurements for experiments.
- Compatibility and regression checks for dependency upgrades.
- Acceptance-driven tests for new production behavior.

TDD must remain available and preferred where appropriate, but it must not become mandatory ceremony for every developer activity.

### G6 — Proportional governance

Safe exploration and reversible work should proceed without unnecessary interruption.

Authorization requirements must apply to consequential actions and must not be bypassed through intent inference, fallback behavior, delegation, or recovery.

### G7 — Evidence-derived outcomes

Completion claims must be supported by evidence appropriate to the claim.

An unavailable test, scanner, repository, or analysis provider must be reported as a limitation. It must not silently become a successful verification.

### G8 — Coherent cross-repository work

The environment must support work spanning repositories, packages, services, and skill packs while retaining:

- A common work identity.
- Repository-specific revisions and outcomes.
- Linked artifacts and evidence.
- Explicit dependencies between tasks.
- An aggregate outcome that does not conceal partial failure.

### G9 — Resumability and recovery

Interrupted work should resume from authoritative state without unnecessarily repeating completed side effects, losing decisions, or discarding developer changes.

### G10 — Incremental adoption

Existing workflows and public interfaces should remain usable through explicit compatibility and migration paths.

The vision must be demonstrated through vertical slices before the ecosystem is expanded horizontally.

## 5. Non-goals

The product is not intended to:

- Make every engineering activity fully autonomous.
- Remove human approval from consequential operations.
- Guarantee perfect intent classification.
- Treat every request as requiring implementation.
- Force every experiment to become production software.
- Replace all existing developer tools with one user interface.
- Create one monolithic repository or runtime.
- Allow every component to own lifecycle or completion state.
- Load all repository documentation, memory, and skills into every task.
- Claim host, repository, or runtime interoperability without reproducible verification.
- Use documentation alone as proof that an integration works.
- Begin with a multi-repository rewrite.

## 6. Users and their expected experience

| User | Primary expectation |
|---|---|
| Developer | State the desired outcome and receive appropriate assistance without managing orchestration |
| Maintainer | Preserve project conventions, existing behavior, and maintainability |
| Reviewer | Inspect changes, findings, evidence, limitations, and unresolved risks |
| Architect or technical lead | Understand actual system structure and evaluate alternatives with evidence |
| Release or operations engineer | Control consequential delivery and operational actions |
| Security or platform administrator | Define enforceable permissions, trust boundaries, and policy |
| Ecosystem integrator | Add capabilities through versioned contracts without creating another authority |

Advanced users may inspect or constrain the selected plan, capabilities, verification strategy, and approvals. These controls must remain optional for ordinary use.

## 7. Representative developer experiences

| Developer request | Expected environment behavior |
|---|---|
| “Explain how authentication works.” | Discover relevant code and documentation, trace execution, and provide an evidence-backed explanation without modifying source |
| “Why is this API slow?” | Inspect symptoms and available measurements, identify plausible causes, and distinguish evidence from hypotheses |
| “Improve this service without changing its public API.” | Establish the current contract and baseline, make bounded improvements, and report compatibility verification separately |
| “Test whether this database is a viable alternative.” | Define a bounded experiment, record measurements and limitations, and report experimental maturity |
| “Continue from the current implementation.” | Inspect the branch, diff, tests, artifacts, and prior evidence before deciding what remains |
| “Review this pull request.” | Bind findings to the reviewed revision and integrate relevant CI evidence |
| “Upgrade dependencies and resolve compatibility issues.” | Assess compatibility, make scoped changes where authorized, and run applicable regression checks |
| “Add order cancellation.” | Discover affected domain logic, API contracts, consumers, workers, and repositories before constructing a coordinated plan |

A request may contain multiple intents. Investigation may lead to design, design to implementation, and implementation to review without starting an unrelated work session.

## 8. Product principles

### 8.1 Intent before workflow

Workflow selection follows the requested outcome and discovered context. The developer does not need to name the workflow.

Intent inference informs planning; it does not grant permissions or establish completion.

### 8.2 Start from the developer’s actual state

The environment must inspect before assuming. Existing artifacts and changes are inputs to the work, not obstacles to be removed.

### 8.3 Minimum sufficient process

The plan should contain only the stages needed to achieve and verify the requested outcome.

Unnecessary stages may be omitted. Missing evidence must not be represented as a successful stage.

### 8.4 Action-based authorization

Permissions apply to proposed actions, not merely to task labels.

One request may proceed through read-only investigation, reversible local edits, and a separately authorized consequential operation without requiring a workflow switch.

### 8.5 One governance authority

Work lifecycle, policy decisions, approval requirements, evidence acceptance, and governed completion must have one canonical authority.

Execution completion, memory observations, CI findings, and skill recommendations are inputs to that authority—not substitutes for it.

### 8.6 Progressive context

Context should be loaded in stages:

1. Request and immediate developer context.
2. Repository and project standards.
3. Relevant architecture and existing artifacts.
4. Selected skills and memory.
5. Specialist tools and bounded delegate context.

Delegates should receive only the context necessary for their assigned task plus required shared decisions and constraints.

### 8.7 Graceful degradation without silent fallback

An unavailable optional capability should reduce or limit functionality where safe.

A fallback must not:

- Bypass policy.
- Reduce authorization requirements.
- Convert missing evidence into success.
- Move work from a governed path to an ungoverned path without detection.
- Conceal the limitation from the final report.

### 8.8 Explicit maturity

Useful output does not have to be production software. Its maturity must be explicit so that experimental results are neither discarded nor overstated.

### 8.9 Inspectable automation

The developer should be able to inspect:

- The inferred intent and assumptions.
- Selected capabilities.
- The current plan.
- Actions requiring approval.
- Verification performed.
- Evidence and limitations.
- The reason work is partial, blocked, failed, or complete.

## 9. Product architecture: five cooperating planes

### 9.1 Experience plane

Includes coding assistants, IDEs, terminals, host adapters, pull-request interfaces, and conventional developer tooling.

Responsibilities:

- Accept requests and supporting inputs.
- Present progress, findings, approvals, and outcomes.
- Allow correction, cancellation, and inspection.
- Avoid independently owning governed lifecycle state.

### 9.2 Intelligence and discovery plane

Includes intent inference, repository intelligence, component cataloging, memory retrieval, architecture knowledge, and capability discovery.

Responsibilities:

- Discover relevant context.
- Identify candidate intents and affected components.
- Rank relevant capabilities.
- Provide evidence and uncertainty to orchestration.

### 9.3 Orchestration and governance plane

Includes the universal work model, adaptive plans, task dependencies, policy decisions, approval requirements, lifecycle, and outcome evaluation.

Responsibilities:

- Maintain authoritative work state.
- Construct and revise plans.
- Authorize or deny proposed actions according to policy.
- Evaluate evidence against required claims.
- Determine partial and final outcomes.

### 9.4 Execution plane

Includes execution runtimes, specialist agents, shell operations, test runners, analyzers, MCP tools, and external integrations.

Responsibilities:

- Execute bounded requests.
- Report actual actions and results.
- Produce execution checkpoints where supported.
- Avoid independently declaring governed work complete.

### 9.5 Assurance and learning plane

Includes verification, review, CI findings, release evidence, operational feedback, audit journals, and reviewed memory.

Responsibilities:

- Supply independent assurance where appropriate.
- Preserve traceable evidence.
- Propose reusable learning.
- Prevent recalled memory from becoming a substitute for current verification or policy.

These planes should cooperate through versioned contracts and explicit authority boundaries rather than unrestricted repository-to-repository dependencies.

## 10. Work status, maturity, and verification semantics

### 10.1 Work status

| Status | Meaning |
|---|---|
| Proposed | Work has been identified but not accepted for execution |
| Ready | Required initial context and prerequisites are understood |
| Active | Work is underway |
| Waiting | Work requires external information, a decision, or approval |
| Partially completed | Useful outcomes exist, but the full requested outcome has not been achieved or verified |
| Completed | The requested outcome has been achieved and its required completion claims are satisfied |
| Abandoned | Work was intentionally stopped with a recorded reason |
| Failed | Work could not be completed; any useful partial artifacts remain identifiable |

Waiting on one consequential action should not necessarily stop unrelated safe tasks.

### 10.2 Output maturity

| Maturity | Meaning |
|---|---|
| Exploratory | Understanding and evidence gathering |
| Experimental | A bounded hypothesis or approach was tested |
| Validated | The approach satisfied explicitly defined validation criteria |
| Production candidate | Prepared for production review, with remaining gates identified |
| Production | Released or operating in production according to authoritative delivery evidence |

A proof of concept may be `Completed` at `Experimental` maturity. This is a successful experiment, not an incomplete production feature.

A production implementation may remain `Partially completed` when required verification is unavailable.

### 10.3 Claim assessment

Completion evaluation must distinguish at least:

- `passed`
- `failed`
- `not_run`
- `inconclusive`
- `not_applicable`

`not_applicable` requires a rationale. `not_run` and `inconclusive` must never be presented as `passed`.

### 10.4 Cross-repository outcomes

Each affected repository or component must have its own outcome and evidence references.

The aggregate outcome must reflect unresolved dependencies. For example, a completed backend change and an unverified frontend consumer produce a partial aggregate outcome, not an unconditional success.

## 11. Governance and autonomy experience

The product should support the following action classes:

| Band | Example actions | Default product behavior |
|---|---|---|
| R0 | Read, search, inspect, explain, research, analysis, design, recommendations | Proceed within allowed scope, identifying external access or usage constraints |
| R1 | Reversible local source or documentation changes | Proceed within approved task and repository scope |
| R2 | Material architecture, migration, dependency, schema or broad refactoring changes | Inspect and plan; request a decision when policy or material trade-offs require one |
| R3 | Commit, push, pull request, release, publication, shared-history and shared-service changes | Require current passing evidence and explicit authorization according to policy |
| R4 | Deployment, destructive data operations, security-control bypass | Above the fixed R3 ceiling: denied in autonomous work (POL-09); needs the owner's explicit approval |

The bands are the Kit's (`packages/core/src/autonomy/decide.ts:22-44`; owner decision Q1, 2026-12-21). Credential access has no Kit operation kind yet.

These are action permissions, not workflow modes.

Approval should apply to the specific authorized operation and relevant scope. A materially changed operation must be reevaluated rather than inheriting an obsolete approval.

## 12. Capability discovery expectations

A discoverable capability should provide enough information to determine:

- Identity and version.
- Supported work types and stacks.
- Required inputs and produced outputs.
- Preconditions.
- Permissions and trust.
- Evidence it can produce.
- Provenance.
- Static compatibility.
- Runtime availability and health.
- Safe alternatives or limitations.

Capability resolution must apply deterministic security and compatibility constraints before relevance ranking.

An installed capability is not necessarily reachable or operational. A semantically relevant capability is not necessarily authorized.

The developer should not need to understand these details, but the selection should be inspectable.

## 13. Initial product vertical slice

The first integrated product demonstration must support these scenarios:

| Scenario | Required product demonstration |
|---|---|
| Explain existing code | Repository discovery, relevant capability selection, evidence-backed explanation, and no source modification |
| Fix an existing defect | Existing-work preservation, diagnosis, appropriate regression strategy, execution, and honest verification |
| Improve an existing implementation | Baseline understanding, bounded changes, and separate reporting of compatibility and verification |
| Create a proof of concept | Bounded experiment, recorded results and limitations, and explicit experimental maturity |
| Implement a feature | Compatibility with the governed feature path and appropriate behavioral verification without requiring manual workflow selection |
| Review a pull request | Revision-bound findings, CI evidence integration, and a shared work record |

At least one demonstrated scenario must cross multiple repositories and skill packs.

The demonstration must also include negative and degraded cases:

- An optional analysis provider is unavailable.
- A required test cannot run.
- The worktree contains unrelated developer changes.
- A consequential action requires approval.
- An approved action changes materially.
- One repository in a coordinated change fails verification.
- Execution is interrupted and resumed.

## 14. Non-functional product requirements

### Security

- Enforce permissions at execution boundaries.
- Protect credentials and sensitive context.
- Record trust and provenance for capabilities and evidence.
- Prevent delegation or fallback from expanding authority.

### Reliability

- Preserve authoritative state across supported interruptions.
- Avoid repeating consequential side effects during recovery.
- Detect stale plans and evidence when repository state changes.

### Interoperability

- Use versioned, validated contracts.
- Maintain explicit compatibility and migration policies.
- Treat MCP as an interoperability adapter, not a lifecycle-state authority.

### Observability

- Correlate requests, tasks, executions, approvals, artifacts, and evidence.
- Make limitations and capability degradation visible.
- Avoid maintaining a second authoritative lifecycle database in the event stream.

### Efficiency

- Measure context use, execution cost, latency, and unnecessary delegation.
- Prefer direct execution for simple work.
- Cache only with explicit freshness and invalidation rules.

### Portability

- Claim support only for hosts and runtimes demonstrated by reproducible acceptance tests.
- Isolate host-specific behavior behind adapters.

## 15. Success measures

The product should be evaluated using representative and held-out engineering tasks, not by counting tools, workflows, skills, or agents.

| Metric | Purpose |
|---|---|
| Intent-routing accuracy | Determine whether the environment selects suitable work objectives |
| Capability-selection quality | Determine whether selected capabilities are useful, authorized, and sufficient |
| Time to first useful result | Measure how quickly the environment provides value |
| Unnecessary blocking rate | Identify governance interruptions that do not protect a meaningful risk |
| Completion-claim reliability | Determine whether claimed outcomes are supported by evidence |
| Regression escape rate | Detect changes that break existing behavior |
| Context efficiency | Measure useful context selection and excessive context or delegation |
| Recovery success | Determine whether interrupted work resumes safely and correctly |
| Cross-repository completion quality | Detect concealed partial outcomes and contract incompatibilities |
| Developer acceptance | Measure usefulness, correctness, and maintainability of results |

Delivery metrics such as lead time, deployment frequency, change failure, recovery, and rework may be added for production usage. They should complement—not replace—task-level correctness and evidence evaluation.

Evaluations must record:

- Task and repository revisions.
- Expected outcomes.
- Available capabilities.
- Human corrections.
- Actions and approvals.
- Verification results.
- Known benchmark limitations.

## 16. Adoption strategy

The product should be introduced in dependency order:

1. **Audit and authority consolidation**  
   Verify current behavior, state ownership, completion paths, and integration gaps.

2. **Read-only orchestration slice**  
   Prove intake, context discovery, capability selection, exploration, and evidence-backed reporting.

3. **First governed write path**  
   Prove worktree preservation, scoped execution, verification, recovery, and Kit-owned outcome evaluation.

4. **Six-scenario vertical slice**  
   Demonstrate the initial product scenarios and degraded behavior.

5. **Cross-repository coordination**  
   Prove linked plans, repository-specific outcomes, and contract verification.

6. **Broader lifecycle coverage**  
   Generalize successful recipes and capability discovery rather than creating isolated commands.

7. **Production readiness and host portability**  
   Verify security, recovery, interoperability, and operational behavior for every supported claim.

Each stage requires executable acceptance evidence before its capabilities are presented as supported.

## 17. Principal product risks

| Risk | Required mitigation |
|---|---|
| Intent inference selects an unsuitable process | Preserve assumptions, allow correction, use safe exploration under ambiguity, and test routing on labeled tasks |
| Governance becomes centralized but excessively restrictive | Apply action-based policy and measure unnecessary blocking |
| Contracts become a large upfront design programme | Start with the minimum contract surface required by the vertical slices |
| Evidence produces false confidence | Bind evidence to revisions, record limitations, and evaluate claims independently of task return status |
| Catalog and capability data become stale | Record freshness, provenance, health checks, and invalidation behavior |
| Multiple agents increase cost without improving outcomes | Select the minimum sufficient capabilities and compare against direct execution |
| Event streams become another state authority | Maintain one authoritative work projection and treat events as coordination and audit records |
| Migration breaks existing users | Retain compatibility adapters and provide explicit migrations |
| Documentation outruns implementation | Mark support according to executable acceptance results |

## 18. Product acceptance criteria

The vision is successfully demonstrated only when:

1. A developer can submit a request without naming an internal workflow, skill, repository, agent, or MCP server.
2. Safe understanding and investigation work proceeds without feature-development ceremony.
3. The environment discovers and preserves existing developer work.
4. Capability selection respects compatibility, trust, availability, and permissions.
5. Verification varies appropriately by task and risk.
6. Missing verification produces visible limitations rather than fabricated success.
7. Consequential actions remain subject to enforceable authorization.
8. Experimental outputs can complete without being labeled production-ready.
9. Cross-repository work reports component and aggregate outcomes accurately.
10. Interrupted work can resume without losing authoritative state or repeating consequential side effects.
11. Existing public workflows remain compatible or have explicit migrations.
12. Every claimed integration is supported by reproducible acceptance evidence.

## 19. Open product decisions

The following decisions require later architecture and audit documents:

- Which interfaces are mandatory for the first host adapter.
- How much intent ambiguity can proceed under safe read-only assumptions.
- Which existing workflow interfaces require compatibility adapters.
- How repository and component catalog data will initially be bootstrapped.
- Where authoritative evidence metadata and large artifacts will be stored.
- Which actions require material-decision approval beyond security policy.
- How long context snapshots, events, and evidence should be retained.
- Which evaluation tasks will constitute the initial held-out suite.

These questions must not be resolved by adding undocumented implementation-specific assumptions.

## 20. Relationship to other design documents

- `UNIVERSAL_WORK_ORCHESTRATION.md` defines how requests become adaptive work.
- `WORK_INTENT_TAXONOMY.md` defines the engineering intent model.
- `CAPABILITY_DISCOVERY_AND_ROUTING.md` defines discovery, filtering, ranking, and fallback.
- `UNIVERSAL_WORK_CONTRACTS.md` defines versioned data contracts.
- `ADAPTIVE_WORKFLOW_RECIPES.md` defines reusable engineering processes.
- `DEVELOPER_CONTEXT_AND_REPOSITORY_CATALOG.md` defines repository and component intelligence.
- `CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md` defines component boundaries and communication.
- `GOVERNANCE_AND_AUTONOMY_MODEL.md` defines policy, approvals, and authority.
- `COMPLETE_DEVELOPER_LIFECYCLE_COVERAGE.md` verifies activity coverage and gaps.
- `ECOSYSTEM_MIGRATION_MAP.md` defines repository-specific changes after audit.
- `IMPLEMENTATION_ROADMAP.md` sequences delivery.
- `ACCEPTANCE_AND_EVALUATION_PLAN.md` defines executable proof and measurement.

## 21. Final product test

The central product question is:

> Can a developer provide a legitimate engineering request without knowing the internal toolchain, while the environment discovers the necessary context and capabilities, applies an appropriate engineering process, avoids unnecessary gates, preserves existing work, and provides reliable evidence of the result?

The answer must be demonstrated through working scenarios, including degraded and partial outcomes.

A successful platform is not one that always produces code or always reports completion. It is one that reliably produces the appropriate useful engineering outcome and represents that outcome accurately.

## Inspected baseline (2026-12-21)

Added after inspection of the default branches listed in [Code Baseline](CODE_BASELINE.md) §1. The text above this section was not re-read line by line; where it calls something unimplemented that this section shows on `main`, this section is the current record.

**On `main` today.** A developer can already send any request to `kit work route`, `kit_work_route` (MCP) or the Claude Code prompt hook, and get back the kind of work, its verification profile, maturity, risk ceiling, steps, skills and missing capabilities, without naming a workflow (ADR-0052; `packages/core/src/work/route.ts:112`). The route is advice: it starts nothing and authorizes nothing. What the vision adds beyond that is execution and evidence for the 21 kinds that have no governed run, cross-repository scope, and a recorded outcome.

**Canonical owner.** `agentic-sdlc-kit` (vocabulary, routes, policy, completion). Unchanged from ADR-ECO-001 and ADR-ECO-003.

**Dependencies.** ADR-0052, accepted on 2026-12-21 (Q3 in [Code Baseline](CODE_BASELINE.md) §6).

**Migration strategy.** Extend the work-intake contracts in place; no second front door.

**Acceptance criteria.**

1. The answer to the closing question of the programme brief is demonstrated by AE-01 to AE-07 (`fixtures/universal-engineering-orchestration/`), not by this document.
2. Every capability claimed here names the file that implements it, or is marked "designed".
