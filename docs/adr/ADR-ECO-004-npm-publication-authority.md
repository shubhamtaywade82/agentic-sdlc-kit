# ADR-ECO-004: npm publication authority

Status: accepted (ecosystem baseline, 2026-12-05)

## Context

Two npm publication implementations exist:

1. `npm-release-kit` — the security-first release toolkit with a reusable OIDC trusted-publishing workflow (`.github/workflows/npm-publish.yml`), package validation, tarball verification, a canary package proving the called-workflow arrangement, and reviewed immutable tags (`v0.2.0`–`v0.2.2`).
2. `engineering-workflows` — `.github/workflows/npm-release.yml`, a second full publication implementation extracted earlier from the Kit's `publish.yml`.

Duplicated publish logic means OIDC behaviour, checksum handling and provenance guarantees can drift between the two.

## Decision

`npm-release-kit` is the **sole npm publication authority**. `engineering-workflows` may call it but must not maintain a second publish implementation.

- `npm-release-kit` owns: the CLI, package validation, npm tarball verification, the publish workflow and npm-specific caller templates.
- `engineering-workflows` owns: reusable generic Node/Ruby CI, security and governance workflows. Its `npm-release.yml` entry point becomes a **thin delegating wrapper** pinned to a reviewed immutable `npm-release-kit` ref, containing no publication logic of its own.
- `agentic-sdlc-kit` uses the same release path for its own npm workspaces once the npm-release-kit first-release gate completes; it does not preserve a special fork unless a documented limitation requires one.

## Verification gates

- A disposable package proves the called-workflow OIDC arrangement end to end before production packages move (canary package; plan REL-001).
- Callers pin `npm-release-kit` to a reviewed immutable revision (tag or full commit SHA); major tags are convenience aliases, not security pins.
- The npm Trusted Publisher configuration for each package names the actual caller workflow file.

## Consequences

- Exactly one npm publish implementation remains in the ecosystem.
- Release-quality checks (pack inspection, clean install/import, provenance, registry verification) live in one place and every consumer inherits them.
- A Ruby gem release contract remains separate future work (plan B4) and must not be smuggled into `npm-release-kit`.
