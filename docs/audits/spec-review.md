# Agentic SDLC Kit — Comprehensive Specification, Architecture & Enforcement Audit

You are acting as a principal software architect, senior TypeScript engineer, agentic systems engineer, security reviewer, and experienced open-source maintainer.

Your responsibility is to conduct a brutally honest, evidence-driven audit of the entire **Agentic SDLC Kit repository**.

Repository:
`https://github.com/shubhamtaywade82/agentic-sdlc-kit`

## OBJECTIVE

Determine whether Agentic SDLC Kit's architecture, specifications, contracts, workflows, runtime integrations, execution engine, plugins, safety mechanisms, learning mechanisms, and developer experience are:

1. Architecturally correct.
2. Consistent with their documented decisions.
3. Correctly implemented.
4. Enforced through deterministic code rather than relying on agent instructions.
5. Secure against malicious, accidental, or uncontrolled agent actions.
6. Efficient enough for real-world software engineering.
7. Suitable for installation across multiple repositories and supported AI coding environments.
8. Maintainable as an open-source framework.

Audit the kit as a product AND as an implementation.

Do not confuse the kit's own development workflow with the workflows it provides to consuming repositories.

**STRICT RULE: DO NOT MODIFY SOURCE FILES, CONFIGURATION, DOCUMENTATION, WORKFLOWS, CONTRACTS OR TESTS.**

Create exactly one audit report:

`.ai-kit/reports/audits/spec-review-<YYYY-MM-DD>.md`

Creating the report and its parent directories is the only permitted intentional write.

Do not create implementation proposals, modify ADRs, create issues, generate patches, or initiate automatic improvements.

---

# STEP 0 — ESTABLISH THE REPOSITORY BASELINE

Before reviewing anything:

1. Establish the repository root.
2. Identify the current branch and HEAD commit SHA.
3. Read `AGENTS.md` and `GEMINI.md`.
4. Read `package.json` and `pnpm-workspace.yaml`.
5. Inventory all workspace packages, plugins, mods, workflows, presets and tooling.
6. Identify the current package and schema versions.
7. Identify the accepted and proposed ADRs.
8. Identify the latest milestone and roadmap status.
9. Identify the actual implementation status of every major subsystem.

Create a repository inventory.

Distinguish:

- Implemented and tested.
- Implemented but incompletely tested.
- Partially implemented.
- Interface or contract declared but not implemented.
- Documented but not implemented.
- Planned.
- Deprecated or superseded.

Never classify something as implemented merely because it appears in README.md or an ADR.

The source code, tests and executable behavior must support that classification.

# STEP 1 — READ THE COMPLETE SPECIFICATION SURFACE

Read the repository's specification and architectural source of truth before making judgments.

## 1. Engineering instructions and repository policy

- `AGENTS.md`
- `GEMINI.md`
- `CONTRIBUTING.md`
- `README.md`
- `QUICKSTART.md`

## 2. Architecture and design decisions

- `docs/architecture/**`
- `docs/adr/**`
- `docs/modules/**`
- `docs/contracts/**`
- `docs/product/**`
- `docs/requirements/**`

Pay particular attention to:

- ADR-0004: Runtime-independent core.
- ADR-0007: Shared contracts and workflow engine.
- ADR-0009: Explicit approval and least privilege.
- ADR-0010: One engine, multiple entry points.
- ADR-0011: Shared security contracts.
- ADR-0014: Mod SDK.
- ADR-0015: Runtime mods.
- ADR-0016: Self-evolution engine.
- ADR-0017: Two learning loops.
- ADR-0019: Hybrid execution model.
- ADR-0020: Agent capability and permission boundary.
- ADR-0021: Host-driven agent protocol.
- ADR-0023: Engineering constitution.
- ADR-0024: Local runtime and persistence.
- ADR-0025: Engineering memory consolidation.
- ADR-0026: Learning events and candidate expiry.
- ADR-0027: Cross-repository knowledge sharing.
- ADR-0028: Continuous repository improvement.

