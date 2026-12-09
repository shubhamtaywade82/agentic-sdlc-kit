# Quickstart: adopt an existing project

Bring an existing repository under Kit governance without disturbing its conventions. Existing commands, branches, scripts, package managers and CI stay untouched unless you explicitly change them.

## Prerequisites

- Node >= 22 for the Kit CLI.
- A git repository you can read and write locally.

## Fast path

```bash
kit start --host claude-code     # profile + host install in one command
kit verify                       # run the detected test, lint and build commands
```

On a small TypeScript project `kit start` prints the detected stack and commands, then the files it
created in the host. It stops after the profile when you omit `--host`, and lists the hosts to choose
from. Check the detected commands before trusting them: the profile is a proposal built from
`package.json` and repository files. For Node projects it lists lint, typecheck and build only when
`package.json` declares a script with that name, so a project with no `typecheck` script gets no
typecheck command. Edit `.ai-kit/project.yml` if it guessed wrong.

For AI review on pull requests, add the `ci-agent` action: see [guide 11](11-ci-agent.md).

## Steps

```bash
# 1. Read-only inspection (evidence: languages, package managers, commands,
#    CI files, test frameworks, agent instructions, release mechanisms)
kit inspect .

# 2. Generate/confirm the project profile. kit init shows the commands and
#    files it intends to use/create and proposes a profile from the inspect
#    evidence; confirm or change it. It never renames branches, replaces
#    scripts or introduces a package manager.
kit init .

# 3. Validate local setup and the project profile
kit doctor
kit verify

# 4. Install the coding-agent host integration you actually use
kit host install cursor   # or claude-code, codex, gemini/agy, aider...

# 5. (Optional) install stack skills
kit skills
kit skills recommend --stack node-typescript --stage tdd

# 6. (Optional, when using CI Agent) validate its manifest locally
ci-agent validate
ci-agent doctor

# 7. (Publishable packages only) release preflight
npm run verify:release   # or your repository's documented equivalent
```

## What `kit init` guarantees

- Idempotent: re-running proposes a diff and asks for confirmation; user-edited files are preserved.
- Evidence-based: the profile is derived from what the scan actually found, not assumptions.
- Non-destructive: the default branch, scripts and CI provider are untouched.

## After the CLI step: enable CI integrations in repository settings

- Add the CI Agent Action workflow file and `.nemesis/ci-agent.yml` (see the CI Agent guide) and review its permissions before enabling.
- Adopt the reusable CI workflows from `engineering-workflows` by pinning them to a commit SHA (see their docs/CONTRACTS.md).
- `kit init` never creates secrets, installs a GitHub App, alters branch protection or publishes anything.

## Rollback

Everything the Kit writes is traceable to a template: `.ai-kit/` files, host integration files and skill manifests can be removed with `kit uninstall` / `kit host uninstall` or by deleting the generated files. Nothing outside those paths is modified.

## Status

- **Verified:** `kit inspect`, `kit init`, `kit doctor`, `kit verify`, `kit host`, `kit skills` exist in the shipped CLI (see README command table).
- **Proposed:** the exact `ci-agent validate` / `ci-agent doctor` commands ship with the standalone CI Agent CLI (C4/CI-004).
