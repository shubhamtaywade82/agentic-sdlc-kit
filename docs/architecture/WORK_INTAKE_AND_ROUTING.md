# Work intake and routing

Status: describes the code on this branch (ADR-0052).

## 1. What it answers

Given any engineering request and the repository it is about, the Kit answers: what kind of work is this, how is it verified, how mature must the output be, what risk does it need, what are the steps, which skills and tools apply, and what is missing. The answer is a `WorkRoute` (`packages/contracts/src/work/index.ts`). It is advice; it authorizes nothing.

```
request (+ pasted logs, traces, URLs)
  → classifyWork            core/src/work/classify.ts     ranked kinds + matched signals
  → WORK_RECIPES[primary]   core/src/work/recipes.ts      verification, maturity, ceiling, steps
  → startingPoint           git state + unfinished Kit runs (adopt, never reset)
  → detectStacks            core/src/discovery
  → selectSkills            core/src/work/capabilities.ts  pack manifests → ≤ 5 skills + seams
  → platformCapabilities    Kit commands, code intelligence, ci-agent, npm-release-kit
  → WorkRoute               validated by WorkRouteSchema
```

Entry points: `kit work route` (CLI), `kit_work_route` (MCP), `kit work route --hook` (Claude Code `UserPromptSubmit`, installed by the `session-brief` plugin).

For read-only work, `kit work readonly start` records a content fingerprint of the working tree. `kit work readonly verify [--explanation <file>]` reports what changed since that record, and whether each `path:line` reference in the explanation points at an existing file and line (UEO-001).

## 2. Work kinds and recipes

| Kind                                                    | Verify by          | Maturity             | Ceiling | Governed run |
| ------------------------------------------------------- | ------------------ | -------------------- | ------- | ------------ |
| explore, explain, research, architecture-review, review | evidence-citations | exploratory          | R0      | —            |
| debug                                                   | evidence-citations | exploratory          | R1      | —            |
| spike, poc                                              | smoke              | experimental         | R1      | —            |
| design                                                  | plan-validation    | validated            | R1      | —            |
| feature                                                 | red-green-refactor | production-candidate | R1      | `feature`    |
| extend                                                  | red-green-refactor | production-candidate | R1      | —            |
| fix                                                     | regression-test    | production-candidate | R1      | `fix`        |
| refactor, migrate                                       | characterization   | production-candidate | R2      | —            |
| optimize                                                | benchmark-compare  | production-candidate | R1      | —            |
| upgrade                                                 | existing-checks    | production-candidate | R2      | —            |
| cleanup, test-improve, chore                            | existing-checks    | production-candidate | R1      | —            |
| document                                                | docs-check         | production-candidate | R1      | —            |
| ci-fix                                                  | ci-green           | production-candidate | R1      | —            |
| release                                                 | ci-green           | production           | R3      | —            |
| incident                                                | evidence-citations | production           | R1      | —            |

`WORK_RECIPES` holds the steps and advisories. A ceiling is the band the work expects to need; an operation above it still goes to the autonomy policy, which decides.

## 3. Capability sources

| Source                  | Read from                                                                                                                                                          | Owner                                |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| Pack skills             | `skill-manifest.yml` (v3) under `AGENT_SKILLS_PACKS`, `<project>/.claude/skills`, `~/.claude/skills`, `~/.local/share/agent-skills`, at the root or one level down | each skill pack                      |
| What a pack serves      | manifest `pack.stacks` (Kit stack ids); language when absent                                                                                                       | each skill pack                      |
| When a pack steps aside | manifest `pack.yields_to` (`stacks` + `unless` evidence in the stack-pack evidence grammar, read through core/packs `RepoView`)                                    | each skill pack                      |
| Seam skills             | manifest `cross_pack.seam_contracts`                                                                                                                               | each skill pack                      |
| Work-kind hints         | manifest per-skill `work_kinds` (optional)                                                                                                                         | each skill pack                      |
| Kit commands            | `KIT_COMMANDS` in `capabilities.ts`                                                                                                                                | Kit                                  |
| Ecosystem components    | `kit ecosystem status` snapshot (`code-intelligence`, `ci-agent`, `npm-release-kit`)                                                                               | Kit reads; components own themselves |

The Kit never copies skill content or runs pack code. Core names no technology: stacks and seams are pack data (ADR-0023 §4, `pnpm run check:tech-neutrality`).

