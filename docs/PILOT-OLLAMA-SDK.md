# Pilot: ollama-sdk (roadmap Phase 10)

This records what was run against a real client-like repository, what passed, and what did not. It
is evidence for the next decision, not a claim of production readiness.

## Setup and safety

- Repository: `shubhamtaywade82/ollama-sdk` (public, TypeScript, npm, vitest, 42 ADRs).
- Cloned read-only and shallow (`GIT_LFS_SKIP_SMUDGE=1 git clone --depth 1`). The attached checkout
  was never written to.
- Every write ran in a **scratch copy**. Dependencies were installed there with `npm ci --ignore-scripts`,
  so no lifecycle script ran.

## What was verified

| Step | Result |
|---|---|
| `kit onboard --dry-run` | Reads AGENTS.md (6 imperative guardrails), Prettier, tsconfig (13 enabled options), 41 ADRs. Tracked tree unchanged. `.ai-kit` not created. |
| `kit onboard` (scratch copy) | 24 proposed rules, mode `off`, and a baseline. Only `.ai-kit` written. |
| Gate with proposed rules only | `PASSED`. Off-mode rules are not evaluated. |
| Planted `eval` violation, under a rule for an *unenabled* ESLint rule | `PASSED`. Correct: the pilot's config does not enable `no-eval`, so ESLint reports nothing. The gate does not claim more than the checker found. |
| Planted unused variable, under an enabled rule | **Found a real bug**: the namespaced `@typescript-eslint/no-unused-vars` finding was silently dropped. Fixed; regression test added. |
| Same violation after the fix | `FAILED`, exit 1, file and line reported. |
| `rules baseline --accept` on the violation | Recorded as baselined; gate `PASSED` with "2 baselined". |
| A new copy in a different file | `FAILED`, "2 new". The ratchet works. |

## Findings that changed the kit

1. A namespaced ESLint rule was silently missed, so a real violation passed. Fixed.
2. The pilot names ADRs `0001-slug.md`. The kit read `ADR-NNNN-*.md` only and reported zero records.
   Fixed; both forms are read.
3. Proposal titles were cut mid-word at the length limit. Fixed.

## What was not verified

- **No agent ran a feature task.** The vertical slice's middle steps (a feature through agentic-mods,
  `kit-bridge` supplying context to an agent, an agent following the TDD workflow) need a live model
  run. That is not done, and needs an approved budget.
- **No team reviewed the 24 proposed rules.** Several are guardrails about agent behaviour, not code
  standards ("Do not commit, push…"). The kit cannot tell those apart. Each proposal stays `off` until a
  person judges it, which is the design.
- **Containers and isolation:** not used. No container runtime was reachable.
- **Learning and benchmark on this repo:** not run. The benchmark needs task definitions for this repo
  and a runner.

## Install

```bash
npm install -g @agentic-sdlc-kit/cli      # or build from source: pnpm run build
kit inspect .
kit onboard --dry-run                     # read only
kit onboard                               # writes .ai-kit/constitution only; needs a git commit
kit rules list
kit rules explain <RULE-ID>
kit verify
```

## Configuration

- `.ai-kit/project.yml`: stacks and commands, as before. Optional `constitution.required: true` makes a
  failing or unavailable constitution block readiness.
- `.ai-kit/constitution/rules/*.yml`: proposed or active rules. Activate a rule only by a reviewed Git
  change, with `mode` set to `shadow`, `advisory` or `blocking`.
- `.ai-kit/constitution/baseline.json`: accepted pre-existing violations. Written only by
  `kit rules baseline --accept`, at a git revision.
- `.ai-kit/execution.yml`: optional isolation profile (see `docs/security/EXECUTION-ISOLATION.md`).

## Rollback

- Rules are files under version control. Revert the commit, or set `mode: off`.
- The baseline is a file. Restore the previous version to re-admit violations, or delete it to make
  every violation new again.
- `.ai-kit/state/` is gitignored and holds only evidence and events. Deleting it loses history, not
  policy.

## Privacy

- Learning events carry no free text (`LearningEventSchema` refuses it). Paths are repository-relative.
- Only graduated memory entries (ADR-0030) are exportable, and each is scanned for secrets first. Nothing
  leaves a repository by default. Export is dry-run only; no transport exists.
- No telemetry is sent anywhere. Verification and benchmark data stay in the repository's state
  directory.

## Host capability

| Capability | Claude Code | Other hosts (Cursor, Codex, CI) |
|---|---|---|
| Pre-write hook (block an edit before it lands) | Yes, via `PreToolUse` (used by evidence-gate and others) | No. Enforcement is `kit verify` and CI |
| Kit context over MCP | Yes (`kit mcp`) | Yes (`kit mcp`) |
| Kit context via CLI JSON | Yes (`kit context --json`) | Yes |
| Readiness gate for PRs | Yes (pr-readiness mod) | Via `kit verify` in CI |

A pre-write hook is only a fast local signal. The merge gate is CI running `kit verify`.
