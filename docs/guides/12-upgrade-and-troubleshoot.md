# Upgrade and troubleshoot

Compatibility, diagnosis, rollback, token/configuration errors and the package upgrade path.

## Check compatibility before upgrading

- The ecosystem registry (`ecosystem/registry.json`) lists each component's consumers, dependencies and integration status.
- The scheduled ecosystem sync and governance audit report drift: stale pins, unreachable repositories, provenance mismatches.
- Pin rules (ADR-ECO-007): reusable workflows and Actions are pinned to reviewed immutable revisions (tag or full SHA); major tags are convenience aliases, not security pins.

## Common failures and fixes

| Symptom | Cause | Fix |
|---|---|---|
| `kit doctor` fails on executables | Required binary missing (node, package manager) | Install it; optional providers are warnings, not errors |
| CI Agent review skipped (notice) | `OLLAMA_API_KEY` absent | Intentional skip; set the secret or leave advisory review off |
| Autofix refused | Missing opt-in label, moved head SHA, or attempt budget exhausted | Any of these is the policy working; re-run explicitly if intended |
| npm publish rejected by trusted publisher | Publisher not configured for your caller workflow filename | Configure npm Trusted Publisher to the exact caller workflow file |
| Reusable workflow permission error | Caller lacks the grants in the contract | Read `engineering-workflows/docs/CONTRACTS.md` and grant the listed permissions |
| Skills install refuses a moving `main` ref | Commit-pin policy | Install a reviewed commit; manifests record pins |

## Upgrade path

1. Read the target component's CHANGELOG/release notes and the registry entry for breaking-change status.
2. Bump the pinned ref in your workflow file(s) — a one-line diff, reviewable.
3. Run deterministic CI on the new pin before merging.
4. For Kit CLI upgrades: `kit doctor`, then `kit verify`.

## Policy behaviour changes

### Evidence freshness for commit, push and pull request (POL-06)

POL-06 used to gate only `release` and `publish`. It now also gates `commit`, `push` and the new `pull-request` kind. The operation kinds gain `commit` and `pull-request`. Both carry the same risk band as `push` (R3), so a host that switches from sending `push` to the real kind gets the same verdict as before, apart from the evidence check.

| Operation | evidenceFresh | Before | After (enforced) | After (advisory) |
|---|---|---|---|---|
| `push` | `true` | ALLOW | ALLOW | ALLOW |
| `push` | `false`, absent or not a boolean | ALLOW | DENY POL-06 | ASK POL-06 |
| `commit`, `pull-request` | any | not a kind (DENY POL-10) | as `push` | as `push` |

What a host should do:

1. Send each Git action as its own kind: `commit`, `push` or `pull-request`. Don't map all three to `push`.
2. Set `evidenceFresh: true` only when the current change's mandatory checks passed and are current (§9.4). Send `false` for failed or stale checks. Leave it unset when the status is unknown. Either way the engine fails closed.
3. If you switch exhaustively over `AutonomyOperationKind` in TypeScript, add the two new cases.
4. The audit line now carries `kind=<kind>` after `rules=`. A parser anchored on `verdict= risk= rules=` keeps working.

Rollback: pin the previous Kit release. An older engine denies the new kinds with POL-10, which still fails closed.

## Local Source Update Script

For environments where the Kit is built from local source (the `agentic-sdlc-kit` workspace symlinked into global `node_modules` and Claude Code plugin cache), use the single-command update script:

```
node /home/nemesis/bin/update-agentic-sdlc.mjs
```

### What it does

1. **Fetch latest versions** from the npm registry (`@agentic-sdlc-kit/cli`, `core`, `contracts`)
2. **Bump all 8 local workspace packages** to the latest version
3. **Rebuild** via `pnpm run build`
4. **Sync plugins** to the Claude Code plugin cache (`~/.claude/plugins/cache/agentic-sdlc-kit/` and `agentic-mods/`)
5. **Update `settings.json`** and **`installed_plugins.json`** with correct versions and install paths
6. **Verify**: `kit doctor`, `kit --version`, plugin version consistency check (`scripts/plugin-versions.ts`), and typecheck all core packages

### Commands

| Command | Effect |
|---|---|
| `node bin/update-agentic-sdlc.mjs` | Full update if npm has a newer version; no-op if already current |
| `node bin/update-agentic-sdlc.mjs --force` | Force rebuild, cache sync, and settings update even if already current |
| `node bin/update-agentic-sdlc.mjs --dry-run` | Show what would change without writing anything |

### Example output

```
kit doctor → Status: healthy
kit --version → 2.13.0
plugin-versions check → plugin versions OK
typecheck → contracts/core/mod-sdk/cli/claude-code-adapter/testing/cockpit: PASS
```

### Version handling

Core packages (`cli`, `core`, `contracts`, `mod-sdk`, `claude-code-adapter`, `testing`, `cockpit`) are bumped to the npm latest version. Claude Code mods (`sdlc-guard`, `secret-guard`, `model-router`, `run-observer`, `sdlc-dashboard`, `session-brief`, `stop-gate`) and agentic-mods (`evidence-gate`, `architecture-guard`, `performance-budget`, etc.) retain their own independent versions and are synced from source/cache without forced version changes.

## Rollback

Revert the pin diff; remove optional integrations with their uninstall commands. Project profiles are preserved across integration add/remove — optional components never reset the profile.

## Getting help

- Component READMEs and `docs/` directories (ci-agent `docs/CONFIGURATION.md`, `docs/THREAT-MODEL.md`, `docs/operations.md`; engineering-workflows `docs/CONTRACTS.md`).
- Issues on the owning repository per the registry.
