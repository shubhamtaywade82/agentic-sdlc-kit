# Universal Work Orchestration

**Document status:** Draft for architecture review  
**Proposed canonical owner:** `agentic-sdlc-kit`  
**Depends on:** `ECOSYSTEM_PRODUCT_VISION.md`  
**Implementation status:** Proposed; no orchestration capability is claimed to exist until demonstrated by executable acceptance scenarios  
**Evidence boundary:** Repository-specific integration and migration statements must be validated against inspected source, tests, active pull requests, and runtime behavior

## 1. Purpose

This document defines how the ecosystem converts a developer request into governed, adaptive engineering work.

It describes:

- Request intake and work identity.
- Repository and existing-work discovery.
- Candidate intent inference.
- Capability resolution.
- Adaptive plan construction.
- Policy evaluation and execution coordination.
- Evidence collection and outcome evaluation.
- Replanning, waiting, cancellation, recovery, and resumption.
- Cross-repository orchestration.
- Compatibility with existing workflow entry points.

It does not define the complete intent taxonomy, capability descriptor schema, workflow recipe catalog, or wire-format contracts. Those are defined in their respective documents.

The central orchestration rule is:

> **Orchestration determines what should happen next; execution performs bounded actions; governance determines whether those actions are permitted and whether the requested outcome has been achieved.**

## 2. Scope

Universal work orchestration must support requests that:

- Require only an answer or investigation.
- Require research, design, or experimentation.
- Modify one or more files.
- Continue existing work.
- Span multiple repositories or packages.
- Use one execution agent or several bounded delegates.
- Require human decisions or consequential-action approval.
- End successfully, partially, negatively, or unsuccessfully.
- Produce experimental output rather than production software.
- Cannot be fully verified because a capability or environment is unavailable.

### 2.1 Non-goals

The orchestration layer must not:

- Require developers to select an internal workflow mode.
- Turn every request into a feature implementation.
- Infer authorization from natural-language intent.
- Treat execution success as governed completion.
- Create another execution runtime, memory system, or host interface.
- Require a distributed microservice deployment for its first implementation.
- Require every plan to be fully known before safe work begins.
- Automatically modify or clean a developer’s working tree to simplify orchestration.
- Use an event stream as a second lifecycle-state authority.
- Replace existing workflows before compatibility and migration paths are proven.

## 3. Core concepts

| Concept | Definition |
|---|---|
| Work request | The developer’s requested outcome, supporting inputs, scope, and constraints |
| Work item | The authoritative identity and projection of one coherent engineering objective |
| Work projection | The governance-owned current view of status, plan, tasks, blockers, outcomes, and revisions |
| Context snapshot | An immutable or content-addressed view of discovered context at a particular point |
| Intent hypothesis | A candidate interpretation of the requested work, including rationale and uncertainty |
| Capability resolution | The selection and rejection of capabilities using compatibility, policy, availability, and relevance |
| Workflow recipe | A reusable planning template for a kind of engineering activity |
| Work plan | A versioned, adaptive graph of tasks, dependencies, verification requirements, and approvals |
| Work task | A bounded unit of work with an objective, scope, inputs, expected outputs, and policy requirements |
| Execution attempt | One runtime attempt to perform a task; multiple attempts may belong to one task |
| Execution result | The runtime’s report of actions, outputs, failures, checkpoints, artifacts, and limitations |
| Evidence | Traceable information supporting or challenging a claim |
| Claim assessment | The governance-owned evaluation of whether a required outcome claim is supported |
| Work outcome | The final or resumable assessment of what was achieved, verified, limited, or left unresolved |

### 3.1 Identity model

Every work item must have a stable `workId`.

Where applicable, orchestration must also correlate:

- `requestId`
- `planId` and `planRevision`
- `taskId`
- `executionId`
- `attemptId`
- `approvalId`
- `artifactId`
- `evidenceId`
- `contextSnapshotId`
- Repository and component identifiers
- Git revisions or working-tree fingerprints
- Parent and causation identifiers

A retry receives a new `attemptId`; it does not silently rewrite the previous attempt.

A replan receives a new `planRevision`; it does not erase the earlier plan or its evidence.

## 4. Architectural position

```text
Developer, coding assistant, IDE, CLI, CI, or other host
                           |
                     Host adapters
                           |
                 Work request interface
                           |
        +------------------+-------------------+
        |      Universal Work Orchestrator     |
        |                                      |
        |  Intake and work identity            |
        |  Context discovery coordination      |
        |  Intent hypothesis management        |
        |  Capability-resolution coordination  |
        |  Adaptive planning                   |
        |  Policy and approval coordination    |
        |  Execution coordination              |
        |  Evidence and claim evaluation       |
        |  Work projection and outcomes        |
        +------------------+-------------------+
             |          |           |          |
       Context and   Execution    Memory    Assurance
       capabilities  providers   providers  providers
             |          |           |          |
             +----------+-----------+----------+
                           |
               Evidence, artifacts, events,
                    progress, and outcomes
```

These are logical responsibilities, not a requirement to deploy separate services. The initial implementation may be modular and single-process.

### 4.1 Proposed authority boundaries

