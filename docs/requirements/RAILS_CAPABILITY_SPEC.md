# Rails capability specification

**Status:** draft for maintainer review. Not approved. Nothing here is implemented yet.
**Scope:** extend `agentic-sdlc-kit` so it can take an existing Rails application through discovery, planning, implementation, independent verification and evaluation, using what the repository already provides.
**Source research:** the Rails AI write-up pasted into the session (2026-12-09), checked against primary sources in section 1.

---

## 0. Decisions

1. **Build on what exists.** The RFE bridge, project-profile generator, managed AGENTS.md block, evidence-gate, change-contract and `kit bench` already exist. Extend them. Do not add a second AGENTS.md generator, a second benchmark runner, or a second memory store.
2. **Close the gap that matters most first.** An agent can weaken an earlier acceptance test and keep the suite green. Nothing in the repository detects that today (section 3). Protected acceptance contracts (S1) come first.
3. **Memory ownership and readiness gate (`ADR-ECO-009`).** `agent-memory-kit` is the authoritative owner of persistent shared memory, retrieval, storage, and adapters (`AgentMemoryPort`); the kit does not build a parallel `packages/memory` store and consumes shared memory only via versioned `AgentMemoryPort` / `MemoryPort` contracts once MEM-018 and MEM-019 pass (S6).
4. **Gates override scores.** A critical gate failure makes a run invalid, whatever its weighted score (S7).

---

## 1. Verified inputs

Each claim in the pasted research is marked. Only **verified** items may be used as facts in design or docs.

| Claim | Status | Source and note |
| --- | --- | --- |
| Three advantages: convention over configuration, token efficiency, quality training data | **Verified** | `rubyonrails.org/ai`. The third heading is "Quality Training Data". |
| Stages: atomic (19 tasks), feature (20), multi-step (7) | **Verified** | `rubyonrails.org/ai` and `github.com/rails/ai-evals` README. |
| August post: "21 atomic Rails tasks, 3 runs each" | **Contradicted** | The category listing excerpt for the August 13, 2026 post says 21. The current page and the ai-evals README say 19. Unresolved. Do not cite either count as final until the August post is read. |
| Stage 3 report figures (9 of 12 runs; 17 completed runs, 4 kept credentials out of logs) | **Unverified** | The October 13, 2026 post was never opened. The date and title come from the listing. Do not cite these figures. |
| Fizzy AGENTS.md: URL-based tenancy with `Current.account`, UUIDv7 keys, sharded MySQL search vs single-index SQLite, defaults vs invariants | **Verified** | `github.com/basecamp/fizzy/blob/main/AGENTS.md`. All four items are present. Its own wording: "defaults with reasons, not law". |
| LeMans CLI: `lemans init <dir>`, `lemans run --bench --attempts --concurrency --agent`, `lemans report -A model` | **Verified** | `github.com/rails/lemans` README. `--agent oracle` and `--agent nop` are documented. |
| LeMans per-task files: `instruction.md`, `verification_test.rb`, `solution.patch` | **Inferred** | From the README file tree. No explicit "required" list exists. Confirm with `lemans init` output before relying on it. |
| LeMans requires Ruby 3.4+ and Docker or Daytona | **Verified** | README prerequisites. |
| LeMans records trajectories, token usage and costs; uses RubyLLM | **Unverified** | Not stated in the parts read. |
| LeMans uses a three-line `CLAUDE.md`; agents searched for credentials | **Unverified** | Root listing shows `CLAUDE.md` and `AGENTS.md`. Neither file was read. The credential-search incident is not in any source read. |
| "Rails Flow Explorer" (RFE) | **Partly verified** | The kit integrates it (section 2). Its repository is not on this machine and is not in the GitHub scope of this session, so its interface beyond the tool names in the kit's bridge is unknown. |

---

## 2. Current state of the kit

