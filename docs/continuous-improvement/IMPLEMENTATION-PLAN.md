# Continuous repository improvement: implementation plan

The architecture is in [ADR-0028](../adr/ADR-0028-continuous-repository-improvement.md) (revision 2). This plan splits it into PR-sized tasks. Every task passes `pnpm run verify`, and a human merges it. No task merges, releases or publishes.

There are two targets, and they never mix:

- **`project`**: findings about the user's own repository. They stay local, or go to that repository's own issues.
- **`kit`**: defects of the kit itself. They go upstream only as allowlisted records that the user previews and submits. The user-facing explanation is in [PRIVACY.md](PRIVACY.md).

## Rules for every task

- The PR lists the acceptance tests it adds and their results.
- Unit tests make no network calls. GitHub, `git` and Ollama are tested through fakes.
- Any test that touches findings, records, issues, PRs or reports also checks that no matched value, and no user or project term, appears in the output.
- New dependencies need maintainer approval before they reach `pnpm-lock.yaml`, as AGENTS.md requires.

## Status

| Task                        | Status                                      |
| --------------------------- | ------------------------------------------- |
| P0.1 ADR-0028 and this plan | Proposed; waiting for maintainer acceptance |
| P1.1, P1.2                  | Done                                        |
| PF.1 to PF.6                | Done                                        |
| Everything else             | Planned                                     |

## P0: architecture

| Task | Scope                             | Acceptance                                                   |
| ---- | --------------------------------- | ------------------------------------------------------------ |
| P0.1 | ADR-0028 revision 2 and this plan | A maintainer accepts ADR-0028 and answers its open questions |

## P1: deterministic discovery (`project` target)

| Task        | Scope                                                                                           | Acceptance                                                                                                                                                                                  |
| ----------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1.1 (done) | `Finding` and `ScanReport` contracts, PII scanner in `core/src/improvement`, `kit improve scan` | No matched value appears in any output. Hex commit SHAs and decimal constants are not false positives. The repository-wide PII gate was removed by maintainer decision (ADR-0028, Context). |
| P1.2 (done) | Secret findings come from `detectSecrets`. secret-guard gains an Anthropic key rule             | Four secret shapes are detected. A secret span is not reported again as PII. secret-guard's own tests are unchanged and passing.                                                            |
| P1.3        | Issue key `issueKey(rule, path)`, and grouping of findings by key                               | Moving a finding to another line keeps its key. The key contains no value.                                                                                                                  |
| P1.5a       | Architecture findings from the `check-architecture` rules                                       | A fixture with a forbidden import gives exactly one finding at that line                                                                                                                    |
| P1.5b       | Verification findings from `kit verify` report failures                                         | Fixture reports give exactly the expected findings, and a passing report gives none                                                                                                         |
| P1.5c       | Dependency findings from an audit JSON file given as input (no network)                         | One high-severity advisory gives one finding, and an empty audit gives none                                                                                                                 |

## PF: upstream kit feedback (`kit` target)

| Task        | Scope                                                                                                                                         | Acceptance                                                                                                                                                                                                                                               |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PF.1 (done) | `KitFeedback` and `ImprovementConfig` contracts                                                                                               | Strict allowlist with unknown fields rejected. The error-text character set can't hold `/`, `\`, `@`, quotes or underscores. Error codes are an enumeration.                                                                                             |
| PF.2 (done) | Deterministic scrubber with a second check (PII and secret detectors)                                                                         | Installation literals, typed arguments, URLs, emails, quoted strings, paths, file names, hex, digit runs and code-like identifiers are removed. An all-letter AWS key that slips past the scrubber's patterns is caught by the second check.             |
| PF.3 (done) | `.ai-kit/improvement.yml` loader                                                                                                              | A missing file means capture is off. Unknown keys and wrong types fail with the field path. YAML aliases are refused.                                                                                                                                    |
| PF.4 (done) | Opt-in capture after a failing command                                                                                                        | With capture off, nothing is written. Exit codes are unchanged. Only runtime failures of known commands are captured. Project, repository, branch, author and typed-argument terms never reach the record.                                               |
| PF.5 (done) | `kit improve scan --target kit` and `kit improve issues --target kit`                                                                         | Preview and `--submit` never call `gh`. `--submit --yes` searches for a duplicate, then files. An existing issue is linked, not filed again. A missing `gh` gives a prefilled link. A record tampered on disk with PII is blocked before `gh` is called. |
| PF.6 (done) | `PRIVACY.md`, written for the people who install the kit                                                                                      | It covers what is recorded, what is never sent, how to opt in and send, and the residual risk                                                                                                                                                            |
| PF.7        | Kit-repository intake: label incoming `[kit-feedback]` issues, and reproduce each on a kit-owned fixture before it is eligible for `auto-fix` | A report with no reproducing fixture is never eligible. Customer code is never requested.                                                                                                                                                                |