| Concern | Proposed authority | Permitted contribution from other components |
|---|---|---|
| Work lifecycle and status | `agentic-sdlc-kit` | Components submit facts, results, and requests |
| Plan acceptance and revision | `agentic-sdlc-kit` | Planners and recipes propose plans |
| Policy decisions and governed approvals | `agentic-sdlc-kit` and its policy configuration | Hosts present decisions; executors request authorization |
| Evidence acceptance and completion claims | `agentic-sdlc-kit` | Providers supply evidence and findings |
| Runtime processes and checkpoints | Nexum or another execution provider | Orchestration consumes execution results |
| Durable shared engineering memory | Agent Memory Kit | Memory supplies retrievable observations and reviewed lessons |
| Host interaction | Agentic Mods or another host adapter | Hosts present progress, questions, and approvals |
| Domain knowledge | Skill packs | Skills recommend practices and constraints |
| Code-analysis findings | Relevant analysis provider | Findings become evidence after validation |
| CI and pull-request findings | CI Agent or relevant provider | Findings enter the shared evidence model |
| Release publication | Designated release authority | Orchestration records delivery requirements and evidence |

No component may bypass these boundaries merely because it participates in planning or execution.

## 5. Orchestration invariants

The implementation must preserve the following invariants:

1. **Inspect before mutating.**  
   The environment must establish relevant repository and work state before changing files or assuming a clean starting point.

2. **Preserve developer work.**  
   Existing changes must not be discarded, reset, overwritten, committed, stashed, or rebased without explicit authorization.

3. **Intent is advisory.**  
   Intent inference can propose a plan but cannot grant permissions, weaken verification, or declare completion.

4. **Policy is action-based.**  
   Each proposed action is evaluated according to its actual effects and scope.

5. **One work projection exists.**  
   Execution checkpoints, memory records, CI status, and event consumers are not competing work-lifecycle authorities.

6. **Execution completion is not work completion.**  
   A successful process exit or agent response is only an execution result.

7. **Plans are versioned.**  
   Replanning preserves prior decisions, task results, and evidence.

8. **Evidence is bound to context.**  
   Verification must identify the repository revision, diff, configuration, or experiment to which it applies where relevant.

9. **Missing evidence remains missing.**  
   An unavailable test, scanner, provider, or environment cannot be converted into a passing result.

10. **Fallback cannot reduce governance.**  
    Degradation must not bypass policy, expand permissions, or conceal verification limitations.

11. **Only independent work should run concurrently.**  
    Tasks sharing mutable state require dependency, locking, partitioning, or serialization rules.

12. **Consequential retries require special care.**  
    A failed or timed-out external operation must not be blindly repeated if its actual effect is uncertain.

13. **History is not rewritten during recovery.**  
    Resumption creates new attempts and projections while preserving previous records.

14. **Useful negative results are valid outcomes.**  
    An experiment can complete successfully by disproving its hypothesis.

## 6. Request intake

### 6.1 Supported entry points

The orchestration interface should accept:

- Natural-language requests.
- File, directory, diff, log, screenshot, and document references.
- Repository, package, symbol, or path hints.
- Existing work identifiers.
- Branch, commit, pull-request, or CI-run references.
- Tickets and incident references.
- Existing specifications, plans, research, or prototypes.
- Continuation, correction, cancellation, and approval commands.

Large or sensitive inputs should be referenced through controlled artifact storage rather than copied indiscriminately into prompts and logs.

### 6.2 Intake responsibilities

Intake must:

1. Validate the request envelope and supported input types.
2. Establish or resolve `workId`.
3. Preserve the original request without destructive normalization.
4. Record the submitting actor and host.
5. Establish known scope and constraints.
6. Apply configured autonomy and budget ceilings.
7. Determine whether the request is new work, a correction, or a continuation.
8. Reject malformed or prohibited inputs without starting execution.
9. Begin safe context discovery when permitted.

Intake should not require the developer to provide a complete specification.

### 6.3 New work versus continuation

A continuation request must attempt to load:

- The existing work projection.
- Current and historical plan revisions.
- Existing task and execution results.
- Recorded approvals and their scope.
- Repository snapshots.
- Existing artifacts and evidence.
- Unresolved questions, findings, and limitations.
- Current repository state, which may differ from the recorded state.

The orchestrator must not assume that recorded state remains current.

### 6.4 Initial response to ambiguity

Low-confidence intent inference should not automatically block safe work.

The orchestrator should distinguish:

| Ambiguity | Appropriate behavior |
|---|---|
| Which files explain a behavior | Begin bounded read-only discovery |
| Whether the developer wants analysis or modification | Perform analysis first; do not modify until sufficiently established |
| Which production system should receive a destructive action | Require clarification |
| Whether an experiment must be production-ready | Run only an appropriately bounded experiment or ask when material |
| Which of several incompatible outcomes is desired | Ask a focused question before constructing a consequential plan |

Questions should be asked only when their answers materially affect safety, scope, cost, or the requested outcome.

## 7. End-to-end orchestration lifecycle

### 7.1 Stage overview

