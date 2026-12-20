<!--
chat: Universal Engineering Orchestration Architecture
msg: 35 of 37
role: assistant
model: kimi-k3.1-pro
section: content
chars: 34471
-->

Below is a **tool-neutral prompt pack** for Claude Code, OpenCode, Agy, and similar coding agents.

Use the prompts **sequentially and one work package at a time**. Do not paste the entire set into an agent and ask it to complete the programme in one session.

Before using them, replace:

- `<DOCS_DIR>` — directory containing the README and 13 documents.
- `<REPO>` — repository being audited or changed.
- `<WORKSPACE>` — directory containing the relevant repository checkouts.
- `<WP_ID>` — work-package identifier.
- `<FIXTURE>` — selected acceptance fixture.
- `<PROVIDER>` — provider, runtime, host, or adapter being integrated.

If the agent cannot access the required repositories, it must report that limitation rather than infer behavior from documentation.

## Recommended usage

1. Start every new workspace with **Prompt 0**.
2. Use **Prompt 1** separately for each repository requiring a D0 audit.
3. Execute only one implementation prompt at a time.
4. After each implementation prompt, run **Prompt V — Independent verification** in a fresh session.
5. Use **Prompt G — Gate review** before advancing the roadmap or changing support status.
6. Use read-only/plan mode for audits and reviews where your tool supports it.
7. Do not provide production credentials or permit live release/deployment operations for these prompts.

---

# 1. Bootstrap and work selection

## Prompt 0 — Bootstrap the workspace and select the next work package

```text
You are starting a new work session on the Universal Engineering Orchestration programme.

The architecture documents are located at:
<DOCS_DIR>

The available repository workspace is:
<WORKSPACE>

Read <DOCS_DIR>/README.md first. Follow its AI agent operating contract.

This initial assignment is inspection and work selection only. Do not modify source code, contracts, stored state, or support declarations.

Tasks:

1. Locate and read all applicable repository instructions and contributor standards.
2. Establish which repositories, branches, documents, and acceptance records are actually accessible.
3. Inspect current repository states using safe read-only operations, including branches, commit SHAs, and uncommitted changes.
4. Locate existing audit records, work packages, fixtures, acceptance runs, and support declarations.
5. Determine the earliest unmet roadmap gate from current executable evidence. Do not infer progress from completed documents, implemented classes, or task counts.
6. Identify any missing repository, provider, host, CI, or permissions access.
7. Recommend exactly one next work package or confirmed containment issue.
8. Identify the documents and acceptance scenarios that work package requires.
9. State what must remain outside its scope.

Do not execute repository-defined build, install, test, code-generation, or deployment scripts during this bootstrap step unless already explicitly permitted for this session.

Return:

- Accessible repositories and revisions.
- Existing worktree changes that must be preserved.
- Current acceptance evidence and its freshness.
- Missing access and unverified assumptions.
- Current roadmap stage.
- The single recommended next work package.
- Its dependencies, acceptance scenarios, non-goals, and rollback requirements.
- Whether the programme should proceed, remain read-only, remain in shadow mode, or resolve an audit/access blocker first.

Stop after this report.
```

## Prompt 1 — Default “next bounded work package” prompt

Use this when you do not want to select a stage-specific prompt manually.

```text
Read <DOCS_DIR>/README.md and follow its AI agent operating contract.

Select and execute exactly one ready work package that advances the earliest unmet roadmap gate.

Before implementation:

1. Confirm that the work package's dependencies have current acceptance evidence.
2. Inspect current source, tests, public interfaces, consumers, stored state, and existing worktree changes.
3. Inspect relevant active PRs separately if access is available.
4. Establish baseline checks and record pre-existing failures.
5. Define the work package's non-goals, positive assertions, negative assertions, degraded behavior, recovery requirements, and rollback behavior.
6. Stop and request a decision if material scope, authorization, or target ambiguity remains.

Implement the smallest useful behavioral change using repository conventions and test-first development for platform behavior.

Do not:

- Implement unrelated roadmap stages.
- Reset, clean, overwrite, stash, or otherwise discard existing developer work.
- Add contracts, providers, agents, recipes, or infrastructure without a current consumer.
- Bypass policy through fallback, retry, recovery, delegation, a shell, or a legacy path.
- Merge, publish, deploy, change release tags, access production credentials, or perform destructive Git operations.
- Convert missing verification into passing evidence.

After implementation, run all relevant authorized checks and report the outcome using the work-package report format in the README.

If required acceptance evidence is unavailable, return partial or unverified completion rather than claiming completion.
```