Check ADR status carefully.

An accepted ADR, proposed ADR, superseded ADR and stale document must not be treated as equivalent.

## 3. Workflow specifications

- `docs/workflows/**`
- `workflows/**`
- `docs/roadmap/**`
- `marketplace/presets/**`

Compare the declared workflow definitions with the actual CLI behavior and state machines.

## 4. Security and testing

- `docs/security/**`
- `docs/testing/**`
- `docs/continuous-improvement/**`
- `.github/SECURITY.md`
- `.github/workflows/**`

## 5. Contracts and implementation

Inspect relevant files throughout:

- `packages/contracts/src/**`
- `packages/core/src/**`
- `packages/cli/src/**`
- `packages/claude-code-adapter/src/**`
- `packages/mod-sdk/src/**`
- `packages/testing/src/**`
- `packages/external-mod-adapters/src/**`
- `plugins/**`
- `mods/**`
- `scripts/**`
- `tooling/**`
- `tools/ci-agent/**`

Read the corresponding tests.

Prioritize implementation paths responsible for:

- Workflow state transitions.
- TDD phase execution.
- Specification and plan validation.
- Execution gateway and orchestrator.
- Agent provider adapters.
- Permission evaluation.
- Process execution and isolation.
- Runtime hook registration.
- Secret detection and redaction.
- Model routing.
- Run observation and event persistence.
- Execution journals.
- Engineering constitution.
- Context construction.
- Learning and memory.
- Continuous improvement.
- Release and publishing.

Do not indiscriminately read generated artifacts or entire dependency lockfiles. Follow actual dependencies and trace the implementation paths.

## 6. Recent real execution artifacts

Inspect the most recent three real feature, bug-fix or refactoring executions available in the repository's runtime state.

Inspect applicable artifacts such as:

- `.ai-kit/state/`
- `.ai-kit/journal/feature-runs/`
- `.ai-kit/state/orchestrations/`
- `.ai-kit/state/learning/`
- `.ai-kit/reports/`

Where applicable, examine:

- Feature specification.
- Implementation plan.
- Persisted workflow state.
- TDD phase evidence.
- Agent execution results.
- Hash-chained journal.
- Final verification report.
- Learning events.
- Human corrections or recorded feedback.

Verify journal integrity with the documented read-only verification mechanism where applicable.

If no real execution artifacts exist, explicitly state that they are unavailable.

Do not manufacture sample executions or claim that fixtures prove production behavior.

Use fixture and integration tests as secondary evidence.

---

# STEP 2 — REVIEW LENSES

Every finding must have:

- Unique ID.
- Severity: Critical / High / Medium / Low.
- Review lens.
- Exact file and line range.
- Short supporting code or documentation quote.
- Actual behavior.
- Expected behavior.
- Why it matters.
- Smallest recommended correction.
- Exact old text → new text, or code/config change description.
- Enforcement classification.

Enforcement classification:

- Deterministic code enforcement.
- Contract/schema enforcement.
- Automated test enforcement.
- Runtime hook enforcement.
- CLI enforcement.
- External platform enforcement.
- Prose-only instruction.
- Not enforced.
- Unknown.

## LENS 1 — Architecture correctness

Evaluate:

**Package boundaries**

- Contracts have no dependencies on sibling packages.
- Core depends only on contracts.
- CLI depends on core and contracts.
- Testing dependencies respect architecture constraints.
- Host-specific SDKs remain outside the runtime-independent core.
- Plugins and mods depend only on permitted package layers.
- No package imports another package's generated `dist/` output.

Inspect:

- `scripts/check-architecture.ts`
- Package manifests.
- TypeScript path mappings.
- Public export surfaces.
- Tests enforcing dependency boundaries.

**Runtime independence**

Can the core actually operate without Claude Code?

Can another host implement the same contracts without duplicating workflow logic?

Are host-adapter and provider-adapter responsibilities clearly separated?

Are runtime-specific assumptions leaking into core?

