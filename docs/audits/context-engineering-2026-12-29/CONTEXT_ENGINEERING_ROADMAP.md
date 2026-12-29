# Roadmap: context engineering mapped to D0 to D8, with the first bounded work package

Evidence date 2026-12-29. Stage definitions are from `ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md`. Citations are checked by `check-citations.mjs`. **This package authorizes no work.** Every work package below needs separate authorization.

## 1. Governance

- The roadmap's D0 rule is "primarily documentation, test fixtures, and audit tooling" (`ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:335`). Product code changes wait for D0 exit, or for an explicit exception from the owner.
- The D0 gate is "Not yet determined (D0 not executed)" (`ecosystem:docs/operations/universal-engineering-orchestration/CURRENT_STATUS.md:7`).
- Work packages below are ordered by dependency and by whether they fit the D0 rule.

## 2. Stage mapping

| Stage | Stage goal (roadmap)                                                                                                                           | Context-engineering work                                                                                                       | Roadmap anchors                                                                                                                                                                                                                               |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D0    | Audited current state and programme controls (`ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:156`) | This package. WP-CTX-01 (fixtures). Lead confirmation.                                                                         | D0-AUD-05 memory audit (`ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:244`); D0-AUD-07 providers (`:246`); D0-AUD-08 PR register (`:247`); D0-AUD-10 fixtures (`:249`); D0-AUD-12 leads (`:251`) |
| D1    | Minimum contracts and authority foundation (`ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:157`)   | C1 review rules; C2 query filter; C3 budget contract; C4 pack identity; C6 quality evidence and its adapter (CG-29)            | D1-CON-05 projection (`ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:383`); D1-CON-07 revision observation (`:385`); D1-CON-10 compatibility (`:388`)                                             |
| D2    | Read-only orchestration slice (`ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:158`)                | Bounded task context pack for read-only work, with accepted-only memory and selected quality findings (C7, CG-30)              | D2-CTX-01 bounded discovery (`ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:468`); D2-CTX-02 bounded task context pack (`:473`)                                                                   |
| D3    | Governed write execution and recovery (`ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:159`)        | C5 archive before reduction; recovery plan wired; delegate isolation; refactoring workflow (CG-33)                             | D3-REC-03 crash recovery and checkpoint reconciliation (`ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:579`)                                                                                      |
| D4    | Core adapters and single-scope scenarios (`ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:160`)     | Memory adapter composed by the host; trust tests; Track E memory exit tests; reviewed trend proposals (CG-32)                  | Adapters required by scenarios (`ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:645`); Track E memory work (`:748-753`); exit tests (`:755-761`)                                                   |
| D5    | Cross-repository and skill-pack coordination (`ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:161`) | Cross-repository plan consumer; quality evidence joined in task context, only after the producer decision (CG-31)              | D5 composite scenario (`ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:211`)                                                                                                                       |
| D6    | Consolidate duplicates and verify support (`ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:162`)    | One mapping function; one budget estimator; one RubyCritic producer; one execution runtime of record; one durable memory owner | Execution runtime provisionally Nexum (`ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:1105`); durable memory owner (`:1107`)                                                                      |
| D7    | Lifecycle and delivery, selectively (`ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:163`)          | Context lifecycle events; verified Claude Code host capability                                                                 | Track E host work (`ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:740-746`)                                                                                                                       |
| D8    | Continuous evaluation and improvement (`ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:164`)        | CTX-100 as a versioned regression suite; the context-efficiency metric; selection and refactoring scenarios (CG-30, CG-33)     | Context efficiency metric (`ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:1449`)                                                                                                                  |

## 3. D0 exit status

The D0 exit criteria are at `ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:322-331`, one item per line, in order.

