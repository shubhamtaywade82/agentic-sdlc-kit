Perform a source-grounded D0 audit of:

Repository: `<REPO>`
Audit purpose: `<FIRST-SLICE OR AUTHORITY QUESTION>`

Follow the audit requirements in:
- `<DOCS_DIR>/ECOSYSTEM_MIGRATION_MAP.md`
- `<DOCS_DIR>/CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md`
- `<DOCS_DIR>/IMPLEMENTATION_ROADMAP.md`, stage D0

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
