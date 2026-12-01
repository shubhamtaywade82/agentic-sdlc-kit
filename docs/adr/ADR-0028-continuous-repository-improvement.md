# ADR-0028: Continuous repository improvement (`kit improve`): two targets, privacy by construction, one engine

Status: Accepted (revision 2: adds the project and kit targets and the upstream privacy model; removes the repository-wide PII gate). Accepted by the maintainer on 2026-11-30.
Date: 2026-11-30
Related ADRs: ADR-0008 (project profile), ADR-0016 (self-evolution ladder), ADR-0019 (hybrid execution), ADR-0020 (agent permission boundary), ADR-0021 (run journal), ADR-0023 (engineering constitution), ADR-0026 (learning events)
Related issues: #46 (benchmark), #47 (validated CLSE), #48 (empirical routing), #49 (execution isolation), #50 (shared memory). #45 (mutation testing) is closed and is reused as-is.

## Context

Developers and organisations install the kit in their own repositories. The kit should help maintain those repositories, and it should improve itself from real use. Two requirements shape this:

1. **A user's data stays theirs.** A report about the kit must contain nothing about the user, their organisation or their repository: no names, emails, GitHub usernames, repository names or URLs, file paths, source code, commit hashes, branch names, issue or PR contents, configuration, logs or credentials.
2. **The kit's own repository improves** from those reports and from its own CI. It does this through evidence-backed issues and draft PRs that a human merges.

Most of the machinery exists. Verified in the source tree:

