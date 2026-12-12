# Ecosystem synchronization plan

Status: active. Owner: `agentic-sdlc-kit`. This file is the source of truth for cross-repository sync tracking.
Evidence date: 2026-11-29. Facts below come from repository inspection and GitHub Actions run inspection. Items marked **unverified** were not checked in this pass.

## 1. Decision

Synchronize through shared, versioned contracts and one publication authority. Do not copy the same workflow into every repository.

- `npm-release-kit` is the only publication mechanism for npm packages, and it is adopted only after P0 proves the trusted publish path end to end.
- Each repository keeps its own quality gate, runtime matrix, and domain checks.
- No repository is migrated before P0 passes. Migrations run one repository at a time.
- Nothing in this plan publishes to npm. Publication is a human-approved step (see `AGENTS.md` section 4).

## 2. Verified state

### 2.1 Release path (P0 evidence)

| Fact | Evidence |
| --- | --- |
| `@nemesis-oss/npm-release-kit` has zero published versions. The registry returns 404. | `npm view @nemesis-oss/npm-release-kit versions` returned E404 |
| Git tags `v0.2.0` (`e06027c`) and `v0.2.1` (`1f117b1`) exist. Tags do not imply a published package. | GitHub tag list |
| Release run for 0.2.0 (`46177446145`) failed in the preflight. The caller-filename parser read the branch name, `main`, instead of `release-please.yml`. Fixed in `4b0ed86`. | Commit `4b0ed86` message and run conclusion |
| Release run for 0.2.1 (`46178814289`) failed at `npm publish` with `npm error code ENEEDAUTH`. The OIDC caller-identity preflight passed (repository and `release-please.yml` matched). | Job `141083688441` log |
| Kit defaults still pinned the bootstrap commit `c420c15` in `src/lib/config.js`, `.github/workflows/npm-publish.yml`, both `.npm-release-kit.json` files, the README, and `test/cli.test.js`. | Repository grep before the change |
| Defaults moved to `1f117b186d35ea7ffb3a2501f77d5a0ddf6c7599` (v0.2.1). `npm test` passes 45 of 45. | Commit `03b35b2` on `ccr-cef93257-h4mf5h`. Not merged. |

**Interpretation.** The GitHub-side identity checks are correct. npm rejected the publish without a credential. The documented causes of `ENEEDAUTH` in `docs/trusted-publishing.md` are a missing or mismatched Trusted Publisher, a wrong caller filename, missing `id-token: write`, or a non-GitHub-hosted runner. All but the first are ruled out by the logs. The most likely cause is that no Trusted Publisher resolves for a package name that does not exist yet. This is unconfirmed. Only a package owner on npmjs.com can confirm it.

### 2.2 Repository inventory

`Pinned` counts `uses:` references that carry a full 40-character SHA, out of all remote `uses:` references in the repository's workflows. Local `./` references are excluded.