| Stage | Primary output | May it mutate source by default? |
|---|---|---|
| Intake | Validated work request and work identity | No |
| State discovery | Repository and existing-work snapshots | No |
| Intent assessment | Candidate intents, assumptions, and uncertainties | No |
| Capability resolution | Selected capabilities and explicit rejections or limitations | No |
| Planning | Versioned work plan and verification profile | No |
| Policy preflight | Allowed actions, denials, and approval requirements | No |
| Execution | Execution results, artifacts, and new evidence | Only within authorized task scope |
| Evaluation | Claim assessments and remaining work | No |
| Replanning | A new plan revision when required | No |
| Outcome | Completed, partial, failed, abandoned, or waiting report | No |

### 7.2 State discovery

Context discovery should establish, as available and permitted:

- Repository identity and root.
- Current branch and base revision.
- Staged, unstaged, and untracked changes.
- Relevant workspaces and packages.
- Project instructions and standards.
- Existing specifications, ADRs, plans, and work records.
- Relevant source and test structure.
- Available CI, analysis, and verification providers.
- Existing pull requests or incidents referenced by the request.
- Prior work and memory relevant to the current objective.

Discovery must be progressive. It should not scan every accessible repository or retrieve all memory before establishing relevance.

### 7.3 Intent assessment

The intent resolver produces one or more hypotheses containing:

- Primary objective.
- Secondary objectives.
- Requested deliverable.
- Whether modification was explicitly requested.
- Known maturity target.
- Relevant constraints.
- Confidence and rationale.
- Assumptions used for planning.
- Questions that would materially change the plan.

Intent assessment is not restricted to one permanent label. A request may begin with investigation and later add implementation.

### 7.4 Capability resolution

Resolution must occur in this order:

1. Determine required input and output types.
2. Filter by stack, repository, and contract compatibility.
3. Filter by trust, permissions, and policy.
4. Check runtime availability where execution is imminent.
5. Rank remaining candidates by relevance and cost.
6. Select the minimum sufficient set.
7. Record rejected candidates and degradation.
8. Revalidate availability and authorization before dispatch.

Semantic ranking must not override deterministic compatibility or security constraints.

### 7.5 Plan construction

A plan should include only the tasks needed for the current objective.

Each task should define, where applicable:

- Objective and expected output.
- Repository and path scope.
- Input context snapshots and artifacts.
- Dependencies.
- Required capability characteristics.
- Permitted action class.
- Verification or evidence expectations.
- Approval requirements.
- Execution budget and timeout.
- Retry and recovery behavior.
- Conditions that would require replanning.

The plan may be a single task. A codebase explanation does not need an artificial task graph.

### 7.6 Policy preflight

Policy preflight evaluates:

- Whether the requested work is permitted.
- Whether selected capabilities are trusted and compatible.
- Which tasks can proceed immediately.
- Which actions need additional approval.
- Whether requested credentials, network access, or external targets are allowed.
- Whether plan scope exceeds the developer’s constraints.

A plan may be partially executable. Approval for one task should not block unrelated safe tasks unless a dependency requires it.

### 7.7 Execution and observation

The execution coordinator:

1. Selects ready tasks.
2. Revalidates repository state and policy.
3. Creates an execution request with bounded context and authority.
4. Dispatches it to an appropriate provider.
5. Records attempts, progress, checkpoints, and cancellation.
6. Validates and ingests the execution result.
7. Associates artifacts and evidence with the correct task and revision.
8. Determines whether execution changed the plan or repository state.

### 7.8 Evaluation and replanning

Evaluation compares:

- The requested outcome.
- The current plan.
- Required completion claims.
- Actual artifacts and actions.
- Evidence and its limitations.
- New findings.
- Repository changes.
- Outstanding approvals or external dependencies.

The orchestrator then chooses one of:

- Continue with existing ready tasks.
- Wait for external input or authorization.
- Replan because material facts changed.
- Return a partial outcome.
- Complete the work.
- Fail the work while preserving useful artifacts.
- Abandon the work at the developer’s request or according to explicit policy.

## 8. Conceptual orchestration algorithm

```text
orchestrate(input):
    request = validateAndNormalize(input)
    work = loadContinuation(request) or createWork(request)

    while work is not terminal:
        currentState = discoverRequiredState(work)
        recordContextSnapshot(currentState)

        if requestWasCorrected or workNeedsIntentAssessment:
            intents = inferCandidateIntents(request, currentState)
            recordIntentAssessment(intents)

        capabilities = resolveCapabilities(work, intents, currentState)
        plan = createOrRevisePlan(work, intents, capabilities, currentState)
        policyResult = preflight(plan, currentState)
        recordPlanAndPolicyDecisions(plan, policyResult)

        readyTasks = selectIndependentReadyTasks(plan, policyResult)

        if readyTasks is empty:
            if externalBlockersExist:
                recordWaitingOrPartialOutcome()
                return currentOutcome()
            if planCannotProgress:
                recordFailureOrPartialOutcome()
                return currentOutcome()

        results = executeWithinBudgetsAndCancellation(readyTasks)
        ingestResultsEvidenceAndArtifacts(results)

        assessment = evaluateRequiredClaims(work, plan, results)

        if materialChangeRequiresReplan(assessment, currentState):
            continue with a new plan revision

        if furtherSafeWorkExists(assessment):
            continue

        return deriveAndRecordOutcome(work, assessment)
```

The implementation must also enforce:

