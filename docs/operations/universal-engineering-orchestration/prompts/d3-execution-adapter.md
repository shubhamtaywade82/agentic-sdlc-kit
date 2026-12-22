Implement one bounded execution-provider adapter for D3.

Provider: `<PROVIDER>`

Read:
- `<DOCS_DIR>/CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md`, execution integration
- `<DOCS_DIR>/GOVERNANCE_AND_AUTONOMY_MODEL.md`
- `<DOCS_DIR>/UNIVERSAL_WORK_CONTRACTS.md`, execution and policy contracts
- `<DOCS_DIR>/ACCEPTANCE_AND_EVALUATION_PLAN.md`, AC-GOV and AC-EXE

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