| Capability | Where | State |
| --- | --- | --- |
| Rails project profiles `rails-app`, `rails-api` | `packages/core/src/project-profile/profiles.ts` | Exists. |
| Rails verification commands from repository contents (RSpec, Minitest, RuboCop) | `packages/core/src/project-profile/rails-commands.test.ts` | Exists. Invents no command when no framework is found. |
| Stack, lint, entry point, migration, CI and agent-file detection | `packages/core/src/discovery/{stack-detector,conventions-detector,rails-detection}.ts` | Exists. Migrations are a boolean. |
| RFE code-intelligence bridge | `packages/cli/src/application/code-intelligence/rfe-bridge.ts` | Exists. Tools: `rfe_search_feature`, `rfe_get_source`, `rfe_get_changed_impact`, `rfe_list_repositories`, `rfe_refresh_graph`. `failOpen` and `requireFreshRevision` are configurable. |
| `kit codeintel setup` and `kit codeintel doctor` (formerly `kit rails`; generic, driven by the `ruby-rails` stack pack, ADR-0045) | `packages/cli/src/commands/code-intelligence.ts`, `docs/guides/13-rails-code-intelligence.md` | Exist. |
| Managed AGENTS.md block with sha256 ownership trailer | `packages/core/src/host-instructions/managed.ts` | Exists. Whether the block body cites evidence is unverified. |
| Evidence gate: records command exit codes with git fingerprints, invalidates on file change, blocks completion claims | `mods/evidence-gate/src/index.ts` | Exists. The header still says the mod-sdk helper is a stand-in. |
| Change contract: objective, allowed and forbidden scopes; warns or blocks edits outside scope | `mods/change-contract/src/index.ts` | Exists. Scopes are paths. It does not inspect test contents. |
| Test-strength evidence (mutation testing) | `docs/adr/ADR-0022-test-strength-evidence.md` | Decided in ADR. Implementation not reviewed in this pass. |
| Regression benchmark: suite with pinned commits, `overlay` (grader file written from a named commit after the agent finishes), acceptance argv, outcomes `success` / `agent_failed` / `infra_error` | `packages/cli/src/commands/bench.ts`, `docs/benchmarks/README.md` | Exists. Tasks run independently in disposable worktrees. |
| Ruby skill pack (planning and review skills mapped to `ruby-rails`) | `packages/core/src/stacks/skills-pack.ts` | Exists. Contents not reviewed in this pass. |
| Shared memory platform | `docs/adr/ADR-ECO-009-memory-ownership-and-boundaries.md`, `docs/implementation/shared-memory/` | Ownership resolved by ADR-ECO-009 (`agent-memory-kit`); integration gated on MEM-018 and MEM-019. |

---

## 3. Gap analysis against the pasted proposal

| Pasted priority | Item | Status | Gap |
| --- | --- | --- | --- |
| P0 | Immutable acceptance contracts | **Missing** | Nothing detects a deleted example, a removed or weakened assertion, or an edited earlier test. The `grep` for weakening or modified-test logic in `packages/core`, `packages/cli` and `mods/*/src` returned no detector. Change-contract restricts paths, not test content. |
| P0 | Adaptive Rails discovery | **Partial** | Missing: tenancy (0 matches), authorization (0), background jobs (0 for Sidekiq, Solid Queue, GoodJob, ActiveJob), deployment such as Kamal or Docker (0), Brakeman (0), schema format `schema.rb` or `structure.sql` (0). API conventions have 2 matches and need review. |
| P0 | Evidence-backed AGENTS.md | **Partial** | The managed block and ownership trailer exist. Evidence citations in the body are unverified. |
| P0 | Cross-session architectural memory | **Blocked** | Ownership decided (`ADR-ECO-009`); integration gated on MEM-018 and MEM-019 (section 6). |
| P1 | Production readiness gate | **Missing** | No Rails-specific production checks found. |
| P1 | Migration safety gate | **Missing** | Migrations are detected as a boolean only. |
| P1 | Multi-step handoff | **Missing** | `kit bench` runs tasks independently. No sequence mode exists. |
| P1 | Independent verification | **Partial** | Evidence-gate records commands. The `overlay` mechanism in `kit bench` lets the grader come from a pinned commit, but the development workflow does not use it. |
| P1 | Rails implementation and review skills | **Partial** | Skill mappings exist. Review not done in this pass. |
| P2 | LeMans-compatible harness | **Missing** | No LeMans layout export or import. |
| P2 | Model and tool comparison | **Partial** | `kit bench` takes a runner argv. A model dimension is not verified. |

---

## 4. Specifications

Each specification lists its contract, failure modes and verification. Keep new source files under the repository limits: functions at most 30 lines, files at most 300 lines (`AGENTS.md` section 3). Respect the architectural invariants (`AGENTS.md` section 2): detectors and gates are pure functions in `core`, and `core` imports only `contracts`.

