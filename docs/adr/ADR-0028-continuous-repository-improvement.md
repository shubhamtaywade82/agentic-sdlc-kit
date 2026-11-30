# ADR-0028: Continuous repository improvement (`kit improve`): one engine, GitHub as the source of truth, evidence before issues

Status: Proposed
Date: 2026-11-30
Related ADRs: ADR-0008 (project profile), ADR-0016 (self-evolution ladder), ADR-0019 (hybrid execution), ADR-0020 (agent permission boundary), ADR-0021 (run journal), ADR-0023 (engineering constitution), ADR-0026 (learning events)
Related issues: #46 (benchmark), #47 (validated CLSE), #48 (empirical routing), #49 (execution isolation), #50 (shared memory). #45 (mutation testing) is closed and is reused as-is.

## Context

The kit should find problems in a repository, record them as GitHub issues, let Ollama Cloud or a person fix them, verify every fix, deliver it as a draft pull request, and learn from the outcome. A human merges.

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
- No code anywhere in the kit or in `tools/ci-agent` reads or writes GitHub issues.
- The agent workspace (`packages/cli/src/application/agent/workspace.ts`) isolates repository changes but "is NOT an OS sandbox". Container isolation is #49, still open.
- `docs/roadmap/ROADMAP.md` stops at M18 and does not track #45–#50.

The first slice is already built: `kit improve scan`, the `Finding` and `ScanReport` contracts, and the `pii-scan` workflow (commit `fd8d341`).

## Decision

### 1. One engine, no new package

`kit improve` is a command family that orchestrates the existing engine. Discovery uses core scanners. Repair goes through `AgentGateway` and the `kit fix` engine. Verification is `kit verify`. Audit is the run journal. There is no second workflow engine and no new npm package, following ADR-0019.

### 2. Layering

- `contracts`: schemas and types. No I/O.
- `core`: deterministic logic, meaning detection, normalisation, issue keys and prioritisation. It may read files and run `git`, as `discovery/git-scanner.ts` already does. It never calls the GitHub API or a model SDK.
- `cli`: the GitHub adapter, the privacy gate on every outbound write, and provider adapters (`cli/src/application/agent/providers/ollama-cloud/`).
- GitHub Actions: schedules and permissions only.

### 3. Commands

| Command                       | Writes                            | Purpose                                                                 |
| ----------------------------- | --------------------------------- | ----------------------------------------------------------------------- |
| `kit improve scan`            | none                              | Deterministic findings (built)                                          |
| `kit improve review`          | none                              | Investigate and prioritise findings; may add model-generated candidates |
| `kit improve issues`          | GitHub issues, only with `--sync` | Create and update issues from approved findings                         |
| `kit improve run --issue <n>` | a draft PR, only in CI            | Repair one eligible issue                                               |
| `kit improve report`          | none                              | Health report, markdown and JSON                                        |

Every command is read-only by default and supports JSON output. Writes need an explicit flag and a token with only the permission that write needs.

### 4. Evidence before issues

A deterministic finding may become an issue. Model output from `review` is a candidate only. A candidate becomes an issue when a deterministic check reproduces it, or when a maintainer approves it. No issue is created from model output alone.

### 5. GitHub is the source of truth

Issues and PRs live on GitHub. There is no local issue database. The duplicate check is a hidden marker in each issue body, `<!-- kit-improve:key=<hex> -->`. The key is `sha256(rule, path)`, so there is one issue per rule per file. It survives line moves and contains no matched value. A persistent local ledger is rejected, because CI runners are ephemeral and the ledger would disagree with GitHub.

### 6. Privacy gate on all egress

Every outbound payload passes the PII scan and `detectSecrets` before it leaves: issue bodies, PR bodies, comments, reports, logs and model context.

- Text sent to GitHub, reports and logs must contain no matched value. Any hit blocks the write. This is fail-closed.
- A file that contains a secret is never sent to a model. The run stops and files an issue instead.
- Environment variables and tokens are never part of model context.
- Model context is limited to an allowlist of paths.
- Model context for allowed files is sent in full by default. This was the maintainer's decision. A repository can set `privacy.remoteModelContext: redacted` to replace PII values with placeholders instead.
- The journal records which files were sent and their content hashes, never their contents.

