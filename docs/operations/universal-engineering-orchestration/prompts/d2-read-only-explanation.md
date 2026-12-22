Implement the bounded D2 read-only explanation vertical slice and acceptance scenario AE-01.

Read:
- `<DOCS_DIR>/UNIVERSAL_WORK_ORCHESTRATION.md`
- `<DOCS_DIR>/WORK_INTENT_TAXONOMY.md`
- `<DOCS_DIR>/CAPABILITY_DISCOVERY_AND_ROUTING.md`
- `<DOCS_DIR>/ADAPTIVE_WORKFLOW_RECIPES.md`, explanation sections
- `<DOCS_DIR>/DEVELOPER_CONTEXT_AND_REPOSITORY_CATALOG.md`, local context sections
- `<DOCS_DIR>/ACCEPTANCE_AND_EVALUATION_PLAN.md`, AE-01 and relevant negative cases

Use fixture: `<FIXTURE>`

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
