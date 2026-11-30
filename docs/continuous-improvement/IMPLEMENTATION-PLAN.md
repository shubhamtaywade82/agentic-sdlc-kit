# Continuous repository improvement: implementation plan

The architecture is in [ADR-0028](../adr/ADR-0028-continuous-repository-improvement.md). This plan splits it into PR-sized tasks. Each task lands as one PR on a feature branch, passes `pnpm run verify`, and is merged by a human. No task merges, releases or publishes.

Pilot: this repository only. Other repositories adopt the reusable workflows after P5 is proven here.

## Rules for every task

- One PR per task. The PR lists the acceptance tests it adds and their results.
- No network in unit tests. GitHub and Ollama are tested through fakes.
- Each test that touches findings, issues, PRs or reports also checks that no matched value appears in the output.
- New dependencies need maintainer approval before they reach `pnpm-lock.yaml`, as AGENTS.md requires.

## P0: architecture

| Task | Scope                  | Acceptance                                                         |
| ---- | ---------------------- | ------------------------------------------------------------------ |
| P0.1 | ADR-0028 and this plan | A maintainer accepts ADR-0028, and its open questions are answered |

## P1: deterministic discovery

| Task                   | Scope                                                                                                                               | Acceptance                                                                                                                                                                                  |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1.1 (done, `fd8d341`) | `Finding` and `ScanReport` contracts, PII scanner in `core/src/improvement`, `kit improve scan`, `pii-scan.yml`                     | 27 core tests and 9 CLI tests pass. Full scan of this repo returns 0 findings. A PR that adds a valid Aadhaar fails the gate, and one that only touches files already on the base does not. |
| P1.2                   | Secret rules move to `detectSecrets` (ADR-0028 §7). Remove the four duplicated regexes and map secret-guard detections to `Finding` | The same four secret fixtures are still detected, existing secret-guard tests are unchanged, and no value appears in output                                                                 |
| P1.3                   | Issue key: `issueKey(rule, path)`, and grouping of findings by key                                                                  | Moving a finding to another line keeps its key. The key contains no value. Two rules in one file give two keys.                                                                             |
| P1.4                   | `.ai-kit/improvement.yml`: zod schema in `contracts`, loader in `core`                                                              | A missing file means read-only defaults. An invalid file exits 2 with the field path. Unknown keys are rejected.                                                                            |
| P1.5a                  | Architecture findings: run the `scripts/check-architecture.ts` rules as a finding source                                            | A fixture with a forbidden import gives exactly one finding at the import line                                                                                                              |
| P1.5b                  | Verification findings: parse `kit verify` report failures (lint, typecheck, test)                                                   | Fixture reports produce exactly the expected findings, and a passing report produces none                                                                                                   |
| P1.5c                  | Dependency findings from an audit JSON file given as input (no network)                                                             | A fixture audit with one high-severity advisory gives one finding. An empty audit gives none.                                                                                               |

## P2: privacy, triage and issue sync

| Task | Scope                                                                                                                                            | Acceptance                                                                                                                                                                                                    |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P2.1 | Privacy gate in `cli`: scans any outbound text with PII rules and `detectSecrets`, fail-closed                                                   | A draft body with a seeded Aadhaar, PAN or token is blocked with the rule name only. A clean body passes. A scanner error blocks.                                                                             |
| P2.2 | GitHub adapter in `cli` (REST over `fetch`): list issues by label, create and update issues, read collaborator permission                        | Tests run against a local fake server. A 401, 403 or 5xx gives a clear exit 2 and never retries a write blindly.                                                                                              |
| P2.3 | `kit improve issues`: dry-run by default, `--sync` to write                                                                                      | Running twice creates zero duplicates (marker match). The body has evidence and acceptance criteria, but no value. Labels are `sdlc:discovered`, `priority:*` and `type:*`. The bot never applies `auto-fix`. |
| P2.4 | `kit improve review`: prioritisation, plus optional model candidates kept out of `issues` until confirmed                                        | A model-only candidate never produces an issue. A candidate a deterministic check confirms does.                                                                                                              |
| P2.5 | `improvement-discovery.yml`: weekly and on dispatch, `scan`, then `issues --sync`, with tooling from the default branch and `issues: write` only | A structural check shows no write permission beyond `issues`. A dispatch dry run lists drafts without writing.                                                                                                |

## P3: issue-driven execution

| Task | Scope                                                                                                         | Acceptance                                                                                                                                                                                                                                              |
| ---- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P3.1 | Ollama Cloud provider implementing `AgentProvider` (new dependency `@nemesis-oss/ollama-sdk`, needs approval) | Contract tests use a mock transport. A missing key gives `AGENT_PROVIDER_NOT_CONFIGURED`. A model error never marks a phase complete.                                                                                                                   |
| P3.2 | Eligibility: the `auto-fix` label, a labeller with write permission, and the path allowlist and denylist      | Each of these is refused with its reason: no label, a labeller without write permission, a denylisted path, an auth, crypto, financial, migration or public-API area, and `.github/**`.                                                                 |
| P3.3 | Model context builder (ADR-0028 §6)                                                                           | A file with a secret is never sent. A file outside the allowlist is never sent. In `redacted` mode, values are replaced. The journal holds hashes, not content.                                                                                         |
| P3.4 | `kit improve run --issue <n>` through `AgentGateway` and the `kit fix` engine, producing a patch and evidence | End to end on a fixture repo with a mock provider: the failing test comes first, then green, then `kit verify` passes, and the patch stays inside the allowlist. Without TDD evidence, the run fails. Unattended local mode is refused until #49 lands. |

## P4: PR and CI integration

| Task | Scope                                                                                   | Acceptance                                                                                                                                              |
| ---- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P4.1 | `improvement-execution.yml` with three jobs: `agent`, `verify`, `deliver` (ADR-0028 §9) | A structural check: write permissions only in `deliver`, and no checkout of repository code or install in `deliver`. `agent` has no GitHub write token. |
| P4.2 | Draft PR body: issue link, evidence summary, verification results, privacy-gated        | The body links the issue, contains no value, and the PR is a draft                                                                                      |
| P4.3 | `ai-review` on bot PRs, through the GitHub App token                                    | During the pilot, one fixture issue produces a draft PR with an advisory review. This is checked manually and recorded in the PR.                       |

## P5: weekly maintenance

| Task | Scope                                                                                                  | Acceptance                                                                                                                      |
| ---- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| P5.1 | `kit improve report`: health report, markdown and JSON                                                 | Counts match the findings and issue state in a fixture. There are no values.                                                    |
| P5.2 | `improvement-review.yml` weekly: `scan`, `issues --sync`, `report`, and `run` only for labelled issues | Two consecutive runs with no repository change create no new issue or PR. A run with nothing actionable writes the report only. |

## P6: measured learning (deferred)

Outcomes (fix accepted, rejected or reverted; verification results) are recorded as ADR-0026 learning events. Graduation into rules waits on #46 (benchmark) and #47 (validated CLSE). Model choice uses #48 once measured routing exists. Unattended runs outside CI wait on #49.

## Dependencies

```text
P1.1 -> P1.2 -> P1.3 -> P2.1 -> P2.2 -> P2.3 -> P2.5
P1.4 -> P2.3, P3.2
P1.5a / P1.5b / P1.5c are independent after P1.3
P2.1 + P2.2 + P1.4 -> P3.2 -> P3.3 -> P3.4 -> P4.1 -> P4.2 -> P4.3
P2.3 + P4.x -> P5.1 -> P5.2
```