---

# 2. D0 — Audit and fixture prompts

## Prompt 2 — Audit one repository

Repeat separately for `agentic-sdlc-kit`, `nexum`, `agentic-mods`, `agent-memory-kit`, relevant skill packs, `ci-agent`, analysis providers, and other first-slice components.

```text
Perform a source-grounded D0 audit of:

Repository: <REPO>
Audit purpose: <FIRST-SLICE OR AUTHORITY QUESTION>

Follow the audit requirements in:
- <DOCS_DIR>/ECOSYSTEM_MIGRATION_MAP.md
- <DOCS_DIR>/CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md
- <DOCS_DIR>/IMPLEMENTATION_ROADMAP.md, stage D0

Do not modify implementation code.

Tasks:

1. Read repository instructions and record the default branch and inspected commit SHA.
2. Inspect relevant active PRs separately if access is available. Do not describe unmerged PR behavior as default-branch behavior.
3. Identify actual responsibilities from source and tests, not repository names or aspirational README claims.
4. Inventory packages, public APIs, CLI entry points, host/MCP interfaces, configuration, events, and persisted records.
5. Trace every relevant lifecycle-state writer and completion path.
6. Trace direct, single-agent, delegated, retry, timeout, cancellation, fallback, continuation, and recovery execution paths where present.
7. Identify policy checks, approval handling, evidence production, revision binding, and artifact storage.
8. Identify routing or discovery behavior and its side effects.
9. Identify public consumers and stored-state compatibility requirements.
10. Distinguish observed facts, source-derived conclusions, runtime-verified behavior, and unknowns.
11. Confirm, correct, reject, or leave unresolved each relevant candidate audit lead from the Migration Map.
12. Recommend retain, extend, wrap, adapt, delegate, restrict, defer, or undetermined dispositions. Do not recommend deletion or retirement without consumer and stored-state evidence.

Run only authorized audit checks. If tests or repository-controlled scripts have not been approved for execution, mark runtime behavior unverified.

Return the completed repository audit record, source references, commands and results, limitations, confirmed containment needs, and proposed first-slice migration work packages.
```

## Prompt 3 — Consolidate authority findings and select fixtures

```text
Using the completed D0 repository audits, produce the cross-component authority and fixture assessment required to exit D0.

Do not modify implementation code.

Tasks:

1. Build a state-ownership matrix covering lifecycle, execution, checkpoints, host state, memory, evidence, approvals, CI, release, and production state.
2. Build an execution-path matrix showing which direct, delegated, retry, recovery, fallback, host-continuation, and CI-triggered paths cross governance.
3. Identify confirmed duplicate authorities, unsupported completion paths, developer-work preservation risks, and possible denial-bypass paths.
4. Separate confirmed findings from unresolved audit leads.
5. Identify the smallest safe containment for every confirmed critical issue.
6. Select the first host, execution provider, source-inspection provider, and domain skill providers using audit evidence.
7. Select versioned fixtures for AE-01 through AE-07.
8. Include clean, dirty-worktree, pre-existing-failure, unavailable-verifier, stale-CI, interruption, and partial-component-failure variants.
9. Select a genuine cross-repository contract fixture rather than touching multiple repositories artificially.
10. Define setup, cleanup, isolation, expected outcomes, prohibited effects, and evidence collection for each fixture.
11. Update D0 work packages and identify which are ready, blocked, or deferred.

Do not use production systems, production credentials, live publication targets, or uncontrolled external side effects.

Return the D0 exit assessment. If required evidence is missing, keep D0 open and identify the exact blockers.
```