| Repository | Role | Workflows | Pinned | Publish path | Runtime declared | Last observed state |
| --- | --- | --- | --- | --- | --- | --- |
| agentic-sdlc-kit | SDLC kit, six npm packages | 7 | 35 of 41 | Release Please, then `publish.yml`. `pnpm install`, `pnpm run verify`, and `pnpm -r pack` run in the job that holds `id-token: write`. | engines `>=20.11.0`. Publish job on Node 22. | main CI success (`46228795183`). Release PR #62 (0.10.0) shows `action_required` on its checks. Confirmed. |
| agentic-mods | Claude Code mods | 1 | 0 of 5 | None | engines `>=22.0.0`. CI Node 22. | main `Mod checks` success (`46181171052`, PR #13 merged). The earlier PR failure (`46179281938`) was fixed on the same branch (`46179416650`). |
| npm-release-kit | Release authority | 4 | 1 of 13 | Verify job without credentials, then a separate OIDC publish job. This split is correct. | engines `>=22.14.0`. Reusable workflow on Node 24. | v0.2.1 publish failed with `ENEEDAUTH`. Defaults moved in `03b35b2`. |
| ci-agent | CI review and autofix | 10 | 22 of 22 | `publish.yml` runs `npm run verify:release` in the job that holds `id-token: write` (lines 24 and 56). Publishes workspaces with `npm publish -w`. | engines `>=22`. CI Node 24. | Verification and CodeQL success (per audit, **unverified** here). |
| nexum | Agent harness, npm package | 5 | 0 of 21 | Hybrid. Uses an `NPM_TOKEN` secret if set, otherwise OIDC (`release.yml` lines 115 to 128). | engines `>=22`. CI matrix 22.x and 24.x. | Nightly Integration `46141739215` failed on main. Job-level cause **unverified**. |
| agent-runtime | Harness. The audit called it `agentic-runtime`. | 1 | 0 of 2 | None | No root `package.json`. | **Unverified** |
| ollama-sdk | SDK | 10 | 0 of 38 | `id-token: write` in 3 workflows. Release path **unverified**. | engines `>=22.0.0`. CI 22 and 24. | Per audit, PR CI success (**unverified** here). |
| binance-sdk | SDK | 6 | 0 of 12 | `id-token: write` in 2 workflows. Release path **unverified**. | engines `>=22`. CI `lts/*` and `latest`. | **Unverified** |
| coindcx-sdk | SDK | 3 | 0 of 7 | `id-token: write` in 2 workflows. Release path **unverified**. | engines `>=18`. CI Node 20 and 22. | **Unverified** |
| dhanhq-sdk | SDK | 6 | 0 of 15 | `id-token: write` in 3 workflows. Release path **unverified**. | engines `>=18`. CI Node 18, 20, and 22. | **Unverified** |
| contractful-ts | Library. The audit called it `contractful`. | 3 | 0 of 7 | `id-token: write` in 2 workflows. Release path **unverified**. | engines `>=18.0.0`. CI Node 22. | **Unverified** |
| claude-config | Claude Code configuration | 0 | n/a | None | No `package.json` | n/a |
| ruby-agent-skills | Skill pack | 9 | 1 of 29 | None | n/a | **Unverified**. Its `CLAUDE.md` requires `bin/validate`. |
| node-agent-skills | Skill pack | 3 | 0 of 7 | None | engines `>=24` | **Unverified** |
| react-agent-skills | Skill pack | 1 | 0 of 4 | None | engines `>=22` | **Unverified** |
| operator-persona-skills | Skill pack (cross-cutting personas, no language runtime) | 0 | n/a | None | No `package.json`; validation lives in the companion `agent-skill-infra` project. | n/a (content-only repo) |

### 2.3 Corrections to the audit

1. **Publish history.** The audit says the kit "has published releases through v0.2.1". This is wrong. No version is on the registry. The v0.2.0 and v0.2.1 tags mark releases whose publish did not complete.
2. **Failure location.** The audit says the OIDC publication step failed. More precisely, the OIDC caller-identity check passed and npm rejected the publish with `ENEEDAUTH`.
3. **agentic-sdlc-kit pins.** The audit says full SHA pins. Six of 41 remote references are tags.
4. **agentic-mods.** The offline release-gate failure is resolved. The fix is on the same PR branch, and the merged main run passed.
5. **Names.** `agentic-runtime` is `agent-runtime`. `contractful` is `contractful-ts`.
6. **coindcx-sdk.** Its CI matrix covers Node 20 and 22, not only 20.
7. **Nexum nightly.** The failure is confirmed at run level. The job-level cause has not been inspected.
8. **Release PR check state.** Confirmed: release PR #62 has `action_required` checks. Maintainer approval of the workflow runs is needed before the PR can be merged.

### 2.4 Confirmed privilege-separation defects

Both repositories run repository-controlled code in the job that holds `id-token: write`:

- `agentic-sdlc-kit/.github/workflows/publish.yml`. Job `publish` has `id-token: write` at line 30. It runs `pnpm install --frozen-lockfile` without `--ignore-scripts`, then `pnpm run verify` (line 62), then `pnpm -r ... pack`, before `npm publish`.
- `ci-agent/.github/workflows/publish.yml`. The job has `id-token: write` at line 24. It runs `npm run verify:release` at line 56 before `npm publish -w`.

Fix pattern: run install, tests, and build in a job without `id-token`. That job emits the tarballs and `SHA256SUMS`. The publish job downloads only those files, verifies the checksum, and runs `npm publish --ignore-scripts`. `npm-release-kit` already implements this pattern.

### 2.5 Gap in the shared kit

`npm-release-kit` publishes one package per invocation (`package-directory`, a single value). `agentic-sdlc-kit` publishes six packages, and `ci-agent` publishes workspaces. Those repositories cannot migrate until the kit supports multiple package directories, or they keep a local split workflow that follows the same pattern.

## 3. Invariants

1. Publication credentials exist only in a job that runs no repository-controlled code: no install, no tests, no build, no consumer scripts.
2. Each artifact is built once, checksummed, and the exact checksummed tarball is published.
3. Every remote `uses:` reference is pinned to a full commit SHA. No exception for `id-token: write` jobs.
4. Consumers pin the reusable workflow and `kit-ref` to a commit SHA. A tag may be used only after it is resolved to a SHA in the pin.
5. After migration, no repository publishes with an `NPM_TOKEN` secret.
6. Each repository declares its runtime in `engines` and its CI matrix. The two must agree. Any disagreement is a tracked item.
7. A release is not complete until registry verification passes (version, dist-tag, provenance).
8. Shared contracts own publication, pinning, and evidence. They do not own domain tests.

## 4. Ownership

| Responsibility | Owner |
| --- | --- |
| Engineering lifecycle, task governance, shared contracts | `agentic-sdlc-kit` (`docs/contracts/`) |
| Publication mechanics | `npm-release-kit` |
| Claude Code integration | `agentic-mods` |
| Cross-agent engineering expertise | `ruby-agent-skills`, `node-agent-skills`, `react-agent-skills` |
| Working personas (cross-cutting, advisory) | `operator-persona-skills` |
| CI review, autofix, CI evidence | `ci-agent` |
| Long-running execution and evolution | `nexum` and `agent-runtime` |
| Domain tests and upstream contract checks | Each SDK, library, or pack |

Contracts to add under `docs/contracts/` (P1):

- `ci-policy`: action pinning, permissions, concurrency, runtime matrix rules.
- `release-policy`: job split, artifact and checksum rules, dist-tag, provenance, registry verification.
- `evidence-contract`: fields a CI or release report must include (commit, checks, artifacts, failures).
- `verification-contract`: the minimum gate each repository's `verify` script must cover.
- `agent-policy`: tool permissions and approval boundaries for agents.
- `compatibility-contract`: supported runtime versions and cross-repository seams.

Consumers read these at a pinned SHA of `agentic-sdlc-kit`. They do not vendor copies.

## 5. Phases and dependency order

### P0. Prove the trusted publish path (blocks every release migration)

Repository work:

- Done on `ccr-cef93257-h4mf5h`, commit `03b35b2`, not merged: kit defaults moved to `1f117b186d35ea7ffb3a2501f77d5a0ddf6c7599`. README corrected to state that no version is published.

Human actions (cannot be done from a repository):

1. Confirm on npmjs.com whether `@nemesis-oss/npm-release-kit` can have a Trusted Publisher configured before its first publish.
2. If it can, configure: repository `shubhamtaywade82/npm-release-kit`, workflow `release-please.yml`, direct publish allowed.
3. If it cannot, decide the bootstrap path. Any token used for a one-time publish is short-lived and is never stored in a repository.
4. Publish within two days of creating the configuration. The docs say unused configurations expire.

Repository work after step 2:

- Run `npm-release-kit`'s publish-only `workflow_dispatch` with `tag: latest` from `main`. The job publishes the version in `package.json` at `main`'s HEAD. Before `ccr-cef93257-h4mf5h` merges, HEAD is `1f117b1` (v0.2.1). After `03b35b2` merges, HEAD is the merge commit, which still declares version 0.2.1.
- Run `verify-published.mjs` and check provenance.

Acceptance:

- `npm view @nemesis-oss/npm-release-kit@0.2.1 version` returns `0.2.1`.
- `npm view @nemesis-oss/npm-release-kit dist-tags` shows `latest: 0.2.1`.
- The published tarball's SHA-256 matches `SHA256SUMS` from the verify job.
- `npm audit signatures` in a scratch project verifies the package's provenance attestation.

### P1. Shared contracts

Files (in `agentic-sdlc-kit`):

- Add `docs/contracts/ci-policy.md`, `release-policy.md`, `evidence-contract.md`, `verification-contract.md`, `agent-policy.md`, `compatibility-contract.md`.
- Add an entry for each in `docs/contracts/CONTRACTS.md`.

Acceptance:

- Each contract has a version line and an owner line.
- `release-policy.md` is written after P0 so it records what was proven.

### P2. Action pinning sweep

Repositories and unpinned remote references, from section 2.2:

| Repository | Unpinned |
| --- | --- |
| agentic-sdlc-kit | 6 |
| agentic-mods | 5 |
| npm-release-kit | 12 |
| nexum | 21 |
| ollama-sdk | 38 |
| binance-sdk | 12 |
| coindcx-sdk | 7 |
| dhanhq-sdk | 15 |
| contractful-ts | 7 |
| agent-runtime | 2 |
| ruby-agent-skills | 28 |
| node-agent-skills | 7 |
| react-agent-skills | 4 |

One pull request per repository. Pin each action to the SHA of the tag it currently uses, and record the tag in a comment. Acceptance: the check in section 6 returns no lines for that repository.

### P3. Privilege separation

- P3-1. `agentic-sdlc-kit/.github/workflows/publish.yml`. Move `pnpm install`, `release-preflight`, `verify`, and `pack` to a job without `id-token`. Pass tarballs and `SHA256SUMS` to the publish job.
- P3-2. `ci-agent/.github/workflows/publish.yml`. Same change for `verify:release`.
- P3-3. `npm-release-kit`. Add multi-package support: a list of package directories, one artifact and one checksum per package. Required before P5 for `agentic-sdlc-kit` and `ci-agent`.

Acceptance: an automated test fails when a job containing `id-token: write` runs `npm install`, `npm ci`, `pnpm install`, `npm run`, or `pnpm run`.

### P4. Nexum

- Remove the `NPM_TOKEN` path in `release.yml` after OIDC publish is proven for nexum.
- Triage nightly run `46141739215` and record the job-level cause.

### P5. SDK migration, one at a time

Order: `ollama-sdk`, then `binance-sdk`, `coindcx-sdk`, `dhanhq-sdk`, `contractful-ts`.

Per repository:

1. Confirm its Trusted Publisher configuration on npmjs.com names its caller filename.
2. Keep the local Release Please config and the package quality gate.
3. Point the release caller at `npm-release-kit` at a pinned SHA.
4. Publish one release and verify it in the registry.

Decision needed for `coindcx-sdk` and `dhanhq-sdk`: keep Node 18 support, or drop it. Engines and matrix must match either way.

### P6. Skill packs

- Pin all actions (P2).
- Run each pack's own verifier in its CI: `ruby-agent-skills` runs `bin/validate`. `node-agent-skills` runs `npm test` and `npm run validate`. `react-agent-skills` runs `npm test` and `npm run validate`.
- Reconcile the Node engine declarations. `node-agent-skills` declares `>=24`. Its CI should match.

### P7. Claude mods

- Pin `agentic-mods` to a kit SHA. Keep its Claude-specific offline gate.
- Do not duplicate engineering workflows. The kit-bridge mod consumes the kit.

### P8. Drift checks

A scheduled job in `agentic-sdlc-kit`. It reads each repository's workflows at the default branch and fails on:

- an unpinned remote action
- a non-SHA `kit-ref` or reusable-workflow pin
- an `NPM_TOKEN` publish path after its repository's migration
- an `id-token: write` job that runs repository code

It needs a read-only token scoped to the repositories in section 2.2. Granting that token is an owner decision.

## 6. Migration tracker

| ID | Repository | Change | Depends on | Status |
| --- | --- | --- | --- | --- |
| P0-1 | npm-release-kit | Defaults to v0.2.1 SHA (`03b35b2`) | none | Done on branch, not merged |
| P0-2 | npm (human) | Confirm package state, configure Trusted Publisher | none | Open |
| P0-3 | npm-release-kit | Publish 0.2.1 via publish-only dispatch, verify registry | P0-2 | Open |
| P1-1 | agentic-sdlc-kit | Add six contracts under `docs/contracts/` | P0-3 for release-policy | Open |
| P2-* | 13 repositories | Pin remote actions to SHA (counts in section 5 P2) | none | Open |
| P3-1 | agentic-sdlc-kit | Split `publish.yml` privilege | P0-3 | Open |
| P3-2 | ci-agent | Split `publish.yml` privilege | P0-3 | Open |
| P3-3 | npm-release-kit | Multi-package support | P0-3 | Open |
| P4-1 | nexum | Remove `NPM_TOKEN` path, triage nightly `46141739215` | P0-3 | Open |
| P5-1 | ollama-sdk | Migrate release to `npm-release-kit` | P0-3, P2 | Open |
| P5-2 to P5-5 | binance-sdk, coindcx-sdk, dhanhq-sdk, contractful-ts | Migrate, one at a time | P5-1 | Open |
| P6-1 | Skill packs | Pinning and verifier in CI | P2 | Open |
| P7-1 | agentic-mods | Pin kit at SHA | P1 | Open |
| P8-1 | agentic-sdlc-kit | Drift check job | P1, P2 | Open |

## 7. Risks

- **Trusted Publisher expiry.** Newly created configurations expire if the first publish does not complete within two days. Configure immediately before the publish.
- **Shared pin blast radius.** Changing the reusable-workflow pin changes every consumer at once. Move one consumer at a time, after P0.
- **Publish from HEAD.** A publish-only dispatch publishes `github.sha` of the selected branch. Confirm `package.json` at that commit has the intended version before dispatch.
- **Provenance requirements.** Public provenance needs a public repository and a public package. Confirm both for each package before relying on provenance. **Unverified** for every package except the kit.
- **Release PR approval.** Release PR #62 in `agentic-sdlc-kit` needs maintainer approval of its workflow runs before it can be merged.
- **Unverified rows.** Most SDK, library, and skill-pack release and CI states in section 2.2 are not yet checked. Verify them before their phase starts.

## 8. Out of scope

Preserved as domain checks, not synchronized (from the audit, section 6): Binance's Postman contract and upstream drift checks, Ollama SDK contract parity and edge-runtime checks, DhanHQ exchange API generation, Nexum's Docker, database, keychain, and multi-agent evaluation suites, skill-pack language expertise, and `agentic-mods` Claude-specific validation.

## 9. Verification commands

```bash
# Unpinned remote actions (must print nothing after P2 for the repository)
grep -rhE 'uses: [^./][^ ]+@' .github/workflows | grep -vE '@[0-9a-f]{40}'

# Workflows that grant id-token (review each for repository code in the same job)
grep -ln 'id-token: write' .github/workflows/*.y*ml

# Registry state of the kit
npm view @nemesis-oss/npm-release-kit versions --json
npm view @nemesis-oss/npm-release-kit dist-tags --json

# Kit test suite after any change to npm-release-kit
npm test
```

---

## Amendment (2026-12-12): NEMESIS program alignment

The cross-repository execution authority for ecosystem synchronization is now
`docs/architecture/NEMESIS_PROGRAM.md` (NEMESIS-PROGRAM v1.0.0 + append-only
amendments), which itself requires `NEMESIS_SPEC.md` v1.0.0 (§0–4 read first).
This plan remains the audit/verification record for the infrastructure state
observed on 2026-12-05; where the two documents describe future work, the
PROGRAM's wave table, ownership registry (RP-*), dependency rules (DEP-*),
consolidation directives (CD-*), and enforcement checks (ENF-*) govern.
Per PROGRAM Amendment A-001, the shared contracts authority is the kit's
existing published `@agentic-sdlc-kit/contracts` package; no
`nemesis-contracts` repository will be created.
