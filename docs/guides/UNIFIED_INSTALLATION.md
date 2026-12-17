# Unified Installation (proposed)

Status: proposed (2026-12-17).

One onboarding experience should install stack, host, skills, Mods, and optional services
(memory, repository intelligence, CI) together with a single command and verifiable result.

## Target command

```
kit install --stack <stack> --host <host> [--mods <preset>] [--memory] [--repo-intel] [--ci]
```

## Requirements

- Idempotent: re-running does not duplicate or corrupt.
- Verifiable: prints a conformance summary with host level achieved.
- Minimal: installs only what is requested; no broad capabilities by default.
- Documented: every installed component links to its ownership ADR.

## Open items

- Host conformance tests must exist before claiming level > 0 (see HOST_CONFORMANCE.md).
- Capability manifests must be validated before installing Mods (see agentic-mods CAPABILITY_MANIFEST.md).