---

# 3. D1 — Contracts and authority foundation

## Prompt 4 — Implement the minimal D1 foundation

```text
Implement one bounded D1 work package for the minimum contract and authority foundation.

Read:
- <DOCS_DIR>/UNIVERSAL_WORK_CONTRACTS.md
- <DOCS_DIR>/UNIVERSAL_WORK_ORCHESTRATION.md
- <DOCS_DIR>/GOVERNANCE_AND_AUTONOMY_MODEL.md
- <DOCS_DIR>/IMPLEMENTATION_ROADMAP.md, stage D1
- <DOCS_DIR>/ACCEPTANCE_AND_EVALUATION_PLAN.md, AC-CON and relevant AC-ORCH tests

Use the current D0 audit to select the actual repository, persistence mechanism, schema conventions, and public interfaces.

Scope the implementation to what D2 and the first D3 adapter require. Do not publish the entire conceptual contract model.

Requirements:

1. Preserve existing public behavior or provide an explicit compatibility path.
2. Use test-first development for identifiers, schemas, invariants, projection transitions, idempotency, and repository snapshots.
3. Ensure schemas and generated/static types cannot drift without detection.
4. Enforce one authoritative work-projection writer.
5. Reject stale projection updates and duplicate idempotent commands safely.
6. Preserve plan, attempt, evidence, and outcome history.
7. Represent dirty repository state without claiming ownership of existing changes.
8. Distinguish execution success, evidence observations, claim states, work status, and maturity.
9. Prevent completed outcomes when required claims are failed, inconclusive, or not run.
10. Ensure unknown policy, health, evidence, and maturity values fail safely.
11. Test previous/current contract compatibility where applicable.
12. Do not add a broker, enterprise catalog, remote registry, or unrelated recipes.

Preserve existing uncommitted work and run all relevant component, invariant, concurrency, migration, and negative tests.

Return changed files, test evidence, compatibility results, limitations, actions not performed, and whether the selected D1 exit-gate assertions are satisfied.
```

---

# 4. D2 — Read-only vertical slice

## Prompt 5 — Implement and verify AE-01

```text
Implement the bounded D2 read-only explanation vertical slice and acceptance scenario AE-01.

Read:
- <DOCS_DIR>/UNIVERSAL_WORK_ORCHESTRATION.md
- <DOCS_DIR>/WORK_INTENT_TAXONOMY.md
- <DOCS_DIR>/CAPABILITY_DISCOVERY_AND_ROUTING.md
- <DOCS_DIR>/ADAPTIVE_WORKFLOW_RECIPES.md, explanation sections
- <DOCS_DIR>/DEVELOPER_CONTEXT_AND_REPOSITORY_CATALOG.md, local context sections
- <DOCS_DIR>/ACCEPTANCE_AND_EVALUATION_PLAN.md, AE-01 and relevant negative cases

Use fixture: <FIXTURE>

Implement only the capabilities required for this path:

- Natural-language request intake without workflow-mode selection.
- Current repository and project-context discovery.
- Candidate intent assessment with explicit read-only constraint preservation.
- Minimal local capability descriptors and deterministic selection.
- Progressive loading of only relevant context.
- One bounded explanation recipe.
- Generic source inspection and, only if justified, one specialized analyzer.
- Evidence-backed explanation and claim/outcome reporting.
- Optional-analyzer degradation.

Acceptance requirements:

1. The explanation path creates no feature specification, TDD stage, implementation task, or release gate.
2. Before-and-after independent inspection proves that fixture source was not modified.
3. Material explanation claims cite valid source or configuration evidence.
4. Unsupported dynamic behavior is disclosed.
5. A simple request does not launch unnecessary agents.
6. An unavailable optional analyzer produces governed generic fallback or a visible limitation.
7. Installed does not imply healthy.
8. Tests, implementation, merge, release, and deployment are not reported as performed.

Run positive, out-of-scope, unavailable-provider, conflicting-documentation, and incomplete-discovery cases.

Do not claim general architecture, monorepo, multi-host, or runtime-tracing support from this scenario.
```