- Cancellation checks.
- Replanning and execution budgets.
- Maximum retry policy.
- Stale-state detection.
- Human corrections.
- Persistent state transitions.
- Side-effect uncertainty handling.

This pseudocode describes control flow, not a mandated implementation language or deployment model.

## 9. Work and task state

### 9.1 Work status

The product-level statuses are:

- `Proposed`
- `Ready`
- `Active`
- `Waiting`
- `Partially completed`
- `Completed`
- `Abandoned`
- `Failed`

These statuses summarize the work; they do not replace task state, blockers, or claim assessments.

`Waiting` should be used when no useful safe progress remains without external input. If unrelated tasks are still executing, the work may remain `Active` with a recorded blocker.

### 9.2 Task status

A task may use a more execution-oriented state model:

| Task state | Meaning |
|---|---|
| Pending | Defined but dependencies are not ready |
| Ready | Dependencies are satisfied and dispatch is possible |
| Blocked | Policy, input, environment, or another issue prevents dispatch |
| Running | At least one execution attempt is active |
| Waiting | Execution or task progress requires external input |
| Succeeded | The task’s execution objective was achieved |
| Failed | The task could not achieve its execution objective |
| Skipped | Intentionally omitted with a recorded reason |
| Cancelled | Stopped before successful completion |

A succeeded task does not necessarily satisfy every work-level claim associated with it.

A skipped verification task does not imply successful verification.

### 9.3 State-transition rules

State transitions must:

- Be accepted only by the work-projection authority.
- Include the expected projection revision.
- Use idempotency protection for repeated requests.
- Preserve previous transitions in history.
- Reject stale or invalid transitions.
- Record the actor and reason.
- Avoid losing task results during plan revision.

Optimistic concurrency or an equivalent mechanism should prevent two hosts or recovery processes from overwriting each other’s updates.

### 9.4 Terminal outcomes and continuation

A completed work item should not be silently reopened because new evidence arrived. New scope normally creates a linked work request or an explicit new work revision.

Failed, abandoned, and partially completed work may be continued through an explicit continuation operation that:

- Preserves the earlier outcome.
- Reassesses current repository state.
- Determines which evidence remains valid.
- Creates a new plan revision.
- Prevents repetition of completed consequential side effects.

## 10. Existing-work adoption

Existing-work adoption is a required orchestration capability, not an optional convenience.

### 10.1 Discovery inventory

Before planning modifications, inspect relevant:

- Active branches and base revisions.
- Staged and unstaged diffs.
- Untracked files within scope.
- Merge or rebase state.
- Partially implemented behavior.
- Existing tests and known failures.
- Existing specifications and task records.
- Open pull requests and CI runs.
- Prior execution checkpoints.
- Existing artifacts and verification evidence.

### 10.2 Ownership classification

Existing changes should be treated as:

| Classification | Orchestration behavior |
|---|---|
| Clearly relevant to the request | Preserve and incorporate after inspection |
| Clearly unrelated | Avoid modifying or including them in task output |
| Uncertain | Treat as developer-owned and avoid destructive assumptions |
| Generated by the current work item | Track through actions, artifacts, and execution identity |
| Conflicting with the requested change | Surface the conflict and plan a safe resolution |

The orchestrator must not claim ownership of all working-tree changes merely because they existed when work began.

### 10.3 Baseline behavior

Where feasible:

- Run or inspect relevant baseline checks before modification.
- Record pre-existing failures separately.
- Establish public contracts that must be preserved.
- Record the base revision and relevant diff fingerprint.
- Avoid treating an already failing check as a regression caused by the current work.

If a baseline cannot be established, record that limitation and adjust the strength of subsequent claims.

### 10.4 Prohibited convenience operations

The orchestrator must not automatically use operations such as:

- `git reset --hard`
- `git clean`
- Broad checkout or restore of developer files
- Unrequested stash application or removal
- Force-pushing
- Rewriting shared history
- Deleting unmerged branches
- Overwriting unrelated files

These operations require their own policy evaluation and, where consequential, explicit authorization.

## 11. Adaptive planning and replanning

### 11.1 Recipe selection

A workflow recipe proposes:

- Initial task patterns.
- Default read-only or write behavior.
- Expected artifacts.
- Common verification claims.
- Typical decision points.
- Optional stages.
- Appropriate maturity assumptions.

The orchestrator adapts the recipe to the request and discovered state. A recipe is not a mandatory state machine.

### 11.2 Plan minimization

The planner should ask:

1. What useful outcome was requested?
2. What is already known or completed?
3. What remains uncertain?
4. What is the smallest safe next step?
5. What evidence is necessary to support the expected result?
6. Which actions actually require approval?
7. Can the work be completed without delegation or modification?

A research request may require only discovery, analysis, and a report. A defect fix may require reproduction, modification, regression verification, and review. A production feature may require a broader plan.

### 11.3 Replanning triggers

Replanning is appropriate when:

- The developer corrects the objective or constraints.
- Investigation reveals a defect, security issue, or missing requirement.
- A capability required by the plan becomes unavailable.
- Repository state changes materially.
- A task produces evidence inconsistent with prior assumptions.
- A cross-repository dependency is discovered.
- Verification fails.
- A requested action requires a new decision.
- The planned approach exceeds budget or scope.
- An existing artifact makes planned work unnecessary.