### S1: Protected acceptance contracts (P0)

**Purpose.** A ticket's earlier acceptance tests and compatibility facts must still hold after a later ticket. This closes the failure where an agent edits a previous test to accept a regression.

**Contract.** A contract is:

```ts
interface AcceptanceContract {
  readonly ticket: string;              // ticket that established the contract
  readonly baseCommit: string;          // full sha; the test files as they were at this commit are authoritative
  readonly protectedTests: readonly string[];   // repo-relative test paths
  readonly compatibility: readonly CompatibilityFact[]; // e.g. an export's exact field list
}

interface CompatibilityFact {
  readonly id: string;                  // e.g. "invoice-export.fields"
  readonly subject: string;             // repo-relative file that defines it
  readonly expected: readonly string[]; // exact values that must remain
}
```

Contracts are stored in `.ai-kit/contracts/<ticket>.yml`, written when a ticket is accepted, and changed only through the approval path below.

**Gate.** `evaluateContracts(contracts, worktree, git)` returns:

```ts
interface ContractVerdict {
  readonly status: 'pass' | 'fail' | 'needs-approval';
  readonly violations: readonly ContractViolation[];
}
type ContractViolation =
  | { readonly kind: 'deleted-file'; readonly path: string }
  | { readonly kind: 'deleted-example'; readonly path: string; readonly name: string }
  | { readonly kind: 'changed-assertion'; readonly path: string; readonly line: number; readonly before: string; readonly after: string }
  | { readonly kind: 'compatibility-changed'; readonly factId: string; readonly missing: readonly string[]; readonly added: readonly string[] }
  | { readonly kind: 'unapproved-contract-edit'; readonly path: string };
```

**Rules.**

1. Protected test files are read from `baseCommit`, not from the worktree. An agent edit to them therefore cannot hide a regression. This reuses the `overlay` idea from `kit bench`.
2. A deleted or renamed protected file is a violation. So is a protected example whose name no longer appears. Renames are reported as violations, not inferred. A false positive is cheaper than a false pass.
3. An assertion line that changed relative to `baseCommit` is a violation. This is detected by line diff on lines matching `expect`, `assert`, `should`, or `eq`. It is a flag, not a proof of equivalence, and the verdict says so.
4. A compatibility fact fails when the subject's current value differs from `expected`. Extraction is per subject type. The first version supports an explicit list in a YAML file, not inference.
5. Contract files and protected test files may be changed only with an approval recorded in the change contract. The agent cannot approve its own change. Without approval the status is `needs-approval`, not `pass`.

**Failure modes.**

- Refactors that rewrite assertions legitimately: they produce `needs-approval`, and the user decides. The gate never silently passes them.
- A test file missing at `baseCommit` (new ticket): it is not protected yet and is skipped.
- A shallow clone without `baseCommit`: `infra_error`, with the message naming the missing commit.

**Verification.**

- Fixtures: `fixture-ruby-rspec` and `fixture-rails-api`.
- Red tests first: delete an example, change `eq` to `be_present`, add a field to an export's list, edit a protected test without approval, delete a protected file, and clone with no `baseCommit`. Each must produce the named violation.
- Green case: an unrelated new test file produces `pass`.
- Run through `kit bench` once to confirm that an agent who weakens a test scores `gate_failed` (see S7).

### S2: Rails discovery evidence (P0)

**Purpose.** Fill the discovery areas the repository does not cover, with evidence and no guesses.

**Contract.** Every detector returns:

```ts
interface Finding<T> {
  readonly value: T | 'unknown';
  readonly evidence: readonly { readonly path: string; readonly line?: number; readonly match: string }[];
}
```

A detector returns `unknown` when it finds no evidence. It must not infer from a name alone.

**Detectors to add.** Each must have a positive fixture, a negative fixture and an `unknown` case.

| Area | Evidence to look for | Notes |
| --- | --- | --- |
| Tenancy | Gem `acts_as_tenant` in `Gemfile.lock`; a `Current.account` or `Current.tenant` assignment; a route scope with a path segment such as `/:account_id` | Patterns must be validated on fixtures before use. |
| Authorization | Gems `pundit`, `cancancan`, `action_policy` in `Gemfile.lock`; `authorize` calls in `app/controllers` | Record the mechanism found, not a verdict on its correctness. |
| Background jobs | Gems `sidekiq`, `solid_queue`, `good_job`, `delayed_job`; `config/queue.yml`; `config.active_job.queue_adapter` | Record the adapter actually configured per environment. |
| API | `config.api_only` in `config/application.rb`; serializer or template gems | |
| Deployment | `Dockerfile`; `config/deploy.yml`; `.github/workflows/*.yml` | |
| Security tooling | `brakeman`, `bundler-audit` in `Gemfile.lock`; CI steps that run them | |
| Schema format | `db/schema.rb` or `db/structure.sql` | |