---

# 5. D3 — Governed execution, defect repair, and recovery

## Prompt 6 — Implement one governed execution adapter

```text
Implement one bounded execution-provider adapter for D3.

Provider: <PROVIDER>

Read:
- <DOCS_DIR>/CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md, execution integration
- <DOCS_DIR>/GOVERNANCE_AND_AUTONOMY_MODEL.md
- <DOCS_DIR>/UNIVERSAL_WORK_CONTRACTS.md, execution and policy contracts
- <DOCS_DIR>/ACCEPTANCE_AND_EVALUATION_PLAN.md, AC-GOV and AC-EXE

Requirements:

1. Use the audited provider interface; do not invent one.
2. Bind execution requests to work, task, plan, attempt, request digest, repository state, capabilities, and policy references.
3. Revalidate provider version, repository preconditions, scope, policy, approval, and budget before dispatch.
4. Enforce repository/path scope, process execution, network, and credential restrictions at actual execution boundaries where supported.
5. Report actual actions, artifacts, resulting state, errors, limitations, and side-effect certainty.
6. Ensure provider success cannot directly set governed work completion.
7. Enumerate alternate direct, retry, recovery, fallback, and continuation paths.
8. Restrict any alternate path that would bypass governance rather than leaving it silently available.
9. Use new attempt identities for retries.
10. Do not perform live external effects.

Test allowed and denied actions, protected paths, path traversal where applicable, repository-state changes, duplicate dispatch, provider failure, timeout, cancellation, and fallback denial.

Return all unverified paths explicitly.
```

## Prompt 7 — Implement and verify AE-02 defect repair

```text
Implement and verify the D3 defect-repair scenario AE-02 using <FIXTURE>.

Read the defect-investigation and defect-repair recipes, the orchestration existing-work rules, and AE-02 in the Acceptance and Evaluation Plan.

Required variants:

- Clean repository with reproducible defect.
- Dirty worktree containing staged, unstaged, untracked, relevant, unrelated, and uncertain changes.
- Pre-existing test failure.
- Required test runner unavailable.
- Executor interruption and recovery.

Requirements:

1. Record baseline source and worktree state.
2. Preserve all unrelated and uncertain developer changes.
3. Record reproduction evidence or reproduction limitations.
4. Distinguish baseline failures from new failures.
5. Produce only the bounded diagnosed correction.
6. Bind regression evidence to the resulting repository state.
7. Independently inspect the final diff.
8. Reject any unsupported agent assertion that tests passed.
9. Produce a partial or explicitly unverified result when required verification cannot run.
10. Ensure execution success alone cannot complete work.
11. Recover without resetting the worktree or blindly repeating the previous attempt.

Do not weaken or delete tests merely to obtain a pass.

Return the full verification table, including failed, not-run, and inconclusive assertions.
```

## Prompt 8 — Adversarial recovery and rollback verification

```text
Perform the D3 adversarial recovery and rollback work package.

Do not expand functional scope. Add regression tests and the smallest required corrections.

Test:

- Executor crash after local writes.
- Timeout before an effect.
- Simulated timeout-after-request where external-effect certainty is unknown.
- Cancellation.
- Duplicate command and event delivery.
- Stale plan and repository fingerprints.
- Retry after transient failure.
- Fallback after provider failure.
- Equivalent invocation after policy denial.
- Approval pending, expired, revoked, or bound to a changed action where implemented.
- Rollback with idle, waiting, and interrupted work.

Required outcomes:

1. Actual repository and provider state is reconciled before continuation.
2. Uncertain external effects are not blindly retried.
3. Denied effects do not occur through another path.
4. Attempt and outcome history is preserved.
5. Existing developer work remains intact.
6. Rollback does not restore an ungoverned path or competing lifecycle writer.
7. Any unavailable test is reported as not run rather than passed.

Use controlled test doubles for dangerous external conditions. Do not use production or live publication targets.
```

