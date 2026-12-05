# Build and publish a TypeScript SDK

For `binance-sdk`-style repositories: the `node-typescript-sdk` profile, package validation, shared CI, npm release via npm-release-kit, and release verification.

## 1. Profile

```bash
kit inspect .
kit init .   # propose/confirm the node-typescript-sdk profile
```

Profile concerns (plan D2): unit and integration tests, typecheck, lint, build, packed-tarball install smoke, API compatibility checks, npm release gates.

## 2. Verification contract

Your `package.json` scripts should expose: `check` (fast), `verify` (full), `verify:release` (build, tests, lint, typecheck, pack validation). Keep whatever command names you already use — the Kit records them; it never imposes `npm test`.

## 3. Deterministic CI

Adopt the reusable Node CI from `engineering-workflows` pinned to a commit SHA:

```yaml
jobs:
  ci:
    uses: shubhamtaywade82/engineering-workflows/.github/workflows/node-ci.yml@27970bd5c1529ae41b57de86337ed4b0aacb96e0
    with:
      package-manager: npm
      verify-command: npm run lint && npm run typecheck && npm test
```

## 4. Package contract (publication checklist)

Per plan B3: correct `repository.url` (+ monorepo `directory`), `name`, `version`, `license`, `engines`, `exports`, `types`, `files`, `publishConfig`; no `workspace:*` after packing; tarball contains runtime files only; exports work from a clean install; ESM/CJS support explicit; documented Node range tested in CI.

## 5. Release through npm-release-kit

npm-release-kit is the sole npm publication authority (ADR-ECO-004). Call its reusable workflow pinned to a reviewed tag:

```yaml
jobs:
  publish:
    uses: shubhamtaywade82/npm-release-kit/.github/workflows/npm-publish.yml@v0.2.2
    with:
      dist-tag: latest
      verify-script: verify:release
      trusted-workflow-file: release.yml   # your caller workflow file
    secrets: inherit   # optional NPM_READ_TOKEN only
```

Prerequisites: configure the npm Trusted Publisher for your package name and the exact caller workflow filename. There is no long-lived npm token; publishing is OIDC-only.

## 6. Optional: advisory review

Add the CI Agent Action (see its guide) for COMMENT-only PR review; it never blocks your deterministic checks.

## Rollback

Pin changes are one-line diffs; revert the `uses:` ref. npm dist-tags can be moved with `npm dist-tag` if a release must be pulled from `latest`.

## Status

- **Verified:** npm-release-kit reusable publish workflow and tags v0.2.0–v0.2.2 exist (SHA-pinned CI tested); the `node-typescript-sdk` Kit profile is `supported` across SDK adopters (`ollama-sdk`, `binance-sdk`, `coindcx-sdk`, `dhanhq-sdk`, `contractful-ts`, `pine-ts`).
- **Proposed:** OIDC Trusted Publisher migration for individual domain SDK release workflows (`npm-release-kit`).
