# ADR-0052: Work intake, work kinds and adaptive gate posture

Status: proposed (2026-12-20)
Related ADRs: ADR-0018 (TDD), ADR-0021 (host-driven protocol), ADR-0023 §4 (technology neutrality), ADR-0034 (stop-hook gate), ADR-0035 (session-start context), ADR-0051 (host TDD write gate), ADR-ECO-001/003 (ownership, Kit / Mods boundary)

## Context

The Kit governs five delivery modes (`WorkflowMode`: app, feature, fix, refactor, review) that the user must name, and only `feature` and `fix` run an engine. Most engineering work is something else: understanding a codebase, explaining a flow, research, spikes, proofs of concept, design, architecture review, extending half-done work, debugging, refactoring, upgrades, migrations, tests, docs, CI failures, releases and incidents. Two facts made the Kit get in the way of that work:

1. **Gates assumed feature work.** The host TDD write gate (ADR-0051) refused every production write while no TDD cycle was open, so a refactor, a doc edit or a spike was blocked unless the agent first faked a cycle. `isTestPath` also classified spec-style suites (`spec/**/*_spec.rb`) as production code. The stop hook (ADR-0034) blocked every stop that followed an edit whenever the suite was already red when the session started.
2. **Nothing connected a request to the ecosystem.** Skill packs, Kit commands and ecosystem components each have their own entry point; the developer had to know which one to name.

## Decision

1. **Work kinds.** `@agentic-sdlc-kit/contracts` defines 23 `WORK_KINDS`, `WORK_MATURITY` (exploratory → production, separate from completion), `VERIFICATION_PROFILES` and `WorkRoute`. `WorkflowMode` is unchanged.
2. **Deterministic intake.** `routeWork` in core classifies a request by rules (text, pasted stack traces, PR, CI and issue URLs; questions halve write kinds), ranks several kinds when a request carries several, and attaches the primary kind's recipe: verification profile, maturity, risk ceiling, steps. No model call. No signal routes to read-only `explore`. A golden corpus pins the behaviour; every misroute found in use becomes a case.
3. **Adopt the starting point.** The route reports the branch, uncommitted changes and unfinished Kit runs. It never resets or restarts work.
4. **Capabilities from data.** Installed skill packs are read through their v3 `skill-manifest.yml` only: what a pack serves (`pack.stacks`), its seam skills (`cross_pack.seam_contracts`) and optional per-skill `work_kinds` hints and `pack.yields_to` (a generic pack stepping aside for a more specific one, unless evidence in the repository says otherwise) are the pack's data, so core names no technology (ADR-0023 §4). At most five skills are selected; a single word several skills share does not select one. Kit commands and ecosystem components are added per kind; a component that is not linked is listed as unavailable and named as a limitation, never guessed.
5. **Front door.** `kit work route` (report, `--json`), `kit_work_route` (MCP) and `kit work route --hook` (Claude Code `UserPromptSubmit`, wired by the `session-brief` plugin) give the same route. The hook fails open.
6. **A route is advice.** It authorizes nothing and starts no run. Only `feature` and `fix` name the governed run they fit. Every hard control stays: secret-guard, sdlc-guard approvals, control-plane write governance, POL-06 evidence for commit/push/PR/release, never-downgradable rules.
7. **Advise, don't block, outside a cycle.** `tddWriteVerdict(phase, { strictness, governedRunActive })` returns `allow`, `advise` or `deny`. Inside a cycle it follows `productionWriteAllowed`; at GREEN it denies. With no cycle in progress (`idle`, `complete`) it advises, unless a Kit-governed run is active or strictness is `lockdown`. Unknown phase or strictness denies. The transition table is unchanged.
8. **Stop on the developer's starting point.** The stop-gate plugin records the session's starting tree (`kit stop-gate --session-start`). A stop on that unchanged tree never blocks and learns which categories already failed; after edits only a newly failing category blocks. The `preexisting` verdict exits 1 in report mode. `stopGate.preexisting: block` restores the old behaviour; `stopGate.baseline: checks` runs the checks at session start. A missing or corrupt baseline keeps the stricter old behaviour.
9. **Project strictness.** `strictness` in `.ai-kit/project.yml` takes the autonomy vocabulary (`advisory`, `enforced`, `lockdown`); absent means `advisory`. The schema validates it and `routeWork` reports it as `posture.strictness`. A profile that does not validate fails the route (`kit work route` exits 1, the hook stays silent): a route never reports a posture the project did not declare.

## Alternatives considered

- **A model-based classifier.** Rejected for the core path: not reproducible, not testable against a corpus, and a model is not needed to recognise "refactor" or a stack trace. A host may still ask its model; the route is the deterministic floor.
- **Infer and start workflows automatically.** Rejected: a route that starts a governed run would turn advice into authority, and a misclassification would impose ceremony. The governed run stays an explicit step.
- **Relax the TDD gate by deleting it.** Rejected: inside a cycle and inside a governed run the discipline is the point. The verdict only changes the no-cycle case, and `lockdown` keeps it.
- **Name packs and stacks in core.** Rejected by the tech-neutrality ratchet; the packs declare what they serve.

## Consequences

- A host can act on any request without the developer naming a kit, workflow or skill, and the Kit's evidence and approval controls still apply to consequential operations.
- Hosts that enforce the TDD write gate (agentic-mods `tdd-conductor`) must call `tddWriteVerdict` from a released Kit and treat `advise` as a notice, not a denial.
- Skill packs gain optional manifest fields (`pack.stacks`, per-skill `work_kinds`); a pack without them still routes by language and triggers.
- Follow-ups, not part of this decision: Nexum derives its Kit binding from the route (after its PR #130); Agent Memory Kit recall joins the route once MEM-018/MEM-019 close; POL-06 may accept "no regressions against the baseline" as commit evidence; routing quality joins the evaluation programme (E-01).
- A project declares its posture once, in `.ai-kit/project.yml`. The route reports that declaration; an unknown value fails the route instead of falling back to a default.
- **Follow-up, decided, not in this change: the host's TDD strictness moves into the profile.** The agentic-mods `tdd-conductor` reads `strictness` from `.agentic-mods/tdd.json`, as reported for this change; that host lives outside this repository and was not checked here. The follow-up makes the host resolve strictness from `.ai-kit/project.yml`, keeps `tdd.json` as a fallback for one release with a deprecation notice, then drops it. It is a follow-up because the host is released separately: until it reads the profile, the Kit cannot change what the host reads without breaking it. The `mods/tdd-conductor` in this repository is a scaffold that reads neither file, so this decision changes no code there. Until the follow-up lands the two sources can disagree: a profile set to `lockdown` routes `lockdown` while the host gate reads only `tdd.json`, and a `tdd.json` set to `lockdown` leaves the route at `advisory` when the profile has no key. Setting the same value in both keeps them aligned.