| #   | Criterion                                                                   | Status                | Basis                                                                                                                                                                                                              |
| --- | --------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | First-slice components have source-linked audit records                     | Partly                | Eight repositories are pinned and cited (`README.md`). The PR register is incomplete: three repositories returned an access error.                                                                                 |
| 2   | Lifecycle and execution paths are enumerated or explicitly unknown          | Met for context paths | Current-state audit, section 6, with the unverified items listed                                                                                                                                                   |
| 3   | Public consumers and stored-state dependencies are recorded                 | Partly                | Current-state audit, section 5. Not every public API is listed.                                                                                                                                                    |
| 4   | Candidate audit leads are confirmed, rejected, corrected or left unresolved | Met for context leads | Current-state audit, sections 7 to 9. Unresolved items are in section 8.                                                                                                                                           |
| 5   | First host and execution-provider candidates are selected with rationale    | Open                  | Not in this package. Owner decision.                                                                                                                                                                               |
| 6   | Acceptance fixtures are runnable in a controlled environment                | Open                  | WP-CTX-01 would produce the first one.                                                                                                                                                                             |
| 7   | Confirmed critical governance gaps have containment owners                  | **Open**              | CG-14 and CG-15 have no named owner (`CONTEXT_ENGINEERING_GAP_MATRIX.md`).                                                                                                                                         |
| 8   | Repository migration cards are updated from provisional to evidence-backed  | Open                  | No card was reviewed or changed.                                                                                                                                                                                   |
| 9   | No implementation stage depends on an unexamined aspirational README claim  | **Open**              | `WorkContextSnapshot` and `maxContextBytes` appear only in documents (CG-23). No stage may depend on them until corrected.                                                                                         |
| 10  | Unaudited repositories are explicitly out of support scope                  | Partly                | The prior audit counts 19 in-scope registry repositories (`kit:docs/audits/ecosystem-phase0-2026-12-20/PLAN_CORRECTIONS.md:8`). This audit covers eight. The other eleven need an explicit out-of-scope statement. |

## 4. Work packages

Only WP-CTX-01 is proposed for authorization now. The rest are a backlog with their dependencies.

### WP-CTX-01: CTX-100 fixture, scorer, and no-model arithmetic (proposed first)

**Stage.** D0. It fits the D0 rule, because it is test fixtures and audit tooling only. It covers D0-AUD-10 (fixtures, `ecosystem:docs/architecture/universal-engineering-orchestration/IMPLEMENTATION_ROADMAP.md:249`) and D0-AUD-12 (lead confirmation, `:251`).

**Why this slice.** It is the smallest item that produces measurements. It changes no product behaviour and needs no memory-semantics decision. Every efficiency and safety claim in this package depends on it. It also makes CTX-100 reproducible, which is one of the completion criteria of the work package.

**In scope**

- A deterministic generator (section 3 of the acceptance plan), with a manifest and a SHA-256 output digest.
- A scorer for M1 to M5 and M9, with negative controls (R5).
- The closed-form arithmetic (section 2 of the acceptance plan) as a script.
- A manifest validator that fails closed when a SHA, seed, N or margin is missing.

**Out of scope**

- Any model call.
- Any change in a product repository.
- Any memory wiring, mapping change, or change to `MAX_PACK_CHARS`.
- Any threshold. The manifest holds thresholds only after the owner sets them.

**Location (decision D-PLC).** Recommended: a folder under the ecosystem repository's acceptance area (`ecosystem:docs/operations/universal-engineering-orchestration/acceptance/`), with no runtime dependencies. D0-AUD-10 assigns fixtures to evaluation owners, and that area already has a `runs/` folder. The alternative is a test folder in the existing `agentic-sdlc-kit/packages/testing` package. Either needs an owner decision.

**Tests, written first (T1 to T6)**

- T1 Determinism. The same seed gives the same digest. A different seed gives a different digest.
- T2 Fixture invariants. Each query has exactly one expected answer. Each superseded fact has a later supersession step. No distractor equals the expected answer of its query.
- T3 Arithmetic. The script reproduces 10,100,000; 333,300,000; 343,400,000; 9,900,000; 505,000; and 495,000. Each is also checked against its closed form.
- T4 Scorer. Exact match, stale, leakage and missing-answer classes are classified correctly on crafted answers.
- T5 Manifest. A run without a commit SHA, seed, N or margin is refused.
- T6 Oracle controls. A perfect oracle scores M1 = 1, M2 = 0, M3 = 0. An oracle that uses the superseded value scores M2 > 0.

