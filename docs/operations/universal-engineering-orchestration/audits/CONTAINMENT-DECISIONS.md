# Containment Decisions (D0)

- Date: 2026-12-20
- Scope: Proposed containment posture before any UEO implementation.

## Decisions

1. No repository rewrites, merges, releases, deployments, or destructive Git actions are authorized by these documents.
2. Shadow routing must perform no writes or external effects until D3 evidence.
3. Nexum adapter remains Kit-specific; do not treat as governed UEO execution runtime until contract audit.
4. agentic-mods host adapter remains unverified; no host integration changes until boundary audit.
5. Active PRs (including #379 Phase 0 ecosystem audit) must be reconciled with this consolidated audit before disposition.

## Next

- Consumer/state inventory per repository.
- Active-PR separation notes.

## Active-PR reconciliation (D0, 2026-12-20)

Observed via `gh pr list --state open`:
- agentic-sdlc-kit: #379 (docs(audit): add Phase 0 ecosystem audit for #366, branch docs/phase0-ecosystem-audit), #378 (Work intake router and advise-don't-block gates, ADR-0052), #377 (refactor: split five source files over 300 lines, AGENTS.md §3).
- nexum: no open PRs returned (remote origin shubhamtaywade82/nexum).

Notes:
- PR #379 (Phase 0 ecosystem audit) overlaps D0 scope and may supersede/duplicate this consolidated audit; reconcile content before disposition (risk noted in D0-CONSOLIDATED §7).
- PRs #378/#377 touch kit host/intake and file-size refactors; not reviewed for code content in this pass. Do not assume they change adapter contract; verify against `src/domains/agentic-sdlc-kit/adapter.ts` mirror-sync tests before merging.
- Nexum branch `fix/nex-016-benchmark-guard-exit` carries uncommitted AGENTS.md + untracked dirs; preserve (no stash/clean).
