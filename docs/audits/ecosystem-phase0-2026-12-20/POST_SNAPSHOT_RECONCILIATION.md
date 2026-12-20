# POST_SNAPSHOT_RECONCILIATION — Phase 0 (agentic-sdlc-kit #366)

> Dated addendum to the Phase 0 snapshot (2026-12-20, 03:30–03:50 UTC). The snapshot files are not rewritten. This file records (1) corrections found on re-check, (2) changes on default branches after the snapshot that change a finding, and (3) what was and was not re-verified.

Re-checked: 2026-12-20, 19:25 UTC. Local clones read at their default branches: `agentic-sdlc-kit`, `agentic-mods`, `nexum` and `agent-memory-kit` (after `git fetch`; the cited SHAs resolve). Remote state read through the GitHub REST API.

## 1. Corrections

| Where | Snapshot said | Correct statement (verified 19:25 UTC) |
|---|---|---|
| `CROSS_REPO_GAP_LEDGER.md`, GAP-001 evidence (corrected in place) | `grep -rn kit-completion-gate src` returns only `src/orchestration/kit-orchestration-port.ts` | `git grep -n kit-completion-gate 4f3d765 -- src` returns no match. The only importer is `tests/governance/kit-completion-gate.test.ts`. `kit-orchestration-port.ts` does not reference the gate. The finding (gate uncalled, caller-supplied verdict) stands. |
| Issue #366 body, "Known entry points" | `nexum#130` open; `agentic-mods#47/#48` open; `agent-memory-kit#18` open | Stale at the snapshot. Already recorded in `PLAN_CORRECTIONS.md` items 2, 3, 6 and 7. |

## 2. Changes since the snapshot

| Item (finding) | Snapshot state | State at 2026-12-20 19:25 UTC | Effect on the finding |
|---|---|---|---|
| agent-memory-kit #16 (C4, GAP-014, TK-08) | Open; head `2ebada5`; three blockers | Merged 2026-12-20 18:46:08Z by the owner account. Head `67d705c`; merge commit `33ca16b` | Changed. See §2.1 |
| Kit #371, release 2.9.1 | Merged 03:31Z | Merged 2026-12-20 03:31:44Z | None |
| Kit #381, release 2.10.0 | Not in the snapshot | Merged 2026-12-20 15:24:14Z | None |
| Kit #392, release 2.10.1 | Not in the snapshot | Merged 2026-12-20 15:59:15Z | None |
| Mods `KIT_BACKED_WORKFLOWS` (GAP-007) | 2 of 7 Kit workflows at `14af128` | Still 2 of 7 on `origin/main` (`packages/core/src/kit-bridge.ts:62-65`) | None |
| Mods tdd-conductor phase state (GAP-005) | Phase kept in `$.store`, `14af128` `register.tsx:38-52` | Same behaviour on `origin/main`: `mods/tdd-conductor/src/register.tsx:58` (`$.store.set('phase', phase)`). Mods #51 (merged 2026-12-20 11:46:24Z) changed the write verdict, not phase storage | None. Line citation moved |

### 2.1 agent-memory-kit #16 (C4, GAP-014, TK-08)

Verified on `origin/main` after the merge (`33ca16b`):

- **Recall has changed.** `src/adapters/memory-port.ts:77` reads the stored decision and defaults to `'pending'`. The snapshot's statement "`recall` hard-codes `review_status: 'pending'`" is superseded at `33ca16b`. It remains true at the snapshot SHA `aa48d4b`.
- **Blocker 1 is still open on main.** A caller can store `accepted`, and the reviewer is fixed. `src/adapters/memory-port.ts:99` passes the caller's `record.review_status` to `recordReviewDecision` with the reviewer constant `'memory-port'`.
- **Blocker 2 is reworded, not resolved on the record.** The docs no longer say "accepted". `docs/SECURITY_EVIDENCE_MATRIX.md:66` now says MEM-018 conformance is "implemented and verified". Whether decision D2 is closed is recorded in the decision register, which is outside this repo. Status: **Unknown**.
- **Blocker 3 is partly addressed.** `docs/SECURITY_EVIDENCE_MATRIX.md:54` now states the gap: remote `https://` providers and `allowPrivateNetwork: true` are still permitted, and loopback-only `ollama-sdk` routing is MEM-019. Whether D1a is satisfied is outside this repo.
- **Merge basis.** The only review on record is `COMMENTED` (2026-12-19 04:28:24Z, shubhamtaywade82). Branch protection requires 0 approvals, so the merge met policy. The blocker is a code fact, not a process fact.

