You are starting a new work session on the Universal Engineering Orchestration programme.

The architecture documents are located at:
`<DOCS_DIR>`

The available repository workspace is:
`<WORKSPACE>`

Read `<DOCS_DIR>/README.md` first. Follow its AI agent operating contract.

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
