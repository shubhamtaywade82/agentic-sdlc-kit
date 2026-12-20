# UEO prompt pack

**Status:** Proposed. No prompt in this pack has been run to completion against a real repository.

A tool-neutral prompt pack for Claude Code, OpenCode, Agy, and similar coding agents. Each file in this directory is one prompt, ready to paste or attach as it stands. The canonical operating rules are in the [architecture README](../../../architecture/universal-engineering-orchestration/README.md); these prompts only apply them.

## How to use the pack

1. Invoke a prompt explicitly. Do not load the pack, or run it, merely because a repository was opened.
2. Run the prompts **sequentially and one work package at a time**. Do not paste the whole set into an agent and ask it to complete the programme in one session.
3. After each implementation prompt, run `verify.md` in a fresh session.
4. Run `gate-review.md` before advancing the roadmap or changing a support status.
5. Use read-only or plan mode for audits and reviews where the host supports it.
6. Do not provide production credentials, and do not permit live release or deployment operations, for any prompt here.
7. If the agent cannot access a required repository or the canonical documents, it must report that limitation instead of inferring behavior from documentation.

## Placeholders

Replace every placeholder before use. The list is the complete set that appears in the prompt files.

| Placeholder | Meaning |
|---|---|
| `<DOCS_DIR>` | The canonical architecture directory, `agentic-sdlc-kit/docs/architecture/universal-engineering-orchestration`. Programme records (audits, work packages, acceptance runs) live in the sibling `docs/operations/universal-engineering-orchestration` directory. |
| `<WORKSPACE>` | Directory that contains the relevant repository checkouts. |
| `<REPO>` | Repository being audited or changed. |
| `<TARGET>` | Target repository or component of the assignment. |
| `<PROVIDER>` | Provider, runtime, host, or adapter being integrated. |
| `<WP_ID>` | Work-package identifier. |
| `<STAGE>` | Roadmap stage (`D0` to `D8`). |
| `<FIXTURE>` | Selected acceptance fixture. |
| `<ASSERTION>` | Failed acceptance assertion being repaired. |

## Prompts

| File | Pack label | Stage | Purpose |
|---|---|---|---|
| `00-bootstrap.md` | Prompt 0 | Bootstrap | Bootstrap the workspace and select the next work package |
| `01-next-work-package.md` | Prompt 1 | Bootstrap | Default "next bounded work package" prompt |
| `d0-repository-audit.md` | Prompt 2 | D0 | Audit one repository |
| `d0-consolidate-and-select-fixtures.md` | Prompt 3 | D0 | Consolidate authority findings and select fixtures |
| `d1-contract-foundation.md` | Prompt 4 | D1 | Implement the minimal D1 foundation |
| `d2-read-only-explanation.md` | Prompt 5 | D2 | Implement and verify AE-01 |
| `d3-execution-adapter.md` | Prompt 6 | D3 | Implement one governed execution adapter |
| `d3-defect-repair.md` | Prompt 7 | D3 | Implement and verify AE-02 defect repair |
| `d3-recovery-and-rollback.md` | Prompt 8 | D3 | Adversarial recovery and rollback verification |
| `d4-single-scenario.md` | Prompt 9 | D4 | Implement one D4 scenario |
| `d4-supporting-integration.md` | Prompt 10 | D4 | Integrate one host, memory, or CI adapter |
| `d5-cross-repository.md` | Prompt 11 | D5 | Implement and verify AE-07 |
| `d6-consolidation.md` | Prompt 12 | D6 | Shadow routing comparison and safe consolidation |
| `d7-lifecycle-expansion.md` | Prompt 13 | D7 | Expand one lifecycle activity |
| `d8-regression-evaluation.md` | Prompt 14 | D8 | Regression evaluation and support restriction |
| `verify.md` | Prompt V | Any | Independent verification in a fresh session |
| `repair-failed-assertion.md` | Prompt F | Any | Repair a failed acceptance assertion |
| `resume.md` | Prompt R | Any | Resume an interrupted work package safely |
| `gate-review.md` | Prompt G | Gate | Independent roadmap gate and support review |
| `final-acceptance.md` | Prompt Final | Final | Run the integrated initial acceptance demonstration |

## Sequence

Labels are the pack labels from the table above.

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

For everyday use, **Prompt 0 followed by Prompt 1, Prompt V, and Prompt G** is sufficient. The stage-specific prompts give tighter control when a critical vertical slice is being implemented.
