# CI Agent — Ollama Cloud review & autofix for the Agentic SDLC Kit

> **Deprecated migration source (`ADR-ECO-002` / `CI-006`):** Kit workflows execute the **vendored action** `.github/actions/ci-agent/` (copied verbatim from `shubhamtaywade82/ci-agent/action@4d626daa8be72cce92aa0ddb952a4a32119dc5d3`, hash-manifested in `MANIFEST.json`), configured by `.nemesis/ci-agent.yml`. `tools/ci-agent/` remains the agent source of record and rollback window (`CI-007`).

Advisory AI agents that run in GitHub Actions on [Ollama Cloud](https://ollama.com),
using [`@nemesis-oss/ollama-sdk`](https://www.npmjs.com/package/@nemesis-oss/ollama-sdk).
They continuously improve the kit: a PR whose checks are green gets a focused
semantic review, and every failed `CI` run gets a bounded, human-gated repair
proposal.

This package is **standalone npm tooling** — it is deliberately _not_ a pnpm
workspace member, so the kit's deterministic `verify` pipeline, its lockfile,
and `pnpm install --frozen-lockfile` are untouched. The deterministic `CI`
workflow stays offline and hermetic; all cloud dependency lives in the three
separate workflows below.

## Workflows

| Workflow           | Trigger                                                | What it does                                                                                                                                               |
| ------------------ | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ai-review.yml`    | `CI` succeeds on a same-repo PR, or manual dispatch    | Passes the review gate, then posts one advisory `COMMENT` review for one focused request (≤ 6 files). See [Review gate](#review-gate).                     |
| `ai-autofix.yml`   | `CI` run fails (same repo), or manual dispatch         | Extracts failing steps, reads the failing revision's files, proposes a patch, opens a **draft** PR against the failing branch. Max 2 attempts per failure. |
| `ollama-cloud.yml` | Weekly, on demand, or PRs touching `tools/ci-agent/**` | Runs the agent's offline unit tests, then a live connectivity canary (auth + model tag + schema-conformant inference).                                     |

## Setup (repository settings)

1. **Secret `OLLAMA_API_KEY`** — create a key at <https://ollama.com/settings/keys>
   and add it as a repository secret. Without it, all three workflows degrade
   to an explicit skip (never a failure).
2. **Variables (optional)** — `OLLAMA_MODEL_REVIEW` and `OLLAMA_MODEL_FIX`
   (Settings → Secrets and variables → Actions → Variables). Review falls back to
   `gpt-oss:120b` when `OLLAMA_MODEL_REVIEW` is unset, and autofix does the same for
   `OLLAMA_MODEL_FIX`. Verify the tag you pin appears in
   `GET https://ollama.com/api/tags` for your subscription; the weekly canary
   will catch a retired tag. Use the name exactly as that list shows it: the
   `:cloud` / `-cloud` suffix is for a local daemon, and the canary rejects it.
   `OLLAMA_NUM_CTX` sets the context window explicitly. Leave it unset: the agent
   discovers the model's window from `/api/show` and sends it as `num_ctx`, so
   large diffs are neither refused nor silently truncated. Set it only when a run
   aborts saying the window could not be discovered.
3. **Optional GitHub App for autofix** — pushes made with the default
   `GITHUB_TOKEN` do not trigger workflow runs, so the agent's fix PR would
   never get a `CI` run of its own. To close that loop: create a GitHub App
   with **Contents: Read and write** and **Pull requests: Read and write** on
   this repository, then set the secrets `CI_AGENT_APP_ID` and
   `CI_AGENT_APP_PRIVATE_KEY`. When present, `ai-autofix.yml` mints an
   installation token via the pinned `actions/create-github-app-token` action.
   Without the App the agent still works; it just cannot re-trigger CI.

   **Token classification.** Before a repair, the agent calls `GET /user`. A
   personal token answers with account type `User` and the repair is refused
   (exit 1), because attempt markers it wrote would be user-authored and the
   attempt cap would never engage. An installation token is recognised by
   GitHub's `403 Resource not accessible by integration` on that call. That
   message is the one assumption this check makes. If GitHub changes it, the
   check fails closed: the error is rethrown, the run exits 1, and no repair
   starts. The run log prints which branch was taken.

## Review gate

AI reviews cost money, so a review runs only when the PR is ready for one. Every
request passes the gate in `src/review/gate.ts` before any model call. Automatic,
manual and (later) comment-triggered requests all use the same gate, with no
bypass.

| Condition                       | Skip code          |
| ------------------------------- | ------------------ |
| PR is open                      | `closed`           |
| PR is not a draft               | `draft`            |
| Head branch is in this repo     | `fork`             |
| PR lacks the skip label         | `skip-label`       |
| Other checks exist on the head  | `no-checks`        |
| Every other check has finished  | `checks-pending`   |
| Every other check is green      | `checks-failing`   |
| This kind is new for this head  | `already-reviewed` |
| Additions + deletions in budget | `over-budget`      |

"Other checks" means every check run and legacy commit status on the head
commit except the review's own job. `success`, `skipped` and `neutral` count
as green. If checks are still running, the gate re-reads them every 20 seconds
for up to `REVIEW_WAIT_SECONDS`. A skip exits 0 and lists every reason in the
job summary. Each posted review carries a hidden
`<!-- ci-agent-review kind=… sha=… -->` marker, so the same kind is never paid
for twice on the same head.

**Triggers.** The automatic run follows a successful `CI` run of a same-repo
PR and makes one `correctness` request. Run **AI Review (Ollama)** manually
with a PR number and one kind: `correctness`, `security`, `testing`,
`architecture`, `performance`, `maintainability`, `documentation`, or `custom`
with an instruction of at most 500 characters. Each kind gets its own focus in
the prompt. To keep a PR out of automatic review, add the `no-ai-review`
label.

| Variable                   | Default                          | Meaning                                                          |
| -------------------------- | -------------------------------- | ---------------------------------------------------------------- |
| `REVIEW_KIND`              | `correctness`                    | The one focus for this request                                   |
| `REVIEW_INSTRUCTION`       | (none)                           | The focus for `custom` only                                      |
| `REVIEW_WAIT_SECONDS`      | `300` (max `1800`)               | How long to wait for pending checks                              |
| `REVIEW_MAX_CHANGED_LINES` | unset (no limit)                 | Size budget; set the repo variable `AI_REVIEW_MAX_CHANGED_LINES` |
| `REVIEW_SELF_CHECKS`       | `advisory review (Ollama Cloud)` | Comma-separated check names the gate ignores                     |
| `REVIEW_TIMEOUT_SECONDS`   | `300` (30 to `600`)              | How long to wait for the model; set `AI_REVIEW_TIMEOUT_SECONDS`  |
| `REVIEW_SKIP_LABEL`        | `no-ai-review`                   | Label that opts a PR out                                         |

A malformed value stops the run with an error rather than falling back to a
default. The check wait and the model timeout share the job's 15-minute limit, so
keep their sum well under it. The `workflow_run` trigger only takes effect from the default branch,
so a change to this workflow applies after it merges.

### Which files a review reads

A review reads at most 6 changed files. They are chosen by class, in an order that suits the
request, then by size of change (largest first), then by path:

| Kind             | Order                       |
| ---------------- | --------------------------- |
| `testing`        | tests, source, config, docs |
| `documentation`  | docs, source, config, tests |
| `security`       | source, config, tests, docs |
| every other kind | source, tests, config, docs |

Lockfiles, build output and binary files always come last. The review summary says how many files
of each class were left out, so a large PR shows what was not reviewed.

### Comment kinds

Every finding has a kind, which says what the author is asked to do. It is shown as the first word
of each comment:

| Kind           | Meaning                                                                       | Expected before merge |
| -------------- | ----------------------------------------------------------------------------- | --------------------- |
| `must-fix`     | A defect in the cited code                                                    | Yes                   |
| `suggestion`   | A concrete, small change. For a one-line change, a one-click suggestion block | No                    |
| `question`     | The intent is unclear, so the author is asked to explain                      | No                    |
| `advice`       | A design or maintainability point; no change is required now                  | No                    |
| `nice-to-have` | Optional polish                                                               | No                    |

The review summary counts findings by kind. Only `must-fix` is expected to be addressed before
merge. No kind blocks a merge: the review stays advisory.

A `suggestion` gets a GitHub suggestion block only when it changes exactly one anchored line, with
no newline and no code fence in the replacement. Otherwise it is written as text.

### Issues

- **Review findings become issues.** Each must-fix finding is filed as an issue (at most 3 per review),
  labelled `ai-review-finding`, `priority:p0..p3` from severity, and `type:<kind>`. A finding keeps one
  issue: the key is the file plus the title, and a closed issue is never reopened.
- **Autofix works on issues.** The scheduled run (every 6 hours) and dispatch without a run id repair
  the highest-priority open issue, whoever reported it. Order: priority label, then severity label, then
  oldest first. One issue per run, and a person merges every fix. Excluded labels: `wontfix`, `duplicate`,
  `invalid`, `question`, `blocked`, `no-auto-fix`.
- **Limits.** Two attempts per issue, and none while its fix PR is open. Only files the issue names,
  under `packages/<pkg>/src/**`, are edited. Issue text is untrusted data. Each attempt leaves a comment
  on the issue, with a marker that counts attempts.

## Non-negotiable invariants

1. **The agent never executes PR code.** Agent tooling is checked out from the
   default branch only; PR diffs, logs, and file contents enter exclusively as
   data through the GitHub API. Both system prompts state that all repository
   content is untrusted data and instructions inside it must never be followed
   (prompt-injection defense in depth).
2. **The agent never merges, never approves, never requests changes.** Its
   output is a review comment or a draft PR; `CI` plus human review remain the
   only gates.
3. **Fail-closed on parse.** Model output is schema-validated
   (`parseStructuredOutput`); any violation, low confidence, or guard rejection
   aborts the run — no partial application. Note: the JSON schema is embedded
   in the system prompt rather than the `format` parameter because Ollama
   Cloud rejects the wire `format` parameter.
4. **Bounded writes.** The autofix agent can only patch paths matching
   `packages/<pkg>/src/**` and is hard-denied on `.github/**`, every
   `package.json` (root and workspace), lockfiles, `pnpm-workspace.yaml`,
   tsconfigs, `.env*`, lint/format configs, and `AGENTS.md`/`GEMINI.md`
   (see `src/security-guards.ts`). Max 5 files, 60 KB each, and no-op patches
   are skipped.
5. **Cost discipline.** Review runs only after the gate passes (green checks,
   ready PR, new head) and is capped at 6 file-chunks per request; autofix runs
   only on genuine failures with at most 2 attempts per failure branch; every
   workflow has a hard `timeout-minutes`; per-PR, per-kind concurrency cancels
   superseded review runs.

## Layout

```
tools/ci-agent/
  src/llm.ts             # single Ollama Cloud seam (fail-closed structured output)
  src/schemas.ts          # zod contracts: ReviewResult, FixProposal
  src/github.ts           # GitHub REST client (diff, review, refs, contents)
  src/diff-parser.ts      # unified-diff chunking + valid right-side line numbers
  src/log-minimizer.ts    # ANSI strip, error-frame extraction, file mapping
  src/security-guards.ts  # allow/deny path policy + proposal validation
  src/review.ts           # PR review orchestrator (npm run review)
  src/review/request.ts   # focused review kinds and their prompt focus
  src/review/gate.ts      # deterministic review gate (pure)
  src/review/gate-state.ts # gathers checks, statuses and markers; bounded wait
  src/review/select.ts    # which changed files a capped review reads, by kind
  src/autofix.ts          # failure-repair orchestrator (npm run autofix)
  scripts/probe-cloud.ts  # connectivity canary (npm run probe)
  test/                   # offline unit tests (mocked fetch; no cloud calls)
```

## Developing the agent

```bash
cd tools/ci-agent
npm ci          # install from the committed lockfile
npm test        # offline unit suite
npm run typecheck
```

The unit tests mock the LLM transport; nothing in `test/` touches Ollama
Cloud. Local live probe: `OLLAMA_API_KEY=... npm run probe`.

Manual autofix run for a specific failed CI run:
Actions → **AI CI Autofix** → _Run workflow_ → paste the run ID.

## Automatic fixes (off by default)

After an advisory review posts, the agent can push low-risk changes to the same pull request, as one commit on
the head the review read. It is the only write the review job makes, and it is gated. The full policy is in
`src/autofix/policy.ts`; the runner is `src/autofix/run.ts`.

**What may change**

- Tier 0, formatting: the default branch's `.prettierrc.json` applied to files the PR touched. No model is involved.
  Plugins and overrides in that configuration are refused, and `.prettierignore` is honoured.
- Tier 1, suggestions: a one-line `replacement` the model proposed, on a finding of low or info severity. It applies
  only to a line this pull request's diff shows, and only while the head line still holds the `current` text the
  model quoted for it. Anything else stays a comment or an issue.

**Never changed automatically:** logic and must-fix findings, workflows (`.github/**`), lockfiles, secrets, env
files and migrations, and any path outside the allow list (`AI_AUTOFIX_ALLOW_PATHS`, default `packages/*/src/**`,
`packages/*/test/**`, `tools/ci-agent/src/**`, `tools/ci-agent/test/**`, `docs/**`).

**Gates, all of which must hold before a push:** the PR is open, not a draft, from this repository, and not the
default branch; it has no `no-auto-fix` label; the head has not moved since the review read it; the head commit is
not itself an automatic fix; fewer than `AI_AUTOFIX_MAX_COMMITS` automatic commits exist on the PR (default 2); no
no person review on the PR is still in the APPROVED state (a push can dismiss a standing approval, so one blocks the push; a review GitHub has dismissed no longer counts, because nothing is left to dismiss); there are at most 5 files and 120 KB of change; the
App token is present; and every file is a plain 100644 file.

**How it pushes:** one commit whose message carries `ci-agent-autofix: head=<sha>`, parented on the reviewed head,
then a non-forced move of the branch. The GitHub App token is used for those writes only, so CI runs on the commit.
A PR comment lists what changed. The agent never approves, never merges, and never resolves a thread.

**Configuration (repository variables and secrets):**

- `AI_AUTOFIX_ENABLED` = `true` turns it on. Anything else leaves it off.
- `AI_AUTOFIX_MAX_COMMITS` (1 to 10, default 2) and `AI_AUTOFIX_ALLOW_PATHS` (comma-separated globs).
- `CI_AGENT_APP_ID` and `CI_AGENT_APP_PRIVATE_KEY` must be set. Without them nothing is pushed.

**Risk:** the App token is in the review job's process environment, but only the auto-fix branch reads it. Model
output is data: the agent does not execute it, and the review job checks out the default branch only, never PR code.
Formatting parses PR files with prettier from the default branch; it does not run them.