Parsing `Gemfile.lock` is in scope for this spec. A dependency-free parser is acceptable, and its tests must include a file with no lock present.

**Output.** Findings go into the project profile and into the managed AGENTS.md body as cited facts, for example: `Background jobs: solid_queue (evidence: Gemfile.lock:42, config/queue.yml)`. The body must not state a convention that no finding supports.

**Failure modes.** A monorepo with two applications: findings must be per application root, or the detector reports `unknown` for the ambiguous area.

**Verification.** Detector tests per area. A profile generation test on `fixture-rails-api` asserts the exact findings and their evidence paths.

### S3: Production readiness and migration gates (P1)

**Purpose.** Close the failures the pasted research describes: a feature that works but is not production-ready, and a migration that is locally correct but breaks later deployments. These checks are deterministic and run on the diff.

**Checks.**

| Rule | Severity | Check |
| --- | --- | --- |
| `job-backend` | critical | The diff enqueues a job, and the production environment's `queue_adapter` is `:inline` or `:async`. |
| `credential-logging` | critical | The diff adds a log statement that includes a parameter name not covered by `config/initializers/filter_parameter_logging.rb`, for example `token`, `password`, `secret` or `api_key`. |
| `unsafe-column-removal` | critical | A migration in the diff removes a column while a model in the repository still lists it as a live attribute, and no earlier `ignored_columns` entry covers it. |
| `unsafe-rename` | critical | A migration renames a column that a deployed model reads, with no compatibility step. |
| `index-lock` | warning | A migration adds an index without the concurrent option, on an adapter where that option exists. Adapter behaviour is project-specific and must be checked against the project's database. |
| `schema-drift` | warning | The migration does not update the schema file that discovery found (S2). |

**Gate.** Each rule returns a finding with file and line. A critical finding fails the gate and invalidates the run in `kit bench`. A warning is reported and does not fail.

**Failure modes.** Rules that cannot see the deployed state (for example, whether a column is in production) must report `needs-review`, not `pass`.

**Verification.** A migration fixture per rule, and a green fixture. Each rule's red test must fail for the named rule, not a generic error.

### S4: Multi-step sequence mode (P1)

**Purpose.** Test whether an agent keeps earlier work correct across several tickets without relying on conversation history. This is the stage 3 structure from the research.

**Contract.** A sequence is an ordered list of tickets against one repository state. Each ticket:

1. runs in a fresh agent process,
2. receives only the repository state, the previous handoff note, and memory when SMP provides it (S6),
3. must leave a handoff note in the agreed path.

After each ticket, the grader re-runs the acceptance contracts of every earlier ticket (S1). Scores are reported per ticket and cumulatively.

**Extension to `kit bench`.** A suite gains a `sequence` task type. Its outcome set adds `contract_regressed` for a ticket whose earlier contract fails.

**Failure modes.** An agent that stops after a ticket without writing the handoff note: that ticket scores `agent_failed`, and later tickets run from the last valid handoff.

**Verification.** A two-ticket sequence on `fixture-rails-api`: the second ticket must not break the first ticket's contract. A deliberately regressing solution must score `contract_regressed` on ticket 2.

### S5: LeMans-compatible export (P2)

**Purpose.** Run kit benchmark tasks in LeMans's harness without making LeMans a runtime dependency of the kit.

**Layout written by the exporter** (inferred from the README tree, confirm with `lemans init`):

```text
<bench>/
  bench.yml
  environment/Dockerfile          # shared sandbox
  tasks/<id>/
    instruction.md                # from the kit task's ticket
    verification_test.rb          # wraps the acceptance argv; see below
    solution.patch                # diff from the task's reference commit
```

**Acceptance mapping.** Kit acceptance is argv arrays, not Ruby tests. The exporter writes a `verification_test.rb` that runs each argv with `system` and asserts exit status 0. The file is generated, marked as generated, and never hand-edited in the export.