A browser-UI repository (react or next) is labelled with its UI stacks only (ADR-0053). A pack that serves Node backends lists those UI stacks in `pack.stacks` and yields on them with `unless` set to its server evidence; the repository then keeps the pack when a server is present, and the pack steps aside when it is not.

## 4. Ownership

| Responsibility                                         | Owner                                                             |
| ------------------------------------------------------ | ----------------------------------------------------------------- |
| Work kinds, routes, recipes, gate verdicts, completion | `agentic-sdlc-kit`                                                |
| Presenting the route and the verdicts in a host        | `agentic-mods` (and other host adapters)                          |
| Executing the work                                     | the host agent, or `nexum`                                        |
| Domain knowledge                                       | skill packs                                                       |
| Durable memory                                         | `agent-memory-kit` (not integrated yet: reported as a limitation) |

## 5. Gates that advise

| Gate                               | Blocks                                                                     | Advises                                   |
| ---------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------- |
| TDD write gate (`tddWriteVerdict`) | inside a cycle at GREEN; no cycle but a governed run is active; `lockdown` | no cycle in progress                      |
| Stop hook (`kit stop-gate`)        | a check category that newly fails this session                             | failures already present at session start |
| Everything in `posture.hardDenies` | always                                                                     | —                                         |

### Strictness

`posture.strictness` is `advisory`, `enforced` or `lockdown`, the vocabulary of the autonomy policy (`STRICTNESS_MODES`). Since UEO-G1 (owner decision Q2, 2026-12-21) it is resolved by `resolveStrictness` (`packages/contracts/src/control-plane/strictness-resolution.ts`):

1. Trusted Kit config sets it: `strictness` in `$XDG_CONFIG_HOME/agentic-sdlc-kit/config.yml` (default `~/.config/agentic-sdlc-kit/config.yml`), outside every repository. It is the only input that may choose `advisory`.
2. With no Kit setting it is `enforced` (`STRICTNESS_DEFAULT`), never `advisory`.
3. The project's `strictness` in `.ai-kit/project.yml` may only tighten it. A looser value is ignored and the route lists it in `limitations` (for example `.ai-kit/project.yml asks for strictness advisory; ignored: …`).

One `routeRequest` serves `kit work route`, `kit work route --json`, the `--hook` brief and `kit_work_route`, so all four route with it. The report prints it as `Strictness:`.

- A profile that does not validate fails the route with the schema issue (for example `.ai-kit/project.yml is invalid: strictness: …`): exit 1 in report mode, silence in hook mode. A route never reports a posture the project did not declare.
- A Kit config that cannot be read, is not YAML, or does not validate (for example `strictness: relaxed`) fails the route the same way: the route is refused rather than reported at a looser strictness than the user chose.
- Migration for projects that relied on the old `advisory` default: `docs/migration/UEO-G1-route-strictness.md`.
- Hosts read strictness from `kit tdd-gate status`, sourced from trusted Kit config; the project profile and host config may only tighten it. The command also reports whether a Kit-governed run is active, failing closed on unreadable run state. Until the agentic-mods `tdd-conductor` reads it (MODS-B1), that host still takes `.agentic-mods/tdd.json`, so a route and a host gate can disagree.

## 6. Verification

- `packages/core/src/work/route.test.ts`: the golden corpus (`fixtures/routing-cases.yaml`), recipe completeness, manifest forms, skill precision, seams, the read-only route.
- `packages/core/src/tdd/host-gate.test.ts`, `packages/core/src/verification/stop-gate-baseline.test.ts`.
- `packages/cli/src/commands/work.test.ts`: report, JSON, attachments, hook fail-open, strictness (Kit config sets it, enforced default, profile tightens only, invalid or unreadable Kit config refuses, invalid profile refuses).
- `packages/contracts/src/control-plane/strictness-resolution.test.ts`: the tighten-only resolution.
- `packages/core/src/work/tree-digest.test.ts`: the working-tree fingerprint, including an edit to a file that was already modified.
- `packages/core/src/work/citations.test.ts`: which tokens count as a source reference, and the file and line checks.
- `packages/cli/src/commands/work-readonly.test.ts`: `kit work readonly start` and `verify`, report, exit codes, citations.
- Add a corpus case for every misroute found in use.