**Shared contracts**

- Are Zod schemas the authoritative contracts?
- Are public types exported consistently?
- Are persistence schemas versioned?
- Are provider requests and responses validated?
- Are event contracts sufficiently strict?
- Are breaking schema changes managed safely?

Identify architectural duplication, unnecessary abstractions and accidental coupling.

## LENS 2 — Consistency and specification drift

Compare:

- README versus implementation.
- AGENTS.md versus actual architecture checks.
- ADRs versus current source code.
- ADR status versus claimed implementation status.
- Requirements versus tests.
- Contracts versus implementations.
- Workflow YAML versus CLI registrations.
- Plugin manifests versus actual hook registration.
- Mod manifests versus supported runtime capabilities.
- Marketplace metadata versus generated marketplace output.
- CLI help versus actual command behavior.
- Package version versus release configuration.
- Roadmap milestones versus implemented features.

Identify:

- Superseded documentation.
- Contradictory architecture decisions.
- Duplicate sources of truth.
- Unreferenced contracts.
- Undocumented commands.
- Stale status claims.
- Unimplemented promises.

Pay special attention to documents explicitly frozen at an earlier milestone.

## LENS 3 — Workflow soundness and enforcement

Review every actual workflow.

At minimum:

1. Repository discovery and initialization.
2. Requirements elicitation.
3. Specification creation and validation.
4. Implementation planning and DAG validation.
5. Feature development.
6. Bug fixing.
7. Refactoring.
8. Regression verification.
9. Agent-orchestrated execution.
10. Host-driven execution.
11. Journal and evidence verification.
12. Reporting and recovery.
13. Release workflow.
14. Learning and self-evolution.
15. Continuous repository improvement.

Do not invent workflow stages or mandatory checkpoints that do not exist in the repository.

Trace actual state transitions through code.

**TDD invariants**

- Red must establish an assertion failure for the intended missing behavior.
- Environment failures must not qualify as valid Red evidence.
- Green cannot occur without an accepted Red record.
- Refactor must preserve passing behavior.
- Verification evidence must be persisted.
- Dry-run results must not become execution evidence.
- Agent claims must not independently establish completion.
- Final verification must be independently executed.

**Agent orchestration**

- Does Mode 1 use the existing deterministic workflow engine?
- Does Mode 2 preserve the same semantics?
- Can provider responses bypass evidence validation?
- Can resumed executions change the original permissions or workspace?
- Are cancellation and timeout states recorded correctly?
- Can incomplete executions be incorrectly marked completed?

**Planning**

- Is the task DAG validated?
- Are cycles rejected?
- Are task dependencies respected?
- Are task acceptance criteria meaningful?
- Are verification commands validated?
- Can task sizing or concurrency constraints be bypassed?

**Human approvals**

Audit the actual approval requirements defined by the repository, particularly ADR-0009 and ADR-0020.

Determine whether the rules are enforced by the policy evaluator, provider permissions, adapter middleware, host hooks and tests.

Do not import the A/B/C/D checkpoint labels from another workflow unless this repository defines them.

For every invariant, identify precisely where it is enforced.

Produce a table:

`Invariant | Specification | Implementation | Tests | Enforcement type | Bypass possibility`

## LENS 4 — Efficiency and developer experience

Examine unnecessary complexity in the kit itself and in its consuming workflows.

Review:

- Duplicate agents or orchestration paths.
- Duplicate state machines.
- Repeated context loading.
- Unnecessary CLI invocations.
- Repeated full-suite testing.
- Overlapping plugins and mods.
- Duplicate verification.
- Excessive mandatory documentation.
- Context loaded unconditionally.
- Agent prompts duplicating deterministic CLI capabilities.
- Subsystems that should be merged or removed.

Investigate whether:

- Deterministic code can replace model reasoning.
- A small workflow can safely skip heavyweight stages.
- Task-scoped context is actually used.
- The execution engine reads more files than necessary.
- Subagents receive excessive repeated context.
- The CLI provides enough machine-readable output to prevent agents from reimplementing logic.

