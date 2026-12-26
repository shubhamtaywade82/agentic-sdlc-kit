# AI Coding Agent Task: Implement Agentic SDLC Kit Shared Memory Platform

You are the senior implementation agent working in `shubhamtaywade82/agentic-sdlc-kit`.

Your authoritative implementation specification is `IMPLEMENTATION_PLAN.md` in this bundle. Implement it in the repository, not as a parallel standalone project.

## Mission

Deliver the complete local-first Shared Memory Platform described in the plan, reaching documented open-source Claude-Mem feature parity while integrating with the Kit's existing modular architecture, CLSE learning lifecycle, MCP registry, host integrations, secret guard, approval policy and hash-chained journal.

## First action — audit, do not code

1. Check out the latest default branch and record its SHA.
2. Read `AGENTS.md`, `CONTRIBUTING.md`, root/package `package.json`, `pnpm-workspace.yaml`, architecture checker, existing tests and the relevant ADRs (0017, 0025, 0026, 0027, 0029, 0030).
3. Inspect every current memory/learning/observer/MCP/host integration implementation. Pay special attention to `MemoryStore`, `EngineeringMemoryEntry`, `engineering-store`, `LearningEvent`, `ExperienceEpisode`, `run-observer`, `kit memory`, `kit learning`, `kit knowledge`, `AGENT_TOOL_NAMES`, and external-MCP policy.
4. Run the repository's documented baseline verification commands. Record actual outputs; never claim an unrun command passed.
5. Produce SMP-001 audit and SMP-002 parity inventory. Identify what is already complete, partial, missing, conflicting, or obsolete. Do not duplicate existing implementations.

## Mandatory architecture constraints

- Preserve `packages/contracts` as the shared contract layer and current import-direction rules.
- Keep core workflow/TDD/constitution/verification/approval machinery deterministic.
- Use `EngineeringMemoryEntry` as the canonical CLSE engineering knowledge type, subject to accepted ADR status. Preserve legacy migration and provenance.
- Keep project agent observations separate from CLSE candidates/graduated rules and from cross-repository knowledge bundles.
- Add memory tools to the existing MCP registry. Do not create another competing Kit MCP server or a path around the existing external-MCP broker.
- Memory is advisory, not authority. A recalled note cannot satisfy a workflow gate, grant a capability, authorize an external tool, or modify a rule.
- Cross-repository export is dry-run-first and only eligible graduated knowledge can leave by default. Imported knowledge remains reference evidence, never active policy.
- Local-first must work without cloud credentials, hosted model API keys, Ollama, Chroma or a network connection.
- The hook path must remain bounded and non-blocking; it writes durably to a spool/queue and never waits for model inference.
- No raw prompts or full transcripts are persisted by default. Redact before storage, embedding, provider calls, UI and export.
- Do not use experimental Node built-in SQLite APIs without an explicit Node minimum/ADR change. Test SQLite choice against the repository's supported Node/OS matrix.

## Execution process

Work in order by milestones M0–M7. Tasks may be split into smaller commits, but dependencies must be respected.

For each SMP task:
1. State its goal and acceptance criteria.
2. Inspect existing code and relevant contracts.
3. Write a focused failing test first (RED) and demonstrate the failure.
4. Implement the smallest change (GREEN).
5. Refactor while preserving behavior.
6. Run focused tests, then affected package tests, then required repository verification.
7. Update docs, ADRs, examples, generated manifests and tests.
8. Record task evidence in the implementation ledger.

Do not mark a task done because a type, file, route, command or test stub exists. Mark it done only when all acceptance conditions are demonstrated.

## Implementation ledger

Create/maintain `docs/implementation/shared-memory/PROGRESS.md` with:

- current baseline commit SHA;
- task ID and status (`not-started`, `in-progress`, `blocked`, `done`, `waived`);
- short implementation summary;
- changed files/packages;
- tests and exact commands run;
- test results;
- migration/compatibility notes;
- security/privacy review notes;
- risks and unresolved decisions;
- next task IDs and blockers.

Update the ledger after each task/commit. Do not fabricate progress.

## Parallelization

Use subagents only for independent audit or test-fixture tasks. Do not assign two agents to modify the same package/contracts simultaneously. The primary agent owns schema changes and integrates all branches. Have a separate reviewer inspect security boundaries and architecture after each milestone.

## Human approval boundaries

Commit, push and pull-request rules are in `AGENTS.md` §4. Do not merge, tag, publish npm packages, create remote repositories, create cloud infrastructure, expose credentials, or change external systems without explicit human approval. Do not run untrusted PR code. Prefer local tests and safe fixtures.

## Stop conditions

Stop implementation and report a blocker if:
- current source contradicts this plan and a maintainer decision/ADR is required;
- an existing data migration would be lossy without a safe backup/rollback;
- host lifecycle support is not documented or cannot be tested;
- a privacy/scope boundary cannot be enforced;
- implementation would require weakening current Kit approval, verification or architecture rules.

A blocker report must include evidence, affected task IDs, options, recommended decision and exact next action. Do not silently guess.

## Final report requirements

At completion, provide:
- task completion table for all SMP IDs;
- parity matrix against the current Claude-Mem documentation and supported host matrix;
- package/architecture diagram;
- CLI/MCP/API documentation links;
- migration and rollback instructions;
- security/privacy review results;
- CI/test/performance evidence;
- install/upgrade/repair/uninstall instructions;
- remaining explicit waivers and known limitations.

Never claim “full parity” while a required task, acceptance test, host compatibility check, or security boundary remains incomplete.