## P2: privacy gate, triage and `project` issue sync

| Task | Scope                                                                                                        | Acceptance                                                                                                                   |
| ---- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| P2.1 | Apply `egressFindings` to every outbound text: project issue bodies, PR bodies and reports                   | A seeded value blocks the write and names the rule only. A detector error blocks too.                                        |
| P2.2 | GitHub adapter in `cli` (REST): list issues by label, create and update issues, read collaborator permission | Tested against a local fake server. A 401, 403 or 5xx gives a clear exit 2, and a write is never blindly retried.            |
| P2.3 | `kit improve issues --target project`: dry-run by default, `--sync` to write to the user's own repository    | Two runs create no duplicates. Bodies hold evidence and acceptance criteria but no values. The bot never applies `auto-fix`. |
| P2.4 | `kit improve review`: submits focused review requests to ci-agent (see the related track below)              | No second review engine exists in the kit. A model-only candidate never becomes an issue.                                    |
| P2.5 | `improvement-discovery.yml`: weekly and on dispatch, tooling from the default branch, `issues: write` only   | A structural check finds no write permission beyond `issues`                                                                 |

## P3: issue-driven execution

| Task | Scope                                                                                                    | Acceptance                                                                                                                                                               |
| ---- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P3.1 | Ollama Cloud provider implementing `AgentProvider` (new dependency, needs approval)                      | A missing key gives `AGENT_PROVIDER_NOT_CONFIGURED`. A model error never marks a phase complete. The context window is explicit and never silently truncated.            |
| P3.2 | Eligibility: the `auto-fix` label, a labeller with write permission, and the path allowlist and denylist | Each refusal case gives its reason                                                                                                                                       |
| P3.3 | Model context builder (ADR-0028 §2 and §9)                                                               | A file with a secret is never sent. The journal holds hashes, not content.                                                                                               |
| P3.4 | `kit improve run --issue <n>` through `AgentGateway` and `kit fix`                                       | On a fixture: the failing test comes first, then green, then `kit verify` passes, and the patch stays inside the allowlist. Unattended local runs are refused until #49. |

## P4: PR and CI integration

| Task | Scope                                                                       | Acceptance                                                                 |
| ---- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| P4.1 | Three-job `improvement-execution.yml` (`agent`, `verify`, `deliver`)        | Write permissions only in `deliver`. No repository code runs in `deliver`. |
| P4.2 | Draft PR body: issue link, evidence and verification results, privacy-gated | The body contains no value, and the PR is a draft                          |
| P4.3 | AI review on bot PRs, through the GitHub App token and the review gate      | Checked manually during the pilot                                          |

## P5: weekly maintenance

| Task | Scope                                                  | Acceptance                                                   |
| ---- | ------------------------------------------------------ | ------------------------------------------------------------ |
| P5.1 | `kit improve report`: health report, markdown and JSON | Counts match the fixture, with no values                     |
| P5.2 | `improvement-review.yml`, run weekly for each target   | Two runs with no repository change create no new issue or PR |

## P6: measured learning (deferred)

Outcomes are recorded as ADR-0026 learning events. Graduation into rules waits on #46 and #47, model choice on #48, and unattended local runs on #49.

## Related track: ci-agent review redesign

AI review becomes focused requests: correctness, security, testing, architecture, performance, maintainability, documentation, and custom. Each request has its own context budget and an explicit model and context window.

Reviews are costly, so a deterministic review gate runs before any model call. It requires:

- the PR is not a draft
- the required CI checks are complete and green on the head commit
- the head is not from a fork
- this head commit has not already been reviewed for this request
- the diff fits the request's budget

The gate applies to manual, comment-triggered and automatic requests alike. `kit improve review` (P2.4) submits requests to that engine and never builds its own.

## Dependencies

```text
P1.3 -> P2.3
P1.5a / P1.5b / P1.5c are independent after P1.3
PF.1 -> PF.2 -> PF.3 -> PF.4 -> PF.5 -> PF.6   (done)   PF.7 needs P1.5b fixtures
P2.1 + P2.2 + PF.3 -> P2.3 -> P2.5
ci-agent review redesign -> P2.4, P4.3
P2.1 + P2.2 -> P3.2 -> P3.3 -> P3.4 -> P4.1 -> P4.2 -> P4.3
P2.3 + P4.x -> P5.1 -> P5.2
```