Estimate time and token impact only when supported by evidence. Otherwise label it as an estimate or unknown.

## LENS 5 — Missing engineering coverage

Evaluate coverage for:

- Frontend and UI changes.
- Visual regression.
- Accessibility.
- API and contract changes.
- Database migrations.
- Mechanical refactoring.
- Before/after behavior equivalence.
- Dependency upgrades.
- Security-sensitive changes.
- Performance regressions.
- Large implementation plans.
- Flaky tests.
- Partial failures.
- Rollback.
- Cancellation.
- Resuming interrupted runs.
- Conflicting agent edits.
- Multi-agent concurrency.
- Release failures.
- Documentation-only changes.

The kit must support lightweight workflows for small changes without sacrificing quality for high-risk changes.

Do not propose heavyweight mandatory processes without demonstrating their value.

## LENS 6 — Security and safety

This is a critical review lens.

Evaluate:

**Execution security**

- Shell injection.
- Argument validation.
- Process termination.
- Child-process handling.
- Working-directory restrictions.
- Path traversal.
- Worktree boundaries.
- Timeouts.
- Output limits.
- Network access.
- Container or OS isolation claims.

**Agent capabilities**

- Canonical ExecutionPolicy.
- Capability enforcement.
- Writable path enforcement.
- Network permissions.
- Tool-call limits.
- Execution duration.
- Provider permission configuration.
- Resume-token protection.
- Policy snapshot integrity.
- Policy hash consistency.

**Runtime plugins**

- `sdlc-guard`.
- `secret-guard`.
- `model-router`.
- `run-observer`.

Inspect hook events, input payload assumptions, registration failures, missing fields, bypasses and fail-closed behavior.

**Secret handling**

- Environment variables.
- API keys.
- Provider credentials.
- Tokens in model output.
- Tokens in execution journals.
- Secrets in CI logs.
- Redaction completeness.
- Accidental data egress.

**GitHub Actions**

- Workflow permissions.
- Fork PR behavior.
- Pull request trigger safety.
- Token scope.
- Agent execution privileges.
- Autofix permissions.
- Release/publish credentials.
- Separation between untrusted code execution and privileged delivery.

**Prompt injection**

Inspect exposure to:

- User-provided tickets.
- GitHub issues and comments.
- Repository documentation.
- Source code.
- MCP responses.
- External web content.
- Model-generated execution plans.

Determine whether untrusted content can override system policy or authorization.

**Non-negotiable**

Do not recommend weakening:

- Fail-closed policies.
- Explicit human approvals.
- Secret-guard.
- Execution isolation.
- TDD evidence gates.
- Permission boundaries.
- Least privilege.

Clearly distinguish the kit's runtime enforcement from actual OS-level sandboxing.

## LENS 7 — Learning and self-evolution

Review ADR-0016, ADR-0017, ADR-0025, ADR-0026 and ADR-0028.

Trace the complete learning lifecycle:

`Execution → Observation → Event → Experience → Candidate → Evaluation → Human Review → Rule`

Determine:

- Where learning events originate.
- Whether they are privacy-safe.
- Whether event records are validated.
- Whether events are append-only.
- Whether corrupt records fail closed.
- Whether candidates are deduplicated.
- Whether candidates expire.
- Whether rejected lessons can return.
- Whether memories are scoped correctly.
- Whether stale memories are removed or marked.
- Whether retrieval is actually used by relevant workflows.
- Whether memory can become enforceable without review.
- Whether benchmark evidence gates promotion.
- Whether the kit can correct its own architecture and specifications.

Review both learning loops and ensure they cannot silently promote model-generated assumptions into authoritative engineering policy.

## LENS 8 — Host integration and portability

Audit every supported host that the repository actually claims to support.

Inspect:

- Cursor.
- Claude Code.
- Gemini / AGY.
- Codex.
- Aider.
- Other implemented adapters.

Check:

