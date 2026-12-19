# Unified Installation (proposed)

Status: proposed (2026-12-17). The single command below is not implemented; "What ships today" describes the
current CLI (checked against kit 2.8.0 on 2026-12-19).

## What ships today

```
kit doctor                                   # toolchain health
kit inspect                                  # read-only: detected stack, profile, test tooling
kit start [path] --host <host> [--scope user|project]
                                             # = kit init (writes .ai-kit/project.yml) + kit host install <host>
kit host list                                # every host and its default scope
kit host install <host|all> [--scope ...]    # instructions, commands, MCP entry, and for OpenCode the guard plugin
kit next --json                              # the host-driven workflow authority once a run exists
```

- Re-running `kit host install` is safe: unchanged files are reported `unchanged`, a user's own text around the
  managed block in shared files (AGENTS.md) is kept, other keys and servers in MCP config files are kept, and a
  managed file the user edited is refused unless `--force` is passed.
- The MCP entry is written only when `kit` is on `PATH`; otherwise the install says so and skips it.
- Without `--host`, `kit start` writes only the profile and lists the hosts.
- `review.required: true` in `.ai-kit/project.yml` makes the completion gate require a passed `kit review`;
  it is off by default.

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
