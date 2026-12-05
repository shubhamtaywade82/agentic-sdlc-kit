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

## Rollback

Revert the pin diff; remove optional integrations with their uninstall commands. Project profiles are preserved across integration add/remove — optional components never reset the profile.

## Getting help

- Component READMEs and `docs/` directories (ci-agent `docs/CONFIGURATION.md`, `docs/THREAT-MODEL.md`, `docs/operations.md`; engineering-workflows `docs/CONTRACTS.md`).
- Issues on the owning repository per the registry.