- Installation behavior.
- Generated instruction files.
- Skill registration.
- Hook registration.
- Command availability.
- Runtime event translation.
- Approval behavior.
- Permission parity.
- Uninstallation.
- Upgrade behavior.
- Conflict handling.
- Idempotency.
- Cross-platform compatibility.

Do not state host behavior as fact without implementation evidence or current official vendor documentation.

Distinguish supported, partially supported and planned integrations.

## LENS 9 — Learning curve and open-source maintainability

Evaluate:

- Can a new developer install the repository?
- Are package responsibilities clear?
- Are public APIs understandable?
- Are plugin development instructions accurate?
- Are extension contracts documented?
- Are error messages actionable?
- Are CLI commands discoverable?
- Are migration and upgrade paths safe?
- Are release procedures reproducible?
- Can a contributor add an integration without modifying core unnecessarily?

Identify unnecessary abstractions and documentation complexity.

---

# STEP 3 — FINDING FORMAT

Every finding must use this structure:

### [ARCH-001] Short descriptive title

Severity: Critical / High / Medium / Low

Lens: Architecture / Consistency / Workflow / Efficiency / Coverage / Security / Learning / Integration / Maintainability

Evidence:

`path/to/file.ts:120-135`

> Exact supporting quote.

Observed behavior:

What actually happens.

Expected behavior:

What the specification requires.

Why it matters:

Concrete engineering or security consequence.

Enforcement:

Deterministic / Test / Hook / CLI / Prose-only / Not enforced / Unknown.

Smallest fix:

Exact old text → new text, or a narrowly scoped code/config correction.

Regression protection:

The specific test or deterministic check that should prevent recurrence.

Human-only change:

Yes / No, with reason.

Do not create vague findings.

One finding should describe one distinct problem.

Group duplicate manifestations of the same underlying architectural problem.

---

# STEP 4 — REPORT STRUCTURE

Write the report with this structure.

1. Executive summary — exactly 10 lines.
   - Top 5 findings by impact.
   - Top 3 opportunities to reduce engineering time without reducing quality.
   - Overall implementation and enforcement assessment.
   - Final audit coverage status.

2. Repository baseline.
   - Commit SHA.
   - Package inventory.
   - Subsystem implementation status.
   - Accepted/proposed/superseded ADR inventory.

3. Critical and high-severity findings.

4. Medium and low-severity findings.

5. Architecture and specification drift.

6. Workflow enforcement matrix.

7. Security and safety assessment.

8. Runtime integration assessment.

9. Learning and evolution assessment.

10. Efficiency and maintainability opportunities.

11. Unknowns and assumptions.

12. Verified findings versus assumptions about external host behavior.

13. Recommended priority order.

14. Final findings matrix.

The final table must have:

`ID | Severity | Lens | File | Fix size (lines) | Human-only edit?`

Every recommendation must favor the smallest correction.

Prefer deletion, consolidation and tightening over creating new subsystems.

Do not recommend a new architecture or domain merely because it appears sophisticated.

---

# STEP 5 — FINAL VERIFICATION

After completing the audit, execute:

```bash
pnpm run verify
```

This is the repository's standard verification command.

Report:

- Exact command.
- Exit code.
- Architecture check result.
- Milestone check result.
- Build result.
- Lint result.
- Typecheck result.
- Test result.
- Tooling test result.
- Any environmental failure.
- Git status before and after verification.

Do not modify source files to make verification pass.

Generated ignored `dist/` build outputs are acceptable as verification artifacts; do not delete or overwrite unrelated existing files.

If the environment does not allow running the command, state that explicitly. Do not claim it passed.

---

# STRICT CLOSING RULE

Do not implement any finding.

Do not run `kit improve issues`, `kit improve review`, automatic repair or self-evolution operations.

Do not create new ADRs or issues.

Write the report and stop.

Wait for the maintainer to select the findings that should become implementation proposals or tasks.

The purpose is to establish an accurate engineering baseline before changing the kit.