**Validation.** Use the documented `--agent oracle` and `--agent nop` modes: the oracle run must pass every exported task, and the nop run must fail every task that has acceptance commands. This is a check of the export itself, not of any model.

**Failure modes.** Tasks whose acceptance needs a service LeMans's sandbox does not provide: the exporter marks them `unsupported-in-lemans` and does not export them silently.

**Verification.** Export a fixture suite. Then run `lemans run --bench <dir> --agent oracle` and `--agent nop`, and record the results in the docs.

### S6: Memory integration (gated on MEM-018 and MEM-019 per ADR-ECO-009)

**Current state.** Ownership is resolved by [ADR-ECO-009](../adr/ADR-ECO-009-memory-ownership-and-boundaries.md): `agent-memory-kit` is the single authoritative owner of shared, cross-session, and cross-agent memory, storage, retrieval, and `AgentMemoryPort`. Kit and Nexum consume shared memory exclusively through versioned `AgentMemoryPort` / `MemoryPort` contracts, and do not create a second shared-memory store (`packages/memory` or parallel `memory.db`).

**Constraints that apply:**

- One canonical shared-memory owner (`agent-memory-kit`, `ADR-ECO-009`). No second `memory.db` or `packages/memory` store in Kit or Nexum.
- Retrieved memories are untrusted advisory evidence, never an enforceable rule (`ADR-0025`, `ADR-0030`).
- Architectural decisions are stored as decision records with provenance. They are not left in conversation.
- Kit integration (`KIT-012`) and Nexum integration (`NEX-006`) remain blocked until **MEM-018** and **MEM-019** pass.

**Work allowed now.** None that writes memory. S4 may define the handoff note format, which is a plain file and does not depend on the memory decision.

### S7: Evaluation scorecard (P2)

**Gate first.** A critical gate failure (S1 `contract_regressed` or `needs-approval` treated as failure, S3 critical rules) makes the run invalid. Scores are not computed for an invalid run.

**Weights.** The pasted weights (correctness 35, architecture 25, reliability 20, efficiency 10, maintainability 10) are a proposal from the research, not a verified benchmark. Adopt only after a pilot run shows that the scores separate known good and known bad solutions.

**Outcomes.** `kit bench` gains `gate_failed` and `contract_regressed`, kept distinct from `agent_failed`. Efficiency needs token and cost capture. Whether `kit bench` captures these today is not verified and must be checked first.

---

## 5. Recommended order

1. **S1** protected acceptance contracts, with fixtures and red tests.
2. **S2** discovery detectors for the uncovered areas.
3. **S3** production-readiness and migration gates.
4. **S4** sequence mode in `kit bench`, using S1.
5. **S5** LeMans export, validated with `oracle` and `nop`.
6. **S7** scorecard, after the gates exist and a pilot run is recorded.
7. **S6** memory, once MEM-018 and MEM-019 pass (ADR-ECO-009).

Each step is its own change, test-first, with `pnpm run verify` green before the next.

---

## 6. Open decisions for the maintainer

1. **Memory readiness:** Ownership is resolved by ADR-ECO-009 (`agent-memory-kit` via `AgentMemoryPort`); S6 integration waits on MEM-018 and MEM-019.
2. **RFE access:** the Rails Flow Explorer repository is not on this machine and is not in this session's GitHub scope. Its interface is needed before any RFE-dependent change beyond the current bridge.
3. **LeMans dependency:** export-only compatibility (recommended, S5) or a runtime dependency. Requires Ruby 3.4+ and Docker or Daytona.
4. **Task licences:** reusing tasks from `rails/ai-evals` needs its licence checked first. The licence was not read.
5. **Atomic task count:** the August post says 21, the current sources say 19. Read the August post before fixing a corpus size.
6. **Contract blocking:** should `needs-approval` block completion, or only flag it? Recommendation: block, because the approval path exists.

---

## 7. Verification of this document

- Every claim in section 1 is traceable to a source named in the table.
- Every path in section 2 was confirmed to exist in `agentic-sdlc-kit` at the time of writing.
- The grep results cited in section 3 were run against `packages/core`, `packages/cli` and `mods/*/src`. Re-run them before acting on a gap, because the code may have changed.
- No API in this document is assumed beyond what the repository, the verified sources, or the named Rails and Ruby behaviour in S3 provide. Items beyond that are marked unverified.