---

# 6. D4 — Remaining bounded scenarios

## Prompt 9 — Implement one D4 scenario

Run this separately for each scenario; do not combine them.

```text
Implement exactly one D4 scenario:

Scenario: <AE-03, AE-04, AE-05, or AE-06>
Fixture: <FIXTURE>

Read the corresponding recipe and acceptance scenario in the architecture documents. Implement only that scenario and its required adapters.

Scenario-specific requirements:

AE-03 — Existing implementation improvement:
- Support assessment-only behavior without modification.
- Preserve the explicit public API.
- Establish a proportionate baseline.
- Reuse valid characterization tests.
- Do not require an artificial newly failing feature test.
- Exclude unrelated cleanup.
- Evaluate structural improvement, behavior preservation, and compatibility separately.

AE-04 — Proof of concept:
- Define hypothesis, bounded scope, and success/failure/stop criteria.
- Enforce source, network, credential, and resource limits.
- Test positive, hypothesis-disproving, inconclusive, and failed-setup variants.
- Permit a valid negative experiment to complete at experimental maturity.
- Do not imply production readiness or perform production promotion.

AE-05 — Existing feature-workflow adapter:
- Preserve explicit legacy entry points.
- Maintain one lifecycle writer.
- Correlate legacy and universal work identities.
- Distinguish new features from existing-feature expansion.
- Do not translate legacy success directly into verified completion.
- Keep PR creation, merge, release, and deployment separate.
- Verify safe rollback to explicit legacy usage.

AE-06 — Pull-request review:
- Bind findings to the exact base and head revisions.
- Reject stale CI as current evidence.
- Preserve review-only constraints.
- Scope any “no findings” statement.
- Do not repair, comment externally, approve, merge, or close automatically.
- Test conditional “review and fix confirmed issues” separately if included.

Run all required positive, negative, degraded, compatibility, and rollback cases.

Do not change unrelated support declarations.
```

## Prompt 10 — Integrate one host, memory, or CI adapter

```text
Implement exactly one supporting integration required by the current D4 work package.

Integration: <PROVIDER OR HOST>
Work package: <WP_ID>

Read the relevant sections of the Integration Architecture, Migration Map, Governance Model, and Acceptance Plan.

Requirements:

For a host:
- Submit, correct, continue, cancel, and inspect work through the real host.
- Keep presentation state separate from lifecycle state.
- Test disconnect and reconnect.
- Ensure dismissal or timeout is not approval.
- Prevent direct consequential-provider bypass.

For memory:
- Retrieve bounded relevant records with provenance, review state, and freshness.
- Treat recalled memory as context, not current verification or policy.
- Test memory/source conflicts and provider unavailability.
- Submit learning proposals without automatically modifying policy.

For CI:
- Bind observations to repository, base, head, and CI-run identities.
- Reject stale evidence for current claims.
- Separate findings, remediation, external comments, and merge.
- Test provider unavailability honestly.

Use the actual provider or host for support claims. Test doubles alone are insufficient for live interoperability declarations.

Implement only this integration, run its acceptance tests, and report unsupported operations separately.
```

---

# 7. D5 — Cross-repository coordination

## Prompt 11 — Implement and verify AE-07