A scanner is a detection control. It does not by itself establish legal compliance, and the policy must be configured to the repository's obligations.

### 7. Secret detection stays in secret-guard

PII detection is owned by `core/src/improvement`. Secret detection reuses `detectSecrets`. The four secret rules in the current scanner (private key block, GitHub token, AWS key id, Anthropic key) move to secret-guard.

### 8. Issue-driven repair

`kit improve run` repairs one issue through `AgentGateway`, with a new Ollama Cloud adapter that implements `AgentProvider`, and the `kit fix` engine.

- An issue is eligible only if it carries the `auto-fix` label, and the user who applied it has write permission. This is checked through the API before any work starts. The bot never applies `auto-fix`.
- The agent cannot declare its own work complete. Completion means TDD evidence, a `kit verify` pass, and a privacy-gate pass.
- Outside CI, unattended `run` is disabled until #49 lands. Locally, it requires interactive confirmation.

### 9. Split privileges in CI

The execution workflow has three jobs, following the same pattern as the publish workflows:

1. `agent`: holds the Ollama key and no GitHub write token. It produces a patch and evidence.
2. `verify`: holds no tokens. It applies the patch and runs `kit verify`.
3. `deliver`: holds `contents: write` and `pull-requests: write`. It runs no repository code. It opens a draft PR from the verified patch through the git data API.

### 10. Permissions and denylist

The bot operates at L0 (observe), L1 (triage issues) and L2 (draft PRs). L3, meaning updating PRs from review feedback, is deferred. The bot never merges, approves, releases or deploys.

It never edits `.github/**`, `.pii-scan-ignore`, policy or improvement config, or security controls. Findings in authentication, cryptography, financial calculations, migrations or the public API get an issue, never an automatic PR.

### 11. Configuration

Configuration lives in `.ai-kit/improvement.yml`, following ADR-0008, which rejects new top-level config files. It is zod-validated. The default is read-only.

### 12. Weekly maintenance uses the same commands

A scheduled workflow runs `scan`, then `issues --sync`, then `report`. It runs `run` only for issues already labelled `auto-fix`. There is no separate pipeline. When nothing is actionable, it creates no issue and no PR.

### 13. Learning

Outcomes are recorded as ADR-0026 learning events, meaning fix accepted, rejected or reverted, and verification results. Graduation into rules waits on #46 and #47.

## Consequences

- The improvement loop can't drift from the TDD and verification rules, because it uses them.
- No speculative issues. Model findings need deterministic confirmation or a maintainer's approval.
- PII exposure in issues, PRs, reports and logs is blocked in code, not by convention.
- Full model context sends real identifiers in allowed files to a third-party model on each run, as decided. Ollama Cloud's retention and training terms have not been verified and must be checked before the first unattended run.
- Bot-opened PRs need a GitHub App token, otherwise CI and `ai-review` do not run on them. `ai-autofix` already documents this.
- The PR gate can be bypassed by a PR that edits its own workflow file, until CODEOWNERS protects `.github/workflows` and `.pii-scan-ignore`.

## Alternatives considered

- **A separate `continuous-improvement` package.** Rejected. ADR-0019 keeps one engine, and placing it under `packages/` would change the `cli` import allow-list.
- **Model-led discovery that files issues directly.** Rejected. It produces speculative issues with no reproducible evidence.
- **A persistent local fingerprint ledger.** Rejected. It does not survive ephemeral CI runners and would contradict GitHub.
- **One privileged job for repair.** Rejected. It would put a write token in the same job as model output and repository code.

## Open questions

1. **Model context default.** The maintainer chose full contents. A later proposal recommended redaction before any remote call. This ADR follows the maintainer's decision. Confirm before P3.
2. **GitHub App.** Is the app behind `CI_AGENT_APP_ID` installed on this repository? P4 depends on it.
3. **CODEOWNERS.** Should CODEOWNERS cover `.github/workflows/**`, `.pii-scan-ignore` and `.ai-kit/improvement.yml`?
