# CI Agent parity matrix — Kit-local vs standalone (CI-001)

Status: baseline comparison, 2026-12-05. This is the migration specification required before the Kit-local implementation is retired (ADR-ECO-002). No parity item is complete until a test proves the behaviour.

- **Kit-local:** `agentic-sdlc-kit/tools/ci-agent` (private 0.1.0) with workflows `ai-review.yml`, `ai-autofix.yml`, `ollama-cloud.yml`, `improvement-discovery.yml`.
- **Standalone:** `shubhamtaywade82/ci-agent` (0.2.x) — `packages/core`, `packages/github`, `packages/ollama-cloud`, `packages/toolchains`, `packages/cli`, `action/` (Node 24 Action), manifest `.nemesis/ci-agent.yml`.

Dispositions: **migrate** (move into the shared product), **replace** (the standalone already has it; verify with a test), **retire** (no shared home needed), **Kit-specific** (stays in the Kit as caller workflow or policy, never as shared-core code).

| # | Capability | Kit-local implementation | Standalone product | Disposition | Parity test that must pass |
|---|---|---|---|---|---|
| 1 | Advisory PR review after deterministic CI | `ai-review.yml` runs after the `CI` workflow completes successfully for a same-repository PR; gate: PR open, not draft, not from fork, every other check complete and green, no `no-ai-review` label, kind not yet reviewed at this head | Action `mode: review` + `workflow_run` caller; gate lives in the caller `if:` plus core policy | migrate (trigger/gate semantics) | Fixture repo: review runs only after green same-repo CI; fork/draft/labelled PRs produce an explicit skip, never a review |
| 2 | Review scope and token/file budgets | Review capped at 6 files per request; optional max changed lines; per-kind dedup | Manifest `modes.review.maxChunks`, `maxInputTokens`; per-mode model tags | replace | Manifest-driven budgets enforced in core unit tests; fixture review respects them |
| 3 | Structured findings and review comments | Ollama Cloud review producing one advisory COMMENT review | `packages/ollama-cloud` structured-output validation; COMMENT-only autonomy | replace | Schema-invalid model output fails closed (unit test); posted review event is `COMMENT`, never `APPROVE/REQUEST_CHANGES` |
| 4 | Focused review kinds (correctness, security, testing, …, custom) | `workflow_dispatch` kind choice + custom instruction via env, never interpolated into scripts | Action inputs `mode`, model tags per mode | migrate (CLI/Action surface) | Dispatch of each kind produces a distinct focused request; custom instruction passes through env only |
| 5 | Failed-CI diagnosis | Workflow-run integration in the Kit-local implementation | Action `mode: fix` with `workflow-run-id`; `packages/toolchains` report/log parsers | replace | Failed npm/vitest run produces a bounded diagnosis from parsed logs without executing PR code |
| 6 | Bounded autofix proposal | Max attempts, path allowlists, low-risk suggestions only, draft PR against unmoved head, per-PR commit cap, commit marker | Manifest `modes.fix` (opt-in label, `maxAttempts`, `maxFiles`, `maxFileBytes`, `minConfidence`), draft-PR autonomy | replace (keep the stricter policy) | Tests: no opt-in label → no fix; moved head SHA → abort; attempt/path/file/diff budget exceeded → abort; result is a draft PR only |
| 7 | GitHub App token behaviour | Optional App token minted only for autofix; review keeps `GITHUB_TOKEN`; refuses fork mutation | Action `github-token` input; App installation-token requirement for mutation paths | replace | Mutation path refuses personal-token class (fail-closed token classification test) |
| 8 | Ollama Cloud connectivity canary | `ollama-cloud.yml`: offline unit tests + weekly live probe; skip (never fail) when unconfigured | `ci-agent doctor` + CLI/adapter probe; cloud calls never on the deterministic path | migrate (as `ci-agent doctor`/probe) | Doctor reports provider readiness without cloud calls; canary skip is explicit when the key is absent |
| 9 | Audit/evidence output | Workflow-specific job summaries | Manifest `audit` (JSONL + evidence hashes, artifact upload) | replace | Audit record contains decision metadata + evidence hashes; no raw secrets |
| 10 | Repository configuration | GitHub variables/secrets (`OLLAMA_MODEL`, `AI_REVIEW_MAX_CHANGED_LINES`, …) | `.nemesis/ci-agent.yml` canonical manifest; workflow variables only override documented values | replace (manifest becomes canonical) | Manifest round-trip: `ci-agent validate` accepts the documented manifest; unknown keys fail closed |
| 11 | Improvement scans | `improvement-discovery.yml` writes issues when `KIT_IMPROVE_SYNC` opt-in | Action `mode: scan`, issue autonomy with dedup and `maxFindings` | replace | Scan creates deduplicated issues only; findings cap enforced |
| 12 | CLI diagnostics | Limited workflow scripts (`npm run review`, `npm run probe`) | `ci-agent doctor`, `validate`, `run` (+ `init` for first-run generation) | replace | `init` is idempotent and never overwrites an edited manifest without `--force`; `doctor` warnings vs failures are correct |
| 13 | Improvement/issue-driven autofix | `issue-autofix.ts` (fix must-fix findings from filed issues) | Not present in standalone | migrate or retire | If migrated: bounded fix against the issue's referenced head with every invariant of row 6; otherwise Kit keeps it as caller workflow |
| 14 | Log minimisation for prompts | `log-minimizer.ts` | Not verified in standalone | migrate (into `packages/toolchains`) | Parsed logs contain no secrets; size below manifest budget |
| 15 | Default-branch-only checkout discipline | All agent workflows check out `ref: default_branch`; PR diffs as data | Action runs `node24` entry without repository checkout of PR code | Kit-specific (caller rule, kept) | Architecture test: no agent workflow checks out a PR merge ref with secrets |

## Migration gates (from ADR-ECO-002)

- CI-002: rows 1, 4, 8, 13, 14 implemented in the standalone product; no Kit imports in shared core.
- CI-003: Action README, sample manifests, external fixture repo invoking review/fix/scan/validate.
- CI-005: coordinated package release train through npm-release-kit.
- CI-006: Kit caller workflows invoke the published Action; `.nemesis/ci-agent.yml` present in the Kit.
- CI-007: `tools/ci-agent` removed after one complete successful release cycle plus the documented rollback window; architecture guard added so a local copy cannot reappear.