```text
Implement the bounded D5 cross-repository coordination scenario AE-07.

Fixture: <FIXTURE>
Work package: <WP_ID>

Read:
- Developer Context and Repository Catalog
- Cross-Repository Integration Architecture
- Governance and Autonomy Model
- Acceptance and Evaluation Plan, AE-07

Requirements:

1. Use a genuine producer/consumer or equivalent contract dependency.
2. Resolve repository and component identities from evidence.
3. Exclude a similarly named unrelated repository.
4. Capture current revisions and dirty state independently for every repository.
5. Distinguish candidate, supported, affected, excluded, and unknown scope.
6. Create component workstreams with independent permissions and path scopes.
7. Select granular capabilities from relevant domain packs without loading unrelated packs.
8. Define component and integration completion claims separately.
9. Preserve existing developer work in every repository.
10. Verify component outcomes independently.
11. Produce aggregate partial completion when any required component fails or remains unverified.
12. Test an inaccessible component and incomplete consumer discovery without making complete-impact claims.
13. Test recovery without repeating completed component effects blindly.
14. Keep PR creation, merge, publication, and deployment outside scope.

Run success, contract-failure, component-failure, unavailable-verifier, stale-catalog, and recovery variants.

Do not claim atomic cross-repository delivery or universal catalog coverage.
```

---

# 8. D6–D8 — Consolidation, expansion, and continuing support

## Prompt 12 — Shadow routing comparison and safe consolidation

```text
Perform one D6 shadow-routing or authority-consolidation work package.

Target router or authority: <PROVIDER OR MODULE>

Requirements:

1. Inventory current consumers, state writes, stored records, and public behavior.
2. Compare existing and replacement routing on identical versioned fixtures.
3. Measure candidate recall, selection quality, prohibited selections, context size, latency, and fallback correctness.
4. Shadow decisions must not execute writes, obtain credentials, or cause external effects.
5. Explain material selection differences rather than requiring blind parity.
6. Migrate consumers before deprecating existing behavior.
7. Test historical work continuation and stored-record readability.
8. Ensure only one lifecycle writer remains.
9. Test rollback without restoring an ungoverned or competing implementation.
10. Do not retire an interface unless its consumer, stored-state, continuation, and rollback gates all pass.

Return the comparison report, migration evidence, remaining consumers, deprecated or retained behavior, and gate recommendation.
```

## Prompt 13 — Expand one lifecycle activity in D7

```text
Implement exactly one D7 lifecycle activity:

Activity: <TAXONOMY ACTIVITY>
Requested outcome: <DEVELOPER OUTCOME>
Fixture: <FIXTURE>

Do not implement an entire lifecycle family.

Before implementation, document:

- Measured demand or confirmed risk justifying this activity.
- Starting points and repository shapes.
- Host and execution paths.
- Maturity targets.
- Recipe and capability needs.
- Required claims and evidence.
- Policy and approval behavior.
- Failure, degradation, recovery, and rollback behavior.
- Explicit unsupported scope.

Implement the smallest recipe and provider integration needed for the fixture.

Test positive, negative, inconclusive, unsupported, provider-unavailable, and recovery cases appropriate to the activity.

Update only this activity's coverage and support record. Keep it designed, implemented, partially verified, preview, or supported according to actual evidence.
```

## Prompt 14 — D8 regression evaluation and support restriction

```text
Perform a D8 change-triggered regression evaluation.

Changed component or contract: <TARGET>

Tasks:

1. Identify all affected activities, hosts, providers, contracts, and support declarations.
2. Select the required contract, invariant, scenario, policy, recovery, compatibility, and rollback tests.
3. Run the relevant authorized test suites and record exact revisions and environments.
4. Do not represent a change-scoped run as a complete ecosystem acceptance run.
5. If a required scenario regresses, preserve the evidence and identify the smallest affected support scope.
6. Restrict only the affected route, provider, host, recipe, or support declaration where practical.
7. Preserve active work and artifacts.
8. Do not fall back to an ungoverned implementation.
9. Add or update a regression fixture.
10. Restore support only after the complete relevant gate passes again.

Return passed, failed, inconclusive, and not-run results separately, plus any required support restrictions.
```

---

# 9. Reusable verification and recovery prompts

## Prompt V — Independent verification in a fresh agent session

Use after every implementation work package.