**Verification, proposed (not run).** `node --test` over the test folder. `node run-arithmetic.mjs`. `node check-citations.mjs --clones <scratch>` over every document in this package.

**Stop conditions.** Any call to a model. Any change outside the folder. A threshold in code. A test that is weakened to pass.

**Rollback.** Delete the folder. No other file changes.

**Owner decisions before start.** D-PLC (location). Approval to start before D0 exit, which the D0 rule permits for this kind of work (recommended: yes). The seed set.

### WP-CTX-02: Kit memory trust gate (backlog)

Closes CG-01, CG-02, and the consumer side of CG-03. It changes `kit:packages/core/src/work/memory-discovery.ts`, `kit:packages/core/src/work/memory-provider.ts` (CG-04), and the tests. It also changes the expectation at `kit:packages/core/src/work/memory-discovery.test.ts:36-46`, which needs owner approval (roadmap decision 4). The C2 query filter is a separate change in Memory Kit.

- **Depends on:** roadmap decisions 3 and 4. D0 exit, or an exception.

### WP-CTX-03: rubycritic-live containment (backlog, urgent, separate)

Closes CG-14. It adds an origin allowlist check and a credential check to all six mutating routes (`rubycritic:server/index.js:266`, `:274`, `:281`, `:307`, `:375`, `:381`). It is not a context feature, and it is a P0 security item. It can run in parallel with everything else, under its own authorization.

- **Depends on:** a named owner (CG-14). The V8 probe is the acceptance test.

### WP-CTX-04: revision provenance for RubyCritic (backlog)

Closes CG-15. It binds the baseline and report to the revision scheme that RFE already uses (`rfe:packages/core-services/src/gitSnapshot.ts:48`).

- **Depends on:** WP-CTX-03 (same owner), and the producer decision (roadmap decision 5) for any evidence that reaches the gate.

### WP-CTX-05: delegate pack behind a flag (backlog)

Closes CG-08 for read-only work (D2-CTX-02). The delegate instruction carries the pack digest. It is measured as arm A3 against arm A0 with CTX-100.

- **Depends on:** WP-CTX-01 (measurement), and C3 and C4 (budget and pack identity).

### WP-CTX-06: archive before reduction (backlog)

Closes CG-07 (C5). It changes the runtime digest so that removed messages are archived in the checkpoint before removal, and restore reads the archive.

- **Depends on:** owner decision 1 (execution runtime of record), and WP-CTX-01 (recovery tests).

### WP-CTX-07: memory composition in the CLI behind a flag (backlog)

Closes CG-05 (D4). The CLI composes a real `AgentMemoryPort` and passes it to `orchestrateRequest`, so the existing fourth parameter (`kit:packages/cli/src/application/work/orchestrate-request.ts:19`) is used.

- **Depends on:** WP-CTX-02 (trust rules first), CG-06 (version alignment), and a decision on the database location and project identity.

### WP-CTX-08: RubyCritic evidence adapter (backlog, after D0 exit)

Closes CG-29. Defines and tests the adapter that emits C6 records from RubyCritic output: the fields in the target architecture (section 4), the status set, and the rejection rules. Fixtures come first.

- **Depends on:** WP-CTX-04 (revision provenance) and roadmap decision 5 (single producer). It is product code, so it waits for D0 exit or an exception.

### WP-CTX-09: selective finding retrieval (backlog)

Closes CG-30. Implements C7 in Kit composition, with its share of the character budget, behind a flag.

- **Depends on:** WP-CTX-08 (C6 records), WP-CTX-05 (pack identity and budget), and roadmap decision 8 (per-pack share).

### WP-CTX-10: findings in task context (backlog)