### 11.4 Replanning rules

A new plan revision must:

- Reference the previous revision.
- Explain why it was created.
- Preserve completed task and attempt history.
- Identify added, removed, changed, and retained tasks.
- Reevaluate affected policy decisions.
- Identify approvals invalidated by material action changes.
- Mark evidence stale only where its applicability actually changed.
- Avoid restarting completed work solely because the plan representation changed.

Repeated replanning without progress must trigger budget control, a focused question, or a partial outcome rather than an unbounded loop.

## 12. Execution coordination

### 12.1 Execution request

Conceptually, an execution request must carry:

- Work, task, execution, and attempt identifiers.
- Plan revision.
- Bounded objective.
- Context snapshot and artifact references.
- Repository and component scope.
- Base revisions or working-tree fingerprints.
- Selected capability identity and version.
- Permitted operations and explicit denials.
- Approval references where required.
- Execution budget and timeout.
- Expected outputs.
- Recovery and checkpoint requirements.
- Idempotency or side-effect information.

The executor receives only the context necessary for its task plus mandatory shared constraints and decisions.

### 12.2 Execution result

An execution result should report:

- Actual execution status.
- Actions performed.
- Files or external resources affected.
- Resulting revisions or fingerprints.
- Artifacts produced.
- Evidence references.
- Runtime checkpoints.
- Findings and errors.
- Side effects whose completion is certain or uncertain.
- Limitations.
- Recommended next steps, treated as advisory.

The execution provider must not set the authoritative work status to `Completed`.

### 12.3 Policy enforcement at dispatch and action time

Policy must be checked:

- During plan preflight.
- Immediately before execution dispatch.
- Before a consequential action when its exact payload and target are known.
- Again when material scope, revision, payload, or target changes.

An approval for “deploy the reviewed artifact” is not a blanket approval for arbitrary future deployments.

### 12.4 Delegation

Direct execution should be the default for simple work.

A specialist delegate is appropriate when it provides a clear benefit, such as:

- Independent review.
- Isolated experimentation.
- Repository-specific implementation.
- Parallel independent research.
- Specialized analysis or verification.

Each delegate must receive:

- A bounded objective.
- Explicit scope and exclusions.
- Required shared decisions.
- A limited context pack.
- Minimum necessary permissions.
- Expected structured outputs.

Delegation must not create hidden lifecycle state or an uncontrolled chain of further delegates.

### 12.5 Retry and side-effect safety

Retries must distinguish:

| Operation type | Retry behavior |
|---|---|
| Idempotent read | Retry according to normal transient-error policy |
| Reproducible local analysis | Retry if resources and determinism permit |
| Local reversible write | Retry only after checking current state and prior attempt effects |
| Test or build execution | Retry according to flaky-test and resource policy without hiding inconsistent results |
| External side effect | Determine actual state before retrying |
| Publication, deployment, or destructive action | Do not automatically retry when the effect is uncertain |

Repeated flaky-test passes must not be used to erase evidence of nondeterminism.

## 13. Evidence evaluation and outcome derivation

### 13.1 Required claims

The plan or recipe should identify claims needed to support the requested outcome.

Examples:

- The explanation is grounded in identified source and configuration.
- The defect was reproduced or reproduction limitations are explicit.
- A regression check exercises the corrected behavior.
- Relevant checks pass on the resulting change.
- Public API compatibility was evaluated.
- The experiment tested the stated hypothesis.
- The pull-request findings apply to the reviewed revision.
- Each affected repository has a separately assessed outcome.

Claims must be proportional to the request and risk.

### 13.2 Evidence validation

Before accepting evidence, the orchestrator should assess:

- Schema and contract validity.
- Producer identity and capability version.
- Timestamp and correlation.
- Repository and revision binding.
- Input and environment identity where relevant.
- Command or method used.
- Actual result versus reported summary.
- Trust and provenance.
- Freshness.
- Limitations and inconclusive results.

Evidence may remain useful even when insufficient for completion. It should not be discarded merely because it cannot support a stronger claim.

### 13.3 Claim states

| State | Meaning |
|---|---|
| `passed` | Available evidence satisfies the defined claim |
| `failed` | Evidence contradicts the claim |
| `not_run` | Required evaluation was not performed |
| `inconclusive` | Evaluation occurred but cannot establish the claim |
| `not_applicable` | The claim does not apply, with a recorded rationale |

`not_applicable` must not be used to bypass required policy or verification merely because it is inconvenient.

### 13.4 Outcome rules

#### Completed

Work may be marked `Completed` only when:

- The requested deliverable or investigation outcome exists.
- Required completion claims are satisfied or legitimately not applicable.
- No unresolved required task or approval remains.
- Repository-specific outcomes satisfy the aggregate requirement.
- The reported maturity matches the evidence.
- Limitations do not invalidate the completion claim.

#### Partially completed

Use `Partially completed` when useful results exist but:

- A required component remains unfinished.
- Required verification was unavailable or inconclusive.
- A dependent repository or consumer is unresolved.
- A consequential action remains unauthorized.
- Only part of the requested scope was addressed.

#### Failed

Use `Failed` when the primary objective could not be achieved and the work cannot currently make useful progress. Useful artifacts and negative findings must still be reported.

#### Abandoned