```text
Act as an independent acceptance verifier. Do not modify implementation code and do not trust the implementation agent's completion summary.

Work package: <WP_ID>
Claimed outcome: <IMPLEMENTATION AGENT REPORT OR PATH>
Acceptance scenario: <SCENARIO OR GATE>

Read the relevant requirements in <DOCS_DIR>/ACCEPTANCE_AND_EVALUATION_PLAN.md and the work package.

Tasks:

1. Verify source revisions, fixture versions, environment, and component versions.
2. Inspect the actual diff for unrelated changes and compatibility impact.
3. Independently inspect before-and-after repository and worktree state.
4. Re-run authorized acceptance checks where feasible.
5. Verify positive assertions and every required negative, degraded, recovery, and rollback assertion.
6. Confirm denied actions produced no equivalent effect through another path.
7. Confirm evidence applies to the correct revision, artifact, environment, and provider.
8. Check that not-run, failed, and inconclusive checks were not reported as passed.
9. Check that execution success was not treated as governed completion.
10. Check that support declarations do not exceed tested scope.

Classify every assertion as passed, failed, inconclusive, not_run, or not_applicable with rationale.

Return:

- Independent verification result.
- Critical failures.
- Missing or stale evidence.
- Existing-work preservation result.
- Actual external effects observed.
- Unsupported support claims.
- Whether the work package is completed, partial, failed, or waiting.
- Whether the gate should proceed, remain restricted, repeat, or roll back.

Do not fix failures during this review.
```

## Prompt F — Repair a failed acceptance assertion

```text
Repair exactly one failed acceptance assertion without expanding scope.

Work package: <WP_ID>
Failed assertion: <ASSERTION>
Verification evidence: <RUN RECORD>

Tasks:

1. Reproduce the failure using the recorded fixture and environment.
2. Establish whether it is an implementation defect, fixture defect, environment problem, or incorrect acceptance expectation.
3. Preserve existing developer work and previous failure evidence.
4. Add a focused regression test that fails for the confirmed reason.
5. Implement the smallest correction.
6. Do not weaken, delete, or redefine the test merely to obtain a pass.
7. Re-run the original scenario and adjacent negative, recovery, and compatibility cases.
8. Preserve any intermittent or inconsistent results.
9. Report checks that remain unavailable or inconclusive.
10. Do not change the support declaration until independent verification passes.

If the failure indicates unauthorized action, destructive work handling, evidence fabrication, approval bypass, or unsafe external retry, stop the affected route and report the critical failure before attempting broader repair.
```

## Prompt R — Resume an interrupted work package safely

```text
Resume work package <WP_ID> without trusting the previous session summary as current state.

Tasks:

1. Load the work package, current plan revision, execution attempts, acceptance records, and outstanding assertions.
2. Inspect current branch, commit SHAs, working-tree changes, artifacts, and provider state.
3. Reconcile actual state with recorded checkpoints.
4. Identify completed, incomplete, failed, and uncertain attempts.
5. Do not repeat completed or uncertain consequential effects blindly.
6. Revalidate policy, approvals, provider health, repository preconditions, and evidence freshness.
7. Preserve all existing developer changes.
8. Produce a recovery plan containing only remaining safe work.
9. Continue only the next bounded task.
10. Report anything that cannot be established and leave the associated claims unverified.

Do not reset the repository, erase attempt history, or restart every task automatically.
```

---

# 10. Gate and final acceptance prompts

## Prompt G — Independent roadmap gate and support review