## 3. Claims re-verified (15)

| # | Claim | Checked at | Result |
|---|---|---|---|
| 1 | GAP-001: the Kit completion gate has no caller in `src` | nexum `4f3d765` | Uncalled: confirmed. Citation corrected (§1) |
| 2 | GAP-002: `requireKitWorkflow` defaults to `false` | nexum `4f3d765`, `src/orchestration/mission/mission-policy.ts:151` | Confirmed |
| 3 | GAP-005: tdd-conductor keeps the phase in `$.store` | Mods `14af128` | Confirmed |
| 4 | GAP-007: Mods reaches 2 of 7 Kit workflows | Mods `14af128` and `origin/main` | Confirmed |
| 5 | Kit CI has an `opencode-conformance` job (`ci.yml:206`) | Kit `3af9163` | Confirmed |
| 6 | Kit #363 (OpenCode guard) is merged | Kit PR API | Confirmed (2026-12-19 07:21:09Z) |
| 7 | No package manifest lists `agent-memory-kit` | 9 in-scope repos, `HEAD` `*package.json` | Confirmed within scope. Out-of-scope repos not checked |
| 8 | `agent-memory-kit` has never been released | Repo releases and tags API | Confirmed: 0 releases, 0 tags |
| 9 | Branch protection on `main`: 0 required approving reviews | kit, mods, nexum, agent-memory-kit, ci-agent, agentic-rails-pack, rails-flow-explorer | Confirmed for all seven. `ollama-sdk` not checked (outside this session's GitHub scope) |
| 10 | Snapshot merges: nexum #130 and #129, Mods #47 and #48, agent-memory-kit #18 | Each PR API | Confirmed: 03:02:48Z, 03:19:17Z, 03:02:25Z, 03:10:32Z, 03:02:14Z |
| 11 | Kit release PRs: 2.9.1, 2.10.0, 2.10.1 | Kit PR API | Timestamps recorded in §2 |
| 12 | agent-memory-kit #16 merged, by the owner account | PR API | Changed. §2.1 |
| 13 | Recall behaviour on agent-memory-kit `main` | `src/adapters/memory-port.ts` | Changed. §2.1 |
| 14 | Caller-supplied decision with a constant reviewer | `src/adapters/memory-port.ts:99` at `33ca16b` | Still true. Blocker 1 open |
| 15 | Docs claims behind blockers 2 and 3 | `docs/SECURITY_EVIDENCE_MATRIX.md:54,66` | Changed. §2.1 |

## 4. Not re-verified

- `ollama-sdk` (#192, #194 and its protection): outside this session's GitHub scope.
- Anything cited as "outside this repo": the maintainer's records, the decision register (D1a–D6) and the sprint report. These are not reproducible here.
- `GOVERNANCE_AUTHORITY_MAP.md`, `ECOSYSTEM_CAPABILITY_MATRIX.md` and `ECOSYSTEM_ROADMAP.md`: not re-checked row by row. Their labels are unchanged from the snapshot.
- The rest of the gap ledger and the audit's other findings: not re-verified individually. Their labels are unchanged.

## 5. Status for #366

- The five required artifacts exist (`ECOSYSTEM_AUDIT.md`, `ECOSYSTEM_CAPABILITY_MATRIX.md`, `GOVERNANCE_AUTHORITY_MAP.md`, `CROSS_REPO_GAP_LEDGER.md`, `ECOSYSTEM_ROADMAP.md`), with `PLAN_CORRECTIONS.md` alongside them. They record exact SHAs.
- All eight workstreams (A–H) have findings. D is covered by cross-reference to A6–A9.
- Of the 15 claims re-checked, one citation was wrong and is corrected (§1). One finding was superseded and two changed status after the snapshot (§2.1). None of these changes the Phase 0 answer, which is that the ecosystem is individually developed components with partial integration.