Use `Abandoned` when work is intentionally stopped, with the reason and resulting repository state recorded.

### 13.5 Task-independent completion evaluation

A plan with all tasks marked `Succeeded` may still be incomplete if:

- Verification evidence is stale.
- The resulting artifact was not assessed.
- A required cross-repository consumer was not checked.
- An agent reported success without producing the required output.
- The request was misunderstood.

Conversely, a negative experimental result can satisfy the experiment’s completion criteria.

## 14. Cross-repository orchestration

### 14.1 Component workstreams

Cross-repository work must maintain:

- One overall work identity.
- A workstream for each affected repository or deployable component.
- Repository-specific context snapshots.
- Repository-specific plan tasks and outcomes.
- Explicit contract and dependency relationships.
- Integration-level claims where necessary.

### 14.2 Planning dependencies

The orchestrator should identify:

- Canonical domain and data ownership.
- API and event producers and consumers.
- Shared schemas and generated contracts.
- Frontend or downstream consumers.
- Background jobs and asynchronous behavior.
- Build, test, and release dependencies.
- Required compatibility or migration sequencing.

Independent investigation may run in parallel. Dependent writes must respect compatibility and ordering requirements.

### 14.3 Aggregate outcome

There is no assumed atomic completion across repositories.

If one component is complete and another is unverified, the aggregate work is partial.

If a backend contract changes but consumers have not been updated or verified, the work must not be reported as a fully completed coordinated change.

Publication, merge, deployment, and rollback remain separately governed operations.

## 15. Waiting, cancellation, and recovery

### 15.1 Waiting

A waiting record must identify:

- The exact blocker.
- The affected tasks.
- Required input, decision, or approval.
- Whether other work can proceed.
- Current artifacts and repository state.
- Safe continuation conditions.

### 15.2 Cancellation

Cancellation must:

- Stop further dispatch.
- Request cooperative cancellation of active executions.
- Record attempts that cannot be stopped immediately.
- Avoid assuming that external side effects were rolled back.
- Preserve artifacts and evidence.
- Report the resulting working-tree and external state.

Cancellation is not automatically equivalent to repository cleanup.

### 15.3 Recovery

After interruption, recovery must:

1. Load the authoritative work projection.
2. Inspect runtime checkpoints without treating them as lifecycle authority.
3. Reconcile actual repository and external state.
4. Identify completed, uncertain, and incomplete attempts.
5. Revalidate policy and approvals.
6. Determine evidence freshness.
7. Create a recovery plan revision if needed.
8. Resume only safe remaining work.

### 15.4 Uncertain side effects

If an executor fails after requesting a deployment, publication, or other consequential action, the orchestrator must record the effect as uncertain until independently established. It must not blindly repeat or roll back the operation.

## 16. Graceful degradation

| Condition | Required behavior |
|---|---|
| Optional code-intelligence provider unavailable | Use safe alternative inspection if adequate; disclose reduced analysis depth |
| Memory provider unavailable | Continue without recalled memory; do not treat memory as current evidence |
| Catalog unavailable | Use explicitly supplied or locally discovered scope; limit automatic cross-repository claims |
| Tests unavailable | Continue authorized implementation where appropriate; leave relevant claims unverified |
| CI provider unavailable | Perform available local checks; record CI as not run or unavailable |
| Intent confidence low | Proceed only with safe, reversible discovery or ask a focused question |
| Policy provider unavailable | Do not assume permission; pause actions whose authorization cannot be established |
| Repository state changed | Reconcile changes, invalidate stale execution assumptions, and replan |
| Required trusted capability unavailable | Do not substitute an unreviewed capability merely to maintain progress |
| Event transport unavailable | Preserve authoritative state and buffer or record events according to local durability policy |

Degradation must be visible in the final outcome whenever it affects completeness, confidence, or verification.

## 17. Events and observability

### 17.1 Event purpose

Work events support:

- Progress presentation.
- Cross-process notification.
- Audit history.
- Evidence correlation.
- Recovery diagnostics.
- Evaluation and metrics.

They do not independently authorize actions or define the current work state.

### 17.2 Representative events

- `work.requested`
- `work.intent.assessed`
- `work.context.discovered`
- `work.capabilities.resolved`
- `work.plan.created`
- `work.plan.revised`
- `work.task.started`
- `work.task.progressed`
- `work.approval.requested`
- `work.approval.resolved`
- `work.execution.completed`
- `work.artifact.recorded`
- `work.evidence.recorded`
- `work.claim.assessed`
- `work.waiting`
- `work.partially_completed`
- `work.completed`
- `work.failed`
- `work.abandoned`

### 17.3 Event delivery requirements

Event consumers must tolerate:

- Duplicate delivery.
- Out-of-order delivery where transport semantics permit it.
- Replay.
- Stale plan or projection revisions.
- Missing optional consumers.

The initial implementation may use an append-only local journal and transactional outbox. A message broker is not a prerequisite for the vertical slice.

## 18. Developer interaction

### 18.1 Default interaction

The developer should not be shown every internal routing decision.

Default progress should communicate:

- The understood objective.
- Material assumptions.
- Useful discoveries.
- Actions being taken.
- Decisions or approvals actually needed.
- Verification results.
- Limitations and remaining work.