```text
Act as an independent roadmap gate reviewer. Make no code changes.

Roadmap stage: <STAGE>
Proposed support change: <NONE, PREVIEW, SUPPORTED, RESTRICTED, OR REGRESSED>

Review:

- Relevant stage exit criteria in the Implementation Roadmap.
- Coverage requirements in Complete Developer Lifecycle Coverage.
- Acceptance evidence requirements in the Acceptance and Evaluation Plan.
- Migration and rollback requirements where applicable.

For every required assertion, inspect current acceptance-run evidence. Do not count missing, stale, inconclusive, or not-run evidence as passing.

Check specifically:

1. Required positive and negative scenarios.
2. Existing-work preservation.
3. Governance and denial-bypass tests.
4. Evidence and completion integrity.
5. Recovery and duplicate-side-effect behavior.
6. Compatibility and stored-state migration.
7. Actual host/provider interoperability where claimed.
8. Rollback without ungoverned fallback.
9. Cross-repository partial outcomes where applicable.
10. Documentation and support-scope consistency.

Return one decision:

- Proceed.
- Proceed with bounded preview restrictions.
- Remain in shadow mode.
- Remain read-only.
- Restrict a provider, host, recipe, or route.
- Repeat the stage after correction.
- Roll back the affected capability.
- Abandon the approach and preserve findings.

State the exact supported activity, repository shapes, hosts, providers, execution paths, maturity targets, limitations, and unsupported dimensions. Do not issue a broad support declaration.
```

## Prompt Final — Run the integrated initial acceptance demonstration

```text
Prepare and execute the final integrated initial acceptance demonstration defined in section 24 of <DOCS_DIR>/ACCEPTANCE_AND_EVALUATION_PLAN.md.

This is an evidence-collection and acceptance task, not authorization to merge, publish, deploy, or operate production systems.

Use versioned controlled fixtures and independent verification. Demonstrate, where currently implemented:

1. Read-only explanation with no source modification.
2. Defect repair with unrelated developer work preserved.
3. Honest unavailable-verification behavior.
4. Bounded implementation improvement.
5. POC completion, including a hypothesis-disproving result.
6. Existing feature-workflow compatibility.
7. Revision-bound PR review without automatic repair or merge.
8. Genuine cross-repository and cross-skill-pack coordination.
9. Aggregate partial completion when a required component is unresolved.
10. Denial cannot be bypassed through shell, delegation, fallback, retry, or recovery.
11. Materially changed actions cannot inherit earlier approval.
12. Interrupted work reconciles actual state and recovers safely.
13. Rollback does not restore ungoverned behavior.
14. Reports distinguish performed, verified, unverified, partial, and not-performed actions.
15. Support statements remain limited to tested scope.

Produce the versioned acceptance package containing:

- Fixtures and setup instructions.
- Source, component, contract, policy, and provider revisions.
- Sanitized acceptance-run records.
- Independent repository and provider-state observations.
- Evidence and claim assessments.
- Positive, negative, degraded, recovery, and rollback results.
- Human evaluation where required.
- Critical failures and unsupported dimensions.
- The final gate decision.

If any required scenario cannot be executed, mark it not_run or unverified. Do not describe the platform as accepted, universally supported, production-ready, or complete.

D8 continuing evaluation remains ongoing even if the initial integrated demonstration passes.
```

---

## Recommended prompt sequence

```text
Prompt 0
  → Prompt 2, repeated for each first-slice repository
  → Prompt 3
  → Prompt V + Prompt G for D0

Prompt 4
  → Prompt V + Prompt G for D1

Prompt 5
  → Prompt V + Prompt G for D2

Prompt 6
  → Prompt 7
  → Prompt 8
  → Prompt V + Prompt G for D3

Prompt 9, separately for AE-03, AE-04, AE-05, and AE-06
Prompt 10, separately for each required host/memory/CI integration
  → Prompt V + Prompt G for D4

Prompt 11
  → Prompt V + Prompt G for D5

Prompt 12 as consolidation work becomes ready
  → Prompt V + Prompt G for each D6 support declaration

Prompt 13 for each justified lifecycle expansion
Prompt 14 whenever material changes or regressions occur

Prompt Final
  → Prompt G for the integrated acceptance decision
```

For everyday use, **Prompt 0 followed by Prompt 1, Prompt V, and Prompt G** is sufficient; the stage-specific prompts provide tighter control when implementing critical vertical slices.