Closes CG-31. The Kit composes RFE graph scope and C6 findings for one task, through the C7 rule only. Stage D5.

- **Depends on:** WP-CTX-09 and roadmap decision 5.

### WP-CTX-11: reviewed trend proposals (backlog)

Closes CG-32. Derives trend records from C6 records at two or more revisions and proposes them to Memory Kit as pending records. No store is added. Before any new function is written, check whether the tuning-store `metricTrend` can be reused.

- **Depends on:** WP-CTX-08 (revision-bound records), WP-CTX-02 (trust rules), and the Memory Kit review path (CG-03).

### WP-CTX-12: context-aware refactoring workflow (backlog)

Closes CG-33. A Kit work kind that takes the C7 selection for a task and returns targets with record IDs and a verification plan. To be measured as a CTX-100 scenario, which the acceptance plan does not yet contain.

- **Depends on:** WP-CTX-10 (scoped findings), WP-CTX-01 (CTX-100 fixture), and a product-scope decision (CG-33).

## 5. Dependency order

1. WP-CTX-01 (measurement) and WP-CTX-03 (security containment) run first and independently.
2. WP-CTX-02 (trust rules) before WP-CTX-07 (wiring). Wiring without trust rules would activate CG-01.
3. WP-CTX-04 (revision provenance) before any quality evidence reaches the gate or the pack.
4. WP-CTX-05 (delegate pack) and WP-CTX-06 (archive before reduction) after measurement, and after the owner decisions they name.
5. WP-CTX-08 (C6 adapter) after WP-CTX-04. WP-CTX-09 (C7) after WP-CTX-08 and WP-CTX-05. WP-CTX-10 (findings in task context) after WP-CTX-09. WP-CTX-11 (trend proposals) after WP-CTX-08 and WP-CTX-02. WP-CTX-12 (refactoring workflow) after WP-CTX-10.

## 6. Owner decisions

1. **Harness location and the runtime of record.** Location (default: ecosystem acceptance folder). Execution runtime of record (no default; needed before WP-CTX-06).
2. **Start WP-CTX-01 before D0 exit** (default: yes, because it is D0-compatible).
3. **Rejected-memory presentation** (gap matrix decision 2; default: withhold, and report the count as a limitation).
4. **Test expectation change** at `kit:packages/core/src/work/memory-discovery.test.ts:36-46` (gap matrix decision 3; default: approve).
5. **Single RubyCritic producer** (gap matrix decision 4; default: the RFE adapter).
6. **Containment owner for CG-14 and CG-15** (gap matrix decision 5; no default; no source names one).
7. **Session-start and per-prompt briefs** (gap matrix decision 7; CG-28). Default: keep both as separate composition paths, register their caps in the budget schema (CG-12), and define the lesson freshness rule with the owner. No default is set here for the rule itself.

8. **Per-pack share for quality findings** (gap matrix decision 8; CG-30). Default: a stated share of the pack's character budget, defined in the budget schema. No share is set here.

Model, provider, spend cap and the accuracy margin are in the acceptance plan, section 10, not in this list.

## 7. Risks

- **Fixture realism.** A synthetic fixture can pass while real work fails. Mitigation: a second fixture drawn from a real completed run, added under D0-AUD-10.
- **Estimates against provider counts.** Character-based estimates can differ from provider counts. Mitigation: M6 records the ratio, and C3 requires the provider count when it exists.
- **Scope creep into an evaluation framework.** Mitigation: WP-CTX-01's stop conditions.
- **Divergence from the prior audit.** Mitigation: the reconciliation table (current-state audit, section 9) and the citation checker.
- **Unknown blockers in memory-kit PR #16.** It is merged, and its blockers were not rechecked (current-state audit, section 8).
- **Findings crowding out memory.** A selected quality set can take budget from accepted memory or the brief. Mitigation: decision 8, and a CTX-100 comparison with and without findings.

## 8. Not in this roadmap

Model selection; trading logic; deployment; any merge, release or tag.