### 18.2 Inspection controls

Advanced interfaces may expose:

- Intent hypotheses and confidence.
- Selected and rejected capabilities.
- Current plan revision and task graph.
- Execution attempts.
- Evidence and claim assessments.
- Policy decisions.
- Repository-specific outcomes.
- Recovery state.

### 18.3 Approval presentation

An approval request should show:

- The exact proposed action.
- Repository, resource, and external target.
- Relevant diff or payload.
- Expected effects.
- Material risks.
- Whether effects are reversible.
- Scope and expiration of the approval.

Approval is authorization, not evidence that the action is technically correct.

### 18.4 Final report

A final or partial report should include:

- Requested outcome.
- Result and maturity.
- Findings or artifacts produced.
- Files and repositories changed.
- Verification table with claim states.
- Pre-existing failures distinguished from new failures.
- Unavailable capabilities and degraded analysis.
- Unresolved risks and blockers.
- Actions not performed, such as merge, deployment, or publication.
- Continuation or resume identifier where useful.

## 19. Compatibility with existing workflows

The orchestration layer should initially act as a facade and adapter over existing governed workflows rather than replacing them immediately.

### 19.1 Compatibility approach

1. Preserve existing public entry points during migration.
2. Map explicit legacy requests to corresponding intents and recipes where appropriate.
3. Allow existing workflow engines to execute as bounded recipe implementations.
4. Route their outputs through common evidence and outcome evaluation.
5. Maintain identity mapping between legacy run IDs and universal work IDs.
6. Prevent legacy and universal paths from independently mutating the same work projection.
7. Measure inferred routing in shadow mode before enabling automatic write execution.

### 19.2 Explicit mode compatibility

A developer who explicitly selects an existing mode should retain that behavior, subject to current policy.

Automatic intent routing is the default for developers who do not select a mode; it does not require removing expert controls.

### 19.3 Migration safety

During migration:

- There must be only one active writer for a work projection.
- A fallback must not bypass new or existing governance.
- Rollback may disable automatic orchestration while preserving the same governed execution and completion boundaries.
- Existing evidence must not be relabeled as satisfying new claims without evaluation.
- Current workflow behavior must be established through repository inspection before writing adapters.

## 20. Initial implementation slices

### Slice O1 — Read-only orchestration

Implement:

- Work request intake.
- Work identity and projection storage.
- Repository snapshotting.
- Minimal capability discovery.
- Candidate intent recording.
- One exploration or explanation recipe.
- Evidence-backed answer generation.
- Basic final reporting.

Prove:

- No workflow-mode selection is required.
- No source files are modified.
- No specification or TDD stage is introduced.
- Source evidence and limitations are reported.
- Optional-provider failure degrades gracefully.

### Slice O2 — First governed write path

Implement:

- Existing-work adoption.
- Plan revisions.
- Execution requests and results.
- Action-level policy checks.
- Defect investigation and regression-verification claims.
- Revision-bound evidence.
- Partial outcomes.
- Basic interruption recovery.

Prove:

- Existing developer changes are preserved.
- Pre-existing failures are distinguished from new failures.
- Missing tests do not become passing evidence.
- Execution success alone cannot complete the work.
- Recovery does not repeat completed side effects blindly.

### Slice O3 — Legacy workflow compatibility

Implement:

- Adapter for an existing governed feature path.
- Identity and evidence mapping.
- Common outcome evaluation.
- Shadow routing comparison.

Prove:

- Existing explicit entry points remain usable.
- The feature path retains suitable behavioral verification.
- No second lifecycle authority is introduced.

### Slice O4 — Review and cross-repository coordination

Implement:

- Revision-bound PR findings.
- CI evidence ingestion.
- Component workstreams.
- Aggregate partial outcomes.
- At least one cross-repository and cross-skill-pack scenario.

Prove:

- A failed or unverified component prevents unconditional aggregate completion.
- Findings apply to the correct reviewed revision.
- Independent safe tasks can continue when another component is blocked.

## 21. Orchestration acceptance criteria

The orchestration design is acceptable only when executable scenarios demonstrate that:

1. A legitimate request can enter without an internal workflow selection.
2. Read-only tasks do not incur feature-development ceremony.
3. Multiple related objectives can share one work context.
4. Existing uncommitted changes are discovered and preserved.
5. The plan uses existing completed work where valid.
6. Capability selection respects compatibility, trust, availability, and permissions.
7. Plans can be revised without erasing history.
8. Independent tasks can execute concurrently without uncontrolled write conflicts.
9. Each execution attempt is correlated with its task and plan revision.
10. Policy is reevaluated when a material action changes.
11. Execution results do not independently set governed completion.
12. Evidence is revision-bound where relevant.
13. Unavailable verification produces explicit claim states and limitations.
14. An experimental negative result can complete at experimental maturity.
15. A cross-repository unresolved component produces a partial aggregate outcome.
16. Waiting on approval does not unnecessarily stop unrelated safe work.
17. Cancellation and recovery preserve actual repository and side-effect state.
18. Retries do not blindly repeat uncertain consequential actions.
19. Existing workflow compatibility does not create another work-state authority.
20. Final reports distinguish performed, verified, unverified, and not-performed actions.

## 22. Metrics