| Need                  | Existing component                                                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Repository discovery  | `RepositoryScanner` (`packages/core/src/discovery/repository-scanner.ts`), `git-scanner.ts`                                                      |
| Project configuration | `ProjectProfile` (`packages/contracts/src/project/project-profile.ts`), `.ai-kit/project.yml` (ADR-0008)                                         |
| Policy decisions      | `evaluate()` (`packages/core/src/policy/evaluator.ts`), fail-closed                                                                              |
| Agent execution       | `AgentGateway` and the `AgentProvider` contract (`packages/cli/src/application/agent/gateway.ts`), `runFeatureOrchestration` (`orchestrator.ts`) |
| Evidence-gated repair | `kit fix` (failing regression test first)                                                                                                        |
| Verification          | `kit verify`, mutation strength (`packages/core/src/tdd/strength.ts`, #45)                                                                       |
| Audit trail           | hash-chained journal: `appendJournalEvent`, `verifyJournal` (`packages/core/src/workflows/journal.ts`)                                           |
| Secret detection      | `detectSecrets` (`packages/core/src/secret-guard/detector.ts`)                                                                                   |
| Learning              | learning events and candidates (ADR-0026), `kit evolve`                                                                                          |

Gaps, also verified:

- The only agent provider is `claude-code`. There is no Ollama Cloud provider.
- No code in the kit or in `tools/ci-agent` reads or writes GitHub issues, apart from the upstream submit built with this ADR.
- The agent workspace "is NOT an OS sandbox". Container isolation is #49, still open.
- `docs/roadmap/ROADMAP.md` stops at M18 and does not track #45–#50.

Revision 1 of this ADR added a CI gate that scanned the kit's own source for PII. The maintainer removed it. The concern is user data in reports, not PII in the kit's code. The detectors stay, as the check on everything that leaves an installation. Accepted residual risk: nothing automatically checks the kit's own tests, fixtures and docs for PII. Secret scanning (GitGuardian) still runs on every pull request.

## Decision

### 1. Two targets, never mixed

| Target    | Covers                                                                          | Where results go                                                                              |
| --------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `project` | The user's own repository: tests, architecture, dependencies, CI, data handling | Stays local, or goes to the user's own GitHub issues. Never sent upstream.                    |
| `kit`     | Defects of the kit itself: a command, workflow, contract or policy              | Upstream `agentic-sdlc-kit` issues, only as allowlisted records the user previews and submits |

The `kit` target looks only at kit-owned behaviour. A defect in the user's application is never treated as a kit defect.

### 2. Upstream reports are generic by construction

- **An allowlist, not a filter.** A record (`KitFeedback` contract) holds kit version, command, failure class, exit code, a generic Node error code, scrubbed error text, OS family, Node major version, and a local occurrence count. The schema is strict: any other field is rejected. Nothing relies on a model to anonymise.
- **Scrubbing is deterministic.** It runs in this order:
  1. Keep the first line only.
  2. Remove this installation's literals: project path and folder name, home directory, OS user and host names, git remote owner and repository, branch and its segments, git author name and email, and every argument the user typed.
  3. Replace URLs, emails, quoted strings, paths, file names, hex runs, digit runs and code-like identifiers with placeholders.
  4. Apply a character allowlist with no `/`, `\`, `@`, quotes or underscores.
  5. Re-check the result with the PII detectors and secret-guard.

  Any doubt drops the text.

- **Fail closed.** A record that does not validate is neither written nor submitted. An issue whose rendered text still matches a detector is not sent.
- **Product-level keys.** The duplicate key is a hash of kit-level fields only. Users who hit the same bug share a key, and no user or installation identifier exists anywhere.
- **Known limit.** Scrubbing cannot recognise a plain lowercase word that happens to be a business term. The user's preview of the exact text is the final control.

### 3. Consent

- Capture is off until `.ai-kit/improvement.yml` sets `kitFeedback.capture: true`. While it is off, nothing is written.
- Records stay in `.ai-kit/state/kit-feedback/`, which is gitignored kit state.
- Sending is a separate, explicit command for one report at a time. The user previews it, then runs `--submit` to see where it goes, then `--submit --yes` to send it with their own `gh` login. If `gh` is unavailable, they get a prefilled link instead. The upstream repository is searched for the report key first, and an existing issue is linked rather than filed again.
- There is no telemetry, no background upload, and no forwarding of user issues, PRs or code.

### 4. One engine, no new package

`kit improve` orchestrates the existing engine. Discovery uses core scanners. Repair goes through `AgentGateway` and the `kit fix` engine. Verification is `kit verify`. Audit is the run journal. AI review is delegated to ci-agent's focused review requests. There is no second review engine (see the ci-agent review redesign).

### 5. Layering

- `contracts`: schemas and types, no I/O.
- `core`: deterministic logic (detection, scrubbing, keys, rendering, local storage). It may read files and run `git`. It never calls the GitHub API or a model.
- `cli`: integrations (capture hook, `gh` transport, provider adapters).
- GitHub Actions: schedules and permissions only.

### 6. Commands

| Command                               | Status  | Writes                                                                      |
| ------------------------------------- | ------- | --------------------------------------------------------------------------- |
| `kit improve scan [--target project]` | built   | none                                                                        |
| `kit improve scan --target kit`       | built   | none (lists local records)                                                  |
| `kit improve issues --target kit`     | built   | one upstream issue, only with `--key <key> --submit --yes`, run by the user |
| `kit improve issues --target project` | built   | issues in the user's own repository, only with `--sync`                     |
| `kit improve review`                  | built   | none; submits focused requests to ci-agent, only with `--yes`               |
| `kit improve run --issue <n>`         | planned | a draft PR, in CI                                                           |
| `kit improve report`                  | planned | none                                                                        |

Every command is read-only by default and supports JSON output.

### 7. Evidence before issues

A deterministic finding may become an issue. Model output is a candidate only, until a deterministic check reproduces it or a maintainer approves it. On the kit's side, an upstream report is a candidate until it is reproduced on a kit-owned fixture. Customer code is never used.

### 8. GitHub is the source of truth

Issues and PRs live on GitHub, with no local issue database. Duplicates are detected by a token in the issue body. For project findings, that is a hash of rule and path. For kit reports, it is the report key.

### 9. Privacy gate on all egress

Every outbound text passes the PII detectors and `detectSecrets` before it leaves: upstream reports now, and project issue bodies, PR bodies and reports as they are built. Any match blocks the write.

### 10. Secret detection stays in secret-guard

PII detection is owned by `core/src/improvement`. Secret detection reuses `detectSecrets`, which gained an Anthropic key rule.

### 11. Issue-driven repair
> **Revised 2026-12-01 (maintainer decision), for ci-agent's autofix.** The autofix works on any open
> issue, whoever reported it, in priority order: priority label, then severity label, then oldest first.
> A person merges every fix; the bot never merges. The path policy, the attempt cap and the exact-match
> verification are unchanged. `auto-fix` no longer gates ci-agent's repair; it can still exclude an issue
> from the queue (`wontfix`, `duplicate`, `invalid`, `question`, `blocked`, `no-auto-fix`). The `kit improve run`
> design below still gates on the `auto-fix` label until it is decided separately.


An issue is eligible only with the `auto-fix` label, applied by a user with write permission. This is checked through the API before any work starts. The bot never applies the label. The agent cannot declare its own work complete: completion means TDD evidence, a `kit verify` pass and a privacy-gate pass. Outside CI, unattended runs stay disabled until #49.

### 12. Split privileges in CI

The repair workflow runs three jobs:

1. `agent`: model key, no GitHub write token. It produces a patch.
2. `verify`: no tokens. It applies the patch and runs `kit verify`.
3. `deliver`: write tokens, and it runs no repository code. It opens the draft PR.

### 13. Permissions and denylist

The bot operates at L0 to L2: it observes, triages issues and opens draft PRs. It never merges, approves, releases or deploys. It never edits `.github/**`, `.ai-kit/improvement.yml`, policy files or security controls. Findings in authentication, cryptography, financial calculations, migrations or the public API get an issue, never an automatic PR.

### 14. Configuration

Configuration lives in `.ai-kit/improvement.yml`, per ADR-0008. It is zod-validated, unknown keys are errors, and every capability that records or sends data defaults to off.

### 15. Weekly maintenance

The weekly run uses the same commands, separately for each target. When nothing is actionable, it creates no issue and no PR.

### 16. Learning

Outcomes are recorded as ADR-0026 learning events. Graduation into rules waits on #46 and #47.

## Consequences

- The kit can improve from real use without any user sharing project data.
- Reports carry less detail than raw logs. That is the deliberate price.
- A plain-word business term can survive scrubbing. Only the user's preview catches it.
- Submitting with the user's `gh` login shows their GitHub account on the issue, by their choice. An anonymous relay would avoid this, and is not built.
- Bot-opened PRs need a GitHub App token, otherwise CI and the AI review do not run on them.

## Alternatives considered

- **Model-based anonymisation.** Rejected. Its output cannot be verified.
- **Telemetry or automatic upload.** Rejected. Consent is per report.
- **Automatic submission with the user's token.** Rejected. It would expose the user's identity without review.
- **Kit-owned fields only, with no error text.** Considered. The maintainer chose scrubbed text with a second check and a preview.
- **A separate package, model-led discovery, a local issue ledger, or one privileged repair job.** Rejected, as in revision 1.

## Open questions

Accepting this ADR does not answer the questions below. Questions 1 to 3 gate P3 and P4, not P1 and P2.

1. **Model context default for repair.** The maintainer chose full file contents. Confirm before P3.
2. **GitHub App.** Is the app behind `CI_AGENT_APP_ID` installed on this repository?
3. **CODEOWNERS.** Should it cover `.github/workflows/**` and `.ai-kit/improvement.yml`?
4. **Anonymous relay.** Should a bot account relay submissions, so users need not show their GitHub account? Not planned yet.