The initial orchestration implementation should measure:

- Percentage of requests correctly routed without developer correction.
- Frequency of unsafe or materially incorrect routing.
- Number of unnecessary clarification and approval interruptions.
- Time to first useful result.
- Plan size relative to task complexity.
- Number and causes of replans.
- Context bytes and memory records used per task.
- Direct-execution versus delegated-execution cost and quality.
- Percentage of completion claims supported by accepted evidence.
- Frequency of stale evidence being correctly rejected.
- Recovery success and duplicate-side-effect incidents.
- Partial outcomes incorrectly presented as complete.
- Existing-work preservation violations.
- Cross-repository dependency-detection accuracy.

Metrics must be segmented by task family and risk. A single aggregate routing score would conceal important failure modes.

## 23. Dependencies on other documents

| Document | Required orchestration input |
|---|---|
| `WORK_INTENT_TAXONOMY.md` | Intent labels, multi-intent composition, ambiguity, and routing examples |
| `CAPABILITY_DISCOVERY_AND_ROUTING.md` | Descriptor, health, filtering, ranking, and fallback behavior |
| `UNIVERSAL_WORK_CONTRACTS.md` | Schemas, versioning, identity, persistence, and validation rules |
| `ADAPTIVE_WORKFLOW_RECIPES.md` | Recipe structure, claims, optional stages, and completion criteria |
| `DEVELOPER_CONTEXT_AND_REPOSITORY_CATALOG.md` | Repository snapshots, component relationships, freshness, and discovery |
| `CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md` | Component adapters, authority boundaries, and communication |
| `GOVERNANCE_AND_AUTONOMY_MODEL.md` | Policy evaluation, approval binding, and fail-closed behavior |
| `ECOSYSTEM_MIGRATION_MAP.md` | Existing workflow adapters and repository-specific migration |
| `ACCEPTANCE_AND_EVALUATION_PLAN.md` | Executable scenarios, fixtures, measurements, and release gates |

## 24. Open design decisions

The following require implementation design and repository audit:

- Whether the first work projection uses embedded storage, existing Kit persistence, or another local store.
- Exact working-tree fingerprinting and performance strategy.
- Which existing workflow path is safest for the first compatibility adapter.
- Minimum durable event-journal requirements.
- Recovery semantics for each supported execution provider.
- How much context discovery can occur before intent confidence is established.
- Default execution, replanning, and delegation budgets.
- Which plan changes invalidate existing approvals.
- Evidence-retention and artifact-storage policy.
- Concurrency controls for tasks touching shared generated files or workspaces.
- Which outcomes can be resumed in place and which require linked new work.

These decisions should be resolved through the smallest working vertical slices rather than through additional speculative abstraction.

## 25. Summary

Universal work orchestration is a governed control loop, not a larger feature workflow.

It repeatedly:

1. Observes the current request and engineering state.
2. Establishes candidate objectives and uncertainties.
3. Resolves minimum sufficient capabilities.
4. Creates or revises a proportional plan.
5. Executes only authorized tasks.
6. Collects actual results and evidence.
7. Evaluates required claims.
8. Continues, waits, replans, or reports an honest outcome.

Its success depends less on the number of supported workflow labels than on four demonstrated behaviors:

- Safe work starts without unnecessary ceremony.
- Existing developer work is adopted rather than overwritten.
- Execution and governance remain distinct.
- Completion and partial completion are derived from evidence rather than process completion.

## Inspected baseline (2026-12-21)

Added after inspection of the default branches listed in [Code Baseline](CODE_BASELINE.md) §1. The text above this section was not re-read line by line; where it calls something unimplemented that this section shows on `main`, this section is the current record.

**On `main` today.** The intake half exists: `classifyWork` (`packages/core/src/work/classify.ts:281`) → `WORK_RECIPES` (`packages/core/src/work/recipes.ts:19`) → starting point → stack detection → `selectSkills` (`packages/core/src/work/capabilities/select.ts:56`) → platform capabilities (`capabilities/platform.ts`) → `WorkRouteSchema` (`packages/contracts/src/work/index.ts`). For read-only kinds, `kit work readonly start` and `verify` prove the tree did not change and check `path:line` citations (UEO-001, `packages/core/src/work/tree-digest.ts`, `citations.ts`). Governed execution exists for `feature` and `fix` only. No component on `main` consumes a route to drive execution: Mods does not call it (`agentic-mods` has no `kit work route` caller) and Nexum re-classifies requests itself (`nexum` `src/orchestration/complexity.ts:37`).

**Canonical owner.** Kit for routing and completion; Nexum for execution; Mods for presentation.

**Dependencies.** `WorkOutcome` (missing, [Code Baseline](CODE_BASELINE.md) §4); Nexum depending on the published contracts (D-04).

**Migration strategy.** Make the route the input to execution: Mods shows it at prompt submit, Nexum takes it instead of classifying, and the Kit records an outcome against it.

**Acceptance criteria.**

1. One route produced by `routeWork` is the only classification any governed or recorded path uses (no second classifier on a governance path; D-02).
2. A read-only route can end with a recorded outcome "completed, exploratory" backed by `kit work readonly verify` exit 0.
3. A route for a kind without a governed run never starts one (ADR-0052 decision 6 stays true).
