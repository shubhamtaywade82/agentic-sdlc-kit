---
id: NEMESIS-SPEC
title: "NEMESIS — Policy-Governed, Evidence-Driven Agentic Software Engineering Control Plane for Claude Code CLI"
version: 1.3.0
schema_version: 1
status: implementation-ready
date: 2026-12-28
owner: nemesis
supersedes: "NEMESIS-BLUEPRINT-0.9 (2026-12-12 draft)"
runtime_target: "Claude Code CLI >= 2.1.330 (feature floors noted per capability)"
repositories:
  adapter: agentic-mods
  control_plane: agentic-sdlc-kit
  orchestration: nexum
  knowledge: agent-memory-kit
  model_provider: ollama-sdk
  ci: ci-agent
keywords: [agentic, sdlc, tdd, evidence, policy, state-machine, claude-code, mods, governance, no-go]
normative_language: "MUST / MUST NOT / SHOULD / MAY per RFC 2119"
core_invariant: "Agents propose and execute changes; deterministic systems decide whether changes are valid, safe and complete. The system MUST be able to return BLOCKED and NO_GO."
state_model: { workflow_states: 13, terminal_states: 3 }
id_namespaces: [PR, ST, G, POL, R, M, MX, F, T, DOD, CI]
---

# NEMESIS — Agentic Software Engineering Workflow for Claude Code CLI

> Architecture and implementation blueprint. Machine-readable contract for AI coding agents.
> Every ID in this document (`PR-*`, `ST-*`, `G-*`, `POL-*`, `R0–R4`, `M-*`, `MX-*`, `F-*`, `T*.*`, `DOD-*`, `CI-*`) is stable and referenceable from code, tests, commits and audit records. Namespace index: Appendix C.

---

## 0. How an AI coding agent MUST consume this specification

1. Read sections 1–4 before writing any code. They define ownership and invariants.
2. Implement in the order defined in section 20 (Roadmap). Do NOT start with UI or additional agents.
3. Treat every `MUST` as a testable assertion. Every task `T*.*` lists its proving tests.
4. Never duplicate workflow, policy, evidence or memory logic into mods. Mods are adapters (section 5).
5. Never bypass a gate `G-*`. A failed gate transitions the workflow to `BLOCKED` (section 6).
6. Never convert a missing policy, missing evidence or invalid state into permission or success.
7. Verify exact Claude Code event names, payloads and interception behaviour against the type declarations bundled with the installed Claude Code version. This document names the intended surface; the declarations are the authority.
8. Mods run with the user's permissions. They are NOT a sandbox. Enforce independent controls (section 12.4).
9. Persist state per section 13. Every run MUST be resumable without assuming unfinished work succeeded.
10. Report honestly: what changed, what passed, what remains, what was NOT verified.

---

## 1. Objective and scope

Build a repository-aware, policy-governed agentic engineering environment on Claude Code CLI that takes a development request from understanding through implementation, testing, independent review, integration and release, plus continuous controlled repository maintenance.

### 1.1 In scope

- Task types: `BUG_FIX`, `FEATURE`, `REFACTOR`, `ARCHITECTURE`, `SECURITY`, `TESTING`, `RESEARCH`, `MAINTENANCE`, `EVOLUTION`, `INCIDENT`.
- Research, planning, implementation, review; test selection/execution/debugging; evidence collection.
- Multi-agent decomposition and execution; security/dependency/architecture audits.
- GitHub issues/PRs/CI integration; durable memory; cross-session continuity.
- Model selection across Claude and external/local providers; repository-specific conventions.
- Human approval for operations with meaningful external or destructive impact.

### 1.2 Non-goals

- Maximizing agent count. The goal is maximizing safely completed, reproducible, evidenced work.
- Depending on an LLM being correct. Insufficient requirements, permissions or evidence MUST yield `NO_GO` with an explanation.
- Replacing GitHub branch protection, CI permissions, deployment environments or credential scoping. Those remain independent controls.
- Committing runtime state into target repositories by default (section 13.2).

---

## 2. Operating principles (normative)

| ID | Principle | Rule |
|---|---|---|
| PR-01 | Evidence over assertions | An agent claim that tests passed is NOT proof. A recorded successful execution against the current change IS proof. |
| PR-02 | Read before writing | Understand repository, conventions and existing implementation before modifying. |
| PR-03 | Plan before complex execution | Significant tasks require explicit scope, acceptance criteria and plan. |
| PR-04 | TDD by default | Write or demonstrate the failing test before implementation, unless the task genuinely has no applicable automated test (record the exception). |
| PR-05 | Independent review | The implementing agent MUST NOT be the only reviewer. Reviewer lineage MUST differ for significant changes. |
| PR-06 | Fail closed | Missing policy, missing gates or invalid evidence MUST NEVER silently become approval. |
| PR-07 | Least privilege | Read-only is easy; external/destructive operations require progressively stronger authorization (R0–R4). |
| PR-08 | Bounded autonomy | An agent MAY work within an approved task contract but MUST NOT redefine its own permissions. |
| PR-09 | Repository-native engineering | Adapt to existing architecture; do not impose a universal framework. |
| PR-10 | Durable continuity | Persist decisions, task state and verified lessons independently of any single conversation. |

---

## 3. Architecture — five planes

```text
                    NEMESIS ENGINEERING ENVIRONMENT
┌──────────────────────────────────────────────────────────────┐
│ PLANE 1 · CLAUDE CODE CLI                                     │
│   User prompts · Commands · Agents · Tools · Events · UI      │
└──────────────────────────────┬───────────────────────────────┘
┌──────────────────────────────▼───────────────────────────────┐
│ PLANE 2 · CLAUDE MODS ADAPTER LAYER            (agentic-mods) │
│   Event adapters · Commands · Custom tools · Context hooks    │
│   Tool governance · UI · Session integration · Telemetry      │
└──────────────────────────────┬───────────────────────────────┘
┌──────────────────────────────▼───────────────────────────────┐
│ PLANE 3 · WORKFLOW CONTROL PLANE            (agentic-sdlc-kit)│
│   Task State Machine · Policy/Risk Engine · Task DAG          │
│   Workflow Orchestrator · Context Planner · Agent Coordinator │
│   Evidence Engine · Verification Engine · Review Manager      │
│   Release Readiness                                           │
└──────────────┬─────────────────┬─────────────────┬───────────┘
      ┌────────▼───────┐ ┌───────▼────────┐ ┌──────▼───────────┐
      │ PLANE 4        │ │ PLANE 5a       │ │ PLANE 5b         │
      │ KNOWLEDGE      │ │ EXECUTION      │ │ INTEGRATION      │
      │ agent-memory-  │ │ Claude agents  │ │ Git / GitHub     │
      │ kit · ADRs ·   │ │ Nexum · Shell/ │ │ CI/CD · Issues · │
      │ Lessons ·      │ │ MCP · Ollama   │ │ External APIs ·  │
      │ Repository map │ │ SDK · Runners  │ │ Notifications    │
      └────────────────┘ └────────────────┘ └──────────────────┘
```

### 3.1 Ownership boundaries (authoritative)

| Component | Authoritative responsibility | MUST NOT own |
|---|---|---|
| Claude Code CLI | Interactive model and agent execution | Workflow truth |
| `agentic-mods` | Runtime integration: commands, hooks, tools, UI, telemetry | Workflow/policy/evidence/memory logic |
| `agentic-sdlc-kit` | Workflow state, policies, task contracts, verification, readiness | Host-specific rendering |
| Nexum | Long-running orchestration, agent coordination, autonomous evolution | Gate decisions (delegates to kit) |
| `agent-memory-kit` | Durable engineering memory, experience retrieval | Unverified claims, secrets, transcripts |
| `ollama-sdk` | Provider requests, auth, streaming, retries, parsing | Workload routing decisions |
| `ci-agent` | CI execution, independent review, controlled automation | Local-only "proof" |

### 3.2 Dependency rules (enforced by tests)

- `agentic-sdlc-kit` MUST have zero Claude Code imports. It MUST run identically under mods, Nexum and CI.
- `agentic-mods` MAY import the kit; the kit MUST NOT import mods.
- Provider adapters (`ollama-sdk`) are separated from task-routing logic (kit owns routing decisions).
- Exactly one theme owner in mods (`$.theme.set` replaces the whole theme configuration; independent mods MUST coordinate, never overwrite).
- Exactly one authoritative workflow state store; all other components consume published results.
- Every plugin declares capabilities and a minimum supported Claude Code version.

---

## 4. Glossary

| Term | Definition |
|---|---|
| TaskContract | The approved, immutable-until-amended scope object for one task (section 7.1). Amendments MUST be human-approved, appended (never rewritten in place) and audit-recorded. |
| Gate | A deterministic predicate that MUST hold before a state transition. No model output is a gate input. |
| Evidence | A verification record bound to `head_sha` + `diff_fingerprint` (section 9). |
| Diff fingerprint | `sha256` over the canonical serialization of task-relevant changed paths + content hashes (section 9.4). |
| Fresh evidence | Evidence whose fingerprint equals the current diff fingerprint. |
| Autonomy ceiling | Maximum risk level (R0–R4) the current contract permits, with approvals. |
| Checkpoint | Persisted workflow snapshot enabling exact resume (section 13.4). |
| Structured result | Agent return object per `nemesis://schema/agent-result/1` — never a raw transcript. |
| GO / CONDITIONAL_GO / NO_GO | Release readiness verdicts (section 10.3). |
| Strictness | Policy mode: `advisory` / `enforced` (default) / `lockdown` (section 12.5). |
| Significant change | Any of: public API/contract change; DB schema migration; new dependency; cross-boundary/architecture change; security-sensitive path; or diff exceeding project thresholds (defaults: > 8 files or > 400 diff lines; configurable in `project-profile.yaml`). Triggers ADR (G-SPEC) and reviewer-lineage separation (PR-05). |

---

## 5. Claude Code Mods integration map

The adapter layer connects the workflow to Claude's lifecycle without owning business logic. Exact event names/payloads MUST be verified against the installed version's type declarations.

| Event / API | NEMESIS responsibility | Min version |
|---|---|---|
| `session.start` | Stage 0 preflight, session init, environment health, profile activation | floor |
| `session.end` | Session summary, final state persistence, retrospective trigger | floor |
| `prompt.submit` | Request classification, task initialization, rejection of prohibited requests | floor |
| `prompt.context` | Selective project/task context injection (invisible in transcript) | floor |
| `prompt.section` | Engineering instructions and policy context | floor |
| `skill.prompt` | Repository/stage-specific skill guidance (e.g., TDD skill in EXECUTION only) | floor |
| `tool.offer` | Stage-sensitive tool inventory (section 8.2) | **>= 2.1.331** |
| `tool.describe` | Accurate tool descriptions and constraints | floor |
| `tool.check` | Permission-policy decisions | floor |
| `tool.call` | Invocation inspection/governance; covers Bash, MCP and subagent calls | floor |
| `turn.start` / `turn.step` / `turn.complete` | Turn tracking; per-request telemetry and compatible model selection; usage/result metrics | floor |
| `model.complete` | Direct engine classification/summarization calls; prompt caching | floor |
| `settings.read` | Managed configuration (safely; org-guard bypass rules apply) | floor |
| `command.run` | Deterministic command interception | floor |
| `ui.render` / `ui.press` / `ui.input` / `ui.select` | Dashboards, approval buttons as governance events, controls | floor |
| `agent.spawn` | Role/model/ownership assignment at subagent creation | floor |
| `$.session.send` / `$.agent.list` | Delegation, status, structured-result coordination | floor |
| `$.process.run` / `$.process.open` | Governed command execution; interactive I/O | open: **>= 2.1.336** |
| `$.fs` / `$.http` / `$.store` / `$.state` / `$.env` | Governed reads/writes, egress, persistent JSON, typed cross-mod state | floor |
| `$.clock.after/every/now` | Session-scoped monitors ONLY (not durable jobs) | floor |

### 5.1 Handler contract

Handlers receive `($, e, next)`. Four verbs: **observe** (read, audit, `next(e)`), **modify** (rewrite `e.args`/`e.prompt`, then `next`), **control** (allow/ask/deny/answer — end chain), **extend** (register tools/commands/agents/UI).

```ts
// agentic-mods/mods/governance/hooks.ts — illustrative; verify against declarations
export async function onToolCall($, e, next) {
  try {
    const v = policy.evaluate(e.tool, e.args);      // agentic-sdlc-kit engine
    if (v.decision === "deny") return e.deny(v.reason);   // CONTROL
    if (v.decision === "ask")  return e.ask(v.reason);    // CONTROL -> human
    e.args = redactSecrets(e.args);                       // MODIFY
    await $.store.append("audit/executions", v.record);   // OBSERVE
    return next(e);                                       // chain continues
  } catch (err) {
    await audit.fail(err);
    return e.deny("guard error — fail closed");           // POL-08 (never downgradable)
  }
}
```

### 5.2 Host behaviour constraints (normative)

- The host MAY skip a hook that throws unless the mod handles its own error. A security hook MUST explicitly fail closed. Do NOT claim a hook alone is an unbreakable boundary.
- Hook ordering: (1) built-in guard + org-prepended mods → (2) user-installed mods → (3) org-appended mods → (4) other built-ins. Dependencies also affect order. Security handlers MUST be positioned first.
- `allowManagedModsOnly` blocks user mods but does NOT sandbox approved mods; they retain user permissions. Under the org guard, user prompt/settings hooks are intentionally bypassed.
- Session timers stop on module reload. Durable scheduling belongs to Nexum / GitHub Actions / CI.
- A simple mod needs no bundler; esbuild is an architectural choice for the shared TypeScript core, not a platform requirement.
- Use supported host APIs; do NOT import ordinary Node.js fs/net/timers into the mod runtime.

---

## 6. Workflow state machine

### 6.1 States (stable IDs)

13 workflow states + 3 terminal exits. Terminal exits are reachable from ANY state.

| ID | State | Notes |
|---|---|---|
| ST-00 | NEW | Request exists; nothing classified or authorized |
| ST-01 | INTAKE | Classification + TaskContract |
| ST-02 | DISCOVERY | Read-only investigation |
| ST-03 | SPECIFICATION | Design + ADR when significant |
| ST-04 | PLANNING | DAG + ownership + allocation |
| ST-05 | APPROVAL | Human authorization of plan + envelope |
| ST-06 | EXECUTION | Controlled TDD loop |
| ST-07 | VERIFICATION | Impact-based checks + evidence stamping |
| ST-08 | REVIEW | Independent review |
| ST-09 | INTEGRATION | Reconcile + CI on intended commit |
| ST-10 | RELEASE_READINESS | GO / CONDITIONAL_GO / NO_GO |
| ST-11 | RELEASED | Authorized delivery + provenance |
| ST-12 | RETROSPECTIVE | Verified memory promotion |
| ST-B | BLOCKED | Gate failed / approval missing / state invalid; resumable through the SAME gate |
| ST-F | FAILED | Unrecoverable within policy; new approved attempt required |
| ST-C | CANCELLED | Withdrawn by human/policy; partial work preserved |

Linear path: `ST-00 → ST-01 → … → ST-12`. Session bootstrap (Stage 0, section 7.0) precedes ST-00 and is gated by `G-PREFLIGHT`.

### 6.2 Transition table (normative)

| From | To | Gate | On gate failure |
|---|---|---|---|
| (session bootstrap) | NEW | G-PREFLIGHT | BLOCKED |
| NEW | INTAKE | — | — |
| INTAKE | DISCOVERY | G-INTAKE | BLOCKED |
| DISCOVERY | SPECIFICATION* | G-DISCOVERY | BLOCKED |
| SPECIFICATION | PLANNING | G-SPEC | BLOCKED |
| PLANNING | APPROVAL | G-PLAN | BLOCKED |
| APPROVAL | EXECUTION | G-APPROVAL | BLOCKED |
| EXECUTION | VERIFICATION | G-EXEC | BLOCKED |
| VERIFICATION | REVIEW | G-VERIFY | BLOCKED |
| REVIEW | INTEGRATION | G-REVIEW | BLOCKED |
| INTEGRATION | RELEASE_READINESS | G-INTEGRATION | BLOCKED |
| RELEASE_READINESS | RELEASED | G-RELEASE = GO or CONDITIONAL_GO | NO_GO recorded; workflow BLOCKED for delivery |
| RELEASED | RETROSPECTIVE | G-RELEASED | BLOCKED |
| RETROSPECTIVE | (close) | G-RETRO | BLOCKED |
| ANY | BLOCKED / FAILED / CANCELLED | per section 16 | — |

\* Modes define state subsets (section 14). Skipped states are recorded as `N/A`, never as `PASS`.

### 6.3 Transition rules

1. A failed gate MUST NOT be bypassed by advancing. The model cannot advance the workflow by asserting success.
2. `BLOCKED` persists a checkpoint. Resume re-evaluates the SAME failed gate under corrected conditions; it never skips it.
3. `FAILED` requires a new approved attempt; bounded retries only; external side-effect operations are never auto-retried unless idempotency is established.
4. `CANCELLED` preserves partial work and pre-existing user changes; closes the contract with a reason.
5. Every transition writes a checkpoint (section 13.4) before the next step executes.

### 6.4 Gate definitions

| Gate ID | Predicate (all MUST hold) |
|---|---|
| G-PREFLIGHT | Repository identity known; policy LOADED; runtime dependencies healthy; dirty-tree baseline recorded if present. |
| G-INTAKE | TaskContract exists and validates against `nemesis://schema/task-contract/1`; objective + testable acceptance criteria present; ambiguity resolved or explicitly escalated to human. |
| G-DISCOVERY | Existing implementation identified; plausible change boundaries established; baseline health recorded. |
| G-SPEC | Design fits existing boundaries; compatibility preserved or explicitly authorized; ADR recorded when significant (section 4). |
| G-PLAN | DAG acyclic; file/component ownership disjoint; every node declares required verification. |
| G-APPROVAL | Explicit human approval recorded for the planned autonomy envelope. |
| G-EXEC | Targeted suite GREEN; diff ⊆ contract paths; RED evidence exists (PR-04) or recorded no-test exception. |
| G-VERIFY | All mandatory checks PASS against the CURRENT diff fingerprint; missing/unavailable checks reported distinctly, never merged into PASS. |
| G-REVIEW | No unresolved P0/P1; P2 resolved or explicitly excepted; reviewer independence intact. |
| G-INTEGRATION | Required CI checks pass on the intended commit; blocking findings resolved; no unintended diff. |
| G-RELEASE | Verdict GO (all checks + approvals) or CONDITIONAL_GO (only documented permitted non-blocking conditions). |
| G-RELEASED | Every executed operation has a matching approval record; rollback verified reachable. |
| G-RETRO | Only verified, useful information promoted to durable memory. |

---

## 7. Stage specifications

### 7.0 Stage 0 — Session bootstrap / preflight (`session.start`)

Collect: repo root/identity; branch, HEAD SHA, working-tree status; CLI version + Mods API capabilities; installed mods/dependencies/registration health; project instructions (`AGENTS.md`, `CLAUDE.md`, contributor guidance); active task/workflow state; available verification commands; applicable profiles.

Output `SessionContext`:

```json
{
  "session_id": "session-identifier",
  "repository": "project-name",
  "branch": "feature/example",
  "head_sha": "commit-sha",
  "working_tree": "clean",
  "profile": "rails",
  "workflow_state": "READY",
  "policy_status": "LOADED"
}
```

Rules: read-only preflight. If the tree is dirty, record pre-existing modifications and distinguish them from task changes; NEVER overwrite or silently discard user changes. Gate: G-PREFLIGHT.

### 7.1 Stage INTAKE (ST-01, `prompt.submit`)

Classify task type (section 1.1). Extract: desired outcome; acceptance criteria; constraints/non-goals; affected components; external dependencies; risk/blast radius; whether implementation is authorized or analysis-only. The classifier proposes; deterministic policy decides permissions and gates. Ambiguous high-impact requests record ambiguity and request human input — never invent requirements.

Output `TaskContract` (canonical YAML):

```yaml
task:
  id: NEM-001
  type: FEATURE
  title: Implement user authentication
  objective: Add authentication using the existing project architecture.
  acceptance_criteria:
    - Existing users can authenticate.
    - Invalid credentials are rejected.
    - Authentication is covered by automated tests.
    - Existing API contracts remain compatible.
  constraints:
    - Follow existing Rails architecture.
    - Use the current database.
    - Do not introduce dependencies without justification.
  autonomy:
    implementation: allowed
    local_tests: allowed
    git_commit: policy_controlled
    git_push: approval_required
    deployment: approval_required
  autonomy_ceiling: R3
  relevant_paths:
    - app/models/user.rb
    - app/controllers/sessions_controller.rb
    - spec/requests/sessions_spec.rb
```

#### 7.1.1 TaskContract schema (JSON Schema, draft 2020-12)

```json
{
  "$id": "nemesis://schema/task-contract/1",
  "type": "object",
  "required": ["id","type","title","objective","acceptance_criteria","constraints","autonomy"],
  "properties": {
    "id": {"type":"string","pattern":"^NEM-[A-Za-z0-9-]+$"},
    "type": {"enum":["BUG_FIX","FEATURE","REFACTOR","ARCHITECTURE","SECURITY","TESTING","RESEARCH","MAINTENANCE","EVOLUTION","INCIDENT"]},
    "title": {"type":"string","minLength":1},
    "objective": {"type":"string","minLength":1},
    "acceptance_criteria": {"type":"array","minItems":1,"items":{"type":"string"}},
    "constraints": {"type":"array","items":{"type":"string"}},
    "non_goals": {"type":"array","items":{"type":"string"}},
    "autonomy": {
      "type":"object",
      "required":["implementation","local_tests","git_commit","git_push","deployment"],
      "properties": {
        "implementation": {"enum":["allowed","analysis_only"]},
        "local_tests": {"enum":["allowed","forbidden"]},
        "git_commit": {"enum":["allowed","policy_controlled","forbidden"]},
        "git_push": {"enum":["approval_required","forbidden"]},
        "deployment": {"enum":["approval_required","forbidden"]}
      }
    },
    "autonomy_ceiling": {"enum":["R0","R1","R2","R3","R4"]},
    "relevant_paths": {"type":"array","items":{"type":"string"}},
    "amendments": {"type":"array","items":{"type":"object","required":["approved_by","reason","recorded_at"]}}
  }
}
```

Amendments are append-only, human-approved and audit-recorded; acceptance criteria MUST NOT change silently (see also 11.2).

### 7.2 Stage DISCOVERY (ST-02) — read-only investigation

Inspect structure/entry points; read project instructions; identify frameworks/versions/dependencies; trace related models/services/controllers/components/APIs; find existing tests and conventions; inspect recent history and existing changes; locate ADRs; search for existing implementations before creating new ones; establish baseline test/build health where practical. Retrieve only relevant material — never load the whole repository into context.

Output `TaskImpactReport`:

```text
TASK IMPACT REPORT
Affected domains: Authentication · User management · API authorization
Likely files:
  app/models/user.rb
  app/controllers/sessions_controller.rb
  spec/requests/sessions_spec.rb
Dependencies: existing authentication middleware · existing user model
Compatibility risks: existing session API · existing frontend auth flow
Baseline: targeted tests PASS · working tree CLEAN
```

### 7.3 Stage SPECIFICATION (ST-03) — design proportional to task

Determine responsibility placement; components to change; whether a new abstraction is justified; data/API impact; backward compatibility; failure modes/edge cases; security/performance; required tests; rollback/migration considerations. Significant changes (section 4 definition) record an ADR; a small bug fix MUST NOT require an architecture document.

```text
ADR-001: Authentication ownership
Decision: Authentication remains owned by the existing Rails API.
Consequences:
  - React does not implement authentication rules.
  - Authorization remains server-side.
  - Existing API response contracts must be preserved.
Alternatives considered:
  - Duplicating authentication in the frontend.
  - Adding a separate authentication service.
```

### 7.4 Stage PLANNING (ST-04) — DAG + allocation

```text
Authentication feature
├── A. Review existing authentication architecture
├── B. Define API and data changes      (deps: A)
├── C. Implement domain logic           (deps: B)
├── D. Implement API integration        (deps: C)
├── E. Add automated tests              (deps: B,C,D)
└── F. Independent code review          (deps: E)
```

Parallel execution rules (normative): parallelize only independent nodes; explicit file/component ownership; isolated Git worktrees for concurrent writers; no concurrent writes to shared workflow state; one integration owner reconciles; every agent returns a structured result + evidence references. Agent activity ≠ task completion; completion requires verification.

### 7.5 Stage APPROVAL (ST-05)

Human approves specification, plan and autonomy envelope. Approval recorded in the append-only audit ledger. The agent MUST NOT redefine its own permissions (PR-08).

### 7.6 Stage EXECUTION (ST-06) — controlled TDD loop

```text
Read existing implementation
  → Identify expected behaviour
  → Write or update failing test
  → Run test · confirm RED
  → Implement the smallest valid change
  → Run targeted test · confirm GREEN
  → Refactor without changing behaviour
  → Run relevant regression tests
  → Record evidence
```

Implementer MUST: respect the contract; follow project conventions; avoid unrelated cleanup; avoid unapproved dependencies; preserve public interfaces unless authorized; avoid editing generated/protected files without justification; record deviations and blockers; stop when approved scope is exhausted. Defects: reproduce first whenever possible. Refactors: prove behavioural equivalence via tests. Migrations: document compatibility and rollback.

Change contract: every task declares permitted areas, expected files/components, prohibited operations, required verification. Out-of-contract changes MUST be flagged and reviewed, never silently accepted.

### 7.7 Stage VERIFICATION (ST-07) — see section 9.

### 7.8 Stage REVIEW (ST-08) — see section 10.1–10.2.

### 7.9 Stage INTEGRATION (ST-09)

Integration owner: confirm branch/tree state; review final diff for unintended changes; resolve conflicts; re-run affected checks post-integration; confirm CI results refer to the intended commit; review generated files and lockfiles; check docs/changelog. CI MUST independently run the repository's authoritative checks; a local agent report MUST NOT substitute for CI. Use `ci-agent` for PR review, finding management and controlled automation.

### 7.10 Stage RELEASE_READINESS / RELEASED (ST-10 / ST-11) — see section 10.3.

### 7.11 Stage RETROSPECTIVE (ST-12, `turn.complete`, `session.end`)

Capture: what changed/worked/failed; unexpected repository behaviour; decisions; debugging discoveries; verification gaps; findings; follow-ups. Promote only useful, verified information:

```yaml
memory:
  type: engineering_lesson
  scope: repository
  summary: Authentication tests require the existing session helper.
  source_task: NEM-001
  source_commit: commit-sha
  confidence: verified
  created_at: timestamp
  review_status: accepted
```

MUST NOT persist: secrets, raw credentials, unverified model claims, large conversation transcripts. Separate stable architectural knowledge from temporary task information.

---

## 8. Command and tool registries

### 8.1 Commands (deterministic; handlers call shared engine operations; no model round-trip required)

| Command | Purpose | Engine operation |
|---|---|---|
| `/nemesis` | Main engineering dashboard | `ui.dashboard.render` |
| `/nemesis doctor` | Runtime/plugin diagnostics | `diag.health` |
| `/project` | Repository profile + current health | `repo.profile` |
| `/task` | Show/create task contracts | `contract.show\|open` |
| `/plan` | Generate/revise implementation plan | `plan.generate` |
| `/implement` | Execute approved tasks | `workflow.execute` |
| `/tdd` | Test-driven implementation loop | `workflow.tdd` |
| `/verify` | Run applicable verification | `verify.run` |
| `/review` | Independent code review | `review.start` |
| `/audit` | Repository/security audit | `audit.start` |
| `/agents` | Agent status + assignments | `agents.status` |
| `/memory` | Search/manage engineering memory | `memory.query` |
| `/evidence` | Inspect verification records | `evidence.list` |
| `/status` | Current workflow + blockers | `workflow.status` |
| `/release` | Release readiness assessment | `release.assess` |
| `/evolution` | Controlled repository improvement | `evolution.start` |
| `/stop` | Stop/suspend active workflow | `workflow.suspend` (persists checkpoint) |

### 8.2 Tool groups (Claude-callable; backed by the kit, never forked logic)

| Group | Example tools | Access class |
|---|---|---|
| `nemesis__repository` | `repo.inspect`, `repo.find_defects` | READ |
| `nemesis__architecture` | `repo.analyze_architecture` | READ |
| `nemesis__memory` | `memory.recall`, `memory.commit` | READ / WRITE |
| `nemesis__workflow` | `contract.open`, `workflow.advance` | WRITE |
| `nemesis__verification` | `test.select_impacted`, `test.run`, `evidence.stamp` | EXEC |
| `nemesis__security` | `security.scan`, `policy.evaluate` | READ |
| `nemesis__agents` | `agents.assign`, `agents.message` | EXEC |
| `nemesis__github` | `pr.check_readiness`, `pr.comments` | WRITE (R3 for external) |
| `nemesis__release` | `release.validate`, `release.publish` | READ / PRIVILEGED |
| `nemesis__observability` | `usage.report`, `audit.tail` | READ |

Stage-sensitive availability via `tool.offer` (>= 2.1.331):

| Stage | Offered inventory |
|---|---|
| DISCOVERY / RESEARCH / AUDIT | READ-only; ALL mutation tools stripped (POL-07) |
| SPECIFICATION / PLANNING | READ + planning tools |
| EXECUTION | READ + governed WRITE on contract paths + `test.run` |
| VERIFICATION | EXEC verification + `evidence.stamp` |
| REVIEW | READ + findings management |
| RELEASE_READINESS | `release.validate`; `release.publish` only after G-RELEASE + approval |

---

## 9. Verification and evidence

### 9.1 Impact-based selection

| Change | Relevant verification |
|---|---|
| Rails model | Model specs · validations · database behaviour |
| Rails API | Request specs · contract tests · authorization |
| React component | Component tests · type checking · linting |
| TypeScript service | Unit tests · types · integration tests |
| Database migration | Migration checks · schema compatibility · rollback review |
| Dependency update | Security audit · compatibility · regression tests |
| Shared library | Unit tests · package build · downstream contract checks |
| CI workflow | Workflow validation · controlled integration tests |

### 9.2 Risk-based verification ladder

1. Formatting / static analysis
2. Type checks / linting
3. Targeted unit tests (the RED→GREEN pair)
4. Integration / contract tests
5. Impacted regression suite
6. Full test suite (when required: migrations, shared libs, broad refactors, release cuts)
7. Build / packaging
8. Security / dependency checks
9. Manual / environment-specific validation where automation is insufficient (recorded distinctly from automated PASS)

### 9.3 Evidence contract (JSON Schema, draft 2020-12)

```json
{
  "$id": "nemesis://schema/evidence/1",
  "type": "object",
  "required": ["evidence_id","task_id","check","command","exit_code","result","head_sha","diff_fingerprint","started_at","completed_at","output_reference"],
  "properties": {
    "evidence_id": {"type":"string","pattern":"^EV-[A-Za-z0-9-]+$"},
    "task_id": {"type":"string"},
    "check": {"type":"string"},
    "command": {"type":"string"},
    "exit_code": {"type":"integer"},
    "result": {"enum":["PASS","FAIL","MISSING","UNAVAILABLE","MANUAL"]},
    "head_sha": {"type":"string"},
    "diff_fingerprint": {"type":"string","pattern":"^sha256:[0-9a-f]+$"},
    "started_at": {"type":"string","format":"date-time"},
    "completed_at": {"type":"string","format":"date-time"},
    "output_reference": {"type":"string"}
  }
}
```

Schema-valid example record:

```json
{
  "evidence_id": "EV-001",
  "task_id": "NEM-001",
  "check": "targeted_request_specs",
  "command": "bundle exec rspec spec/requests/sessions_spec.rb",
  "exit_code": 0,
  "result": "PASS",
  "head_sha": "4a91c2e",
  "diff_fingerprint": "sha256:9f31c2a4b7e02d18c2f8a10d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8091a2b3c4d5",
  "started_at": "2026-12-12T10:15:00Z",
  "completed_at": "2026-12-12T10:15:42Z",
  "output_reference": "runs/session-01/logs/EV-001.log"
}
```

### 9.4 Freshness rules (normative)

- Canonical fingerprint serialization (deterministic, order-independent):
  1. Normalize paths to repo-relative POSIX.
  2. For each `path` in `task.relevant_paths`: line = `path + ":" + sha256(file_bytes)`; deleted paths use the literal marker `DELETED` instead of a hash.
  3. Sort lines lexicographically; join with `\n`; encode UTF-8.
  4. `diff_fingerprint = "sha256:" + sha256(joined_bytes)`.
- Evidence MUST be tied to the change it verifies. If relevant files change after a successful check, invalidate or re-run the affected evidence.
- A green test from an earlier commit is NOT proof for the current change.
- `MISSING` / `UNAVAILABLE` results MUST be reported distinctly from `PASS` and MUST block G-VERIFY when the check is mandatory. `MANUAL` is recorded distinctly and never merged into automated PASS.
- Failed, stale, missing or unknown evidence at commit, push, PR, release or publish time ⇒ POL-06 DENY. Hosts pass each Git action as its own operation kind (`commit`, `push`, `pull-request`), never one kind for all three.

---

## 10. Review and release

### 10.1 Reviewer inputs

Task specification + acceptance criteria; ADRs; complete diff; relevant original implementation; verification evidence; repository security/coding rules. The reviewer MUST NOT blindly trust the implementer's summary. For significant changes use a different reviewer agent/model from the implementer.

### 10.2 Dimensions and severities

Dimensions: correctness · architecture · security · reliability · performance · compatibility · testing · maintainability.

| Severity | Meaning | Disposition |
|---|---|---|
| P0 | Critical: security, data loss, severe integrity risk | Immediate stop |
| P1 | High | MUST resolve before merge/release |
| P2 | Medium | Resolve before completion unless an explicit, justified, recorded exception is approved |
| P3 | Low | Non-blocking improvement / documented follow-up |

Each finding MUST carry: location, explanation, impact, reproducibility, recommended correction.

### 10.3 Release readiness

Checklist: acceptance criteria; current evidence; independent review results; CI status; version/changelog; DB/API compatibility; migration + rollback plans; security findings; deployment approvals; release notes/operational considerations.

| Verdict | Condition |
|---|---|
| `GO` | All required checks pass AND required approvals exist |
| `CONDITIONAL_GO` | Only explicitly permitted, documented, non-blocking conditions remain |
| `NO_GO` | Any mandatory check or approval missing or failed |

Pushing, publishing packages, merging protected branches and deploying to production are SEPARATE authorization decisions. Passing tests never auto-authorizes them.

---

## 11. Context engineering and token efficiency

### 11.1 TaskContext (compact; progressive retrieval)

Contents: objective + acceptance criteria; current stage; relevant repository instructions; relevant ADRs; impacted files/symbols; existing behaviour + related tests; approved change boundaries; previous findings/blockers; verification commands; required evidence references.

| Tier | Contents | Budget guidance |
|---|---|---|
| 1 | Small project profile + engineering rules | ~1.2k tokens; stable cached prefix |
| 2 | Task-specific architecture + decisions + boundaries | ~3.8k cumulative |
| 3 | Relevant source files, tests, symbols | ~12.5k cumulative |
| 4 | Detailed logs / historical evidence | on demand only; never by default |

Rules: keep stable instructions separate from task context; reuse cached prompt prefixes where supported; summarize completed agent work into structured results, never forward full conversations.

### 11.2 Compaction invariants (MUST preserve)

Task contract + acceptance criteria (never silently rewritten); current workflow state + outstanding work; modified files + approved boundaries; blockers, findings and evidence references.

---

## 12. Risk-based autonomy and execution governance

### 12.1 Risk ladder

| Level | Examples | Default policy |
|---|---|---|
| R0 | Read files, inspect Git, search code | Automatic |
| R1 | Edit files within approved workspace | Automatic within task contract |
| R2 | Dependency changes, migrations, broad refactoring | Plan + verification required |
| R3 | Push, create release, publish package, modify shared services | Explicit human approval |
| R4 | Production deploy, destructive data ops, security-control bypass | Blocked unless an explicit privileged procedure authorizes |

#### Standing approval

R3's explicit human approval MAY be a standing one. The owner records it in an ADR that names the actions, the repositories and the date. It counts as the approval only for:

- `commit` on a feature branch;
- `push` to a branch that is neither the default branch nor protected;
- `pull-request`: opening a pull request or updating its text.

In a repository that autonomous mode covers, it also counts for:

- `merge` of a pull request into its base branch;
- `release` by merging the release pull request, including what the publish workflow then does.

Both need that every required check has passed on the exact head, and that a review of that head is recorded by a session that did not author the change. A failed, stale, missing or unknown check, or a missing review, is a DENY. The mode is set only by the owner's system policy file (ADR-0062), never by a repository. Where the author and the reviewer share one forge account the forge cannot prove that they differ, so this review is a matter of procedure.

POL-06 still applies to each action, so failed, stale, missing or unknown evidence is a DENY, and lockdown still denies all of them. A standing approval never covers a push to the default or a protected branch, a force-push, a publish from an agent's own shell, a shared-service change or any R4 operation. Outside autonomous mode it never covers a merge or a release. It never raises the autonomy ceiling. Hosts MUST NOT take a standing approval from a repository file that an agent can edit.

### 12.2 Policy rules (central authority; deterministic)

| Rule ID | Trigger | Verdict | Covered surfaces |
|---|---|---|---|
| POL-01 | Force-push to protected branch | DENY | Bash · `$.process.run` |
| POL-02 | Write outside change-contract paths | DENY | Edit · `fs.write` · MCP |
| POL-03 | Secret pattern in write/prompt payload | DENY (redact before inference) | writes · `prompt.submit` |
| POL-04 | Privileged mutation: new dependency, schema change, deploy, publish | ASK | `tool.call` · process |
| POL-05 | HTTP egress to host outside allowlist | ASK | `$.http` |
| POL-06 | Commit, push, PR, release or publish attempted with failed, stale, missing or unknown evidence | DENY | Git commit/push · `pr.check_readiness` · release · publish |
| POL-07 | Mutation tool under read-only profile | DENY | `tool.offer` + `tool.check` |
| POL-08 | Guard handler failure | DENY (fail closed, never skip; never downgradable) | every hook |
| POL-09 | Operation risk above autonomy ceiling | DENY (bounded autonomy; never downgradable) | all routes |
| POL-10 | Missing/invalid policy result for an operation | DENY (never downgradable) | all routes |
| POL-11 | Plan/autonomy envelope without recorded approval | DENY advance | workflow transitions |
| POL-12 | Concurrent ownership conflict on a path | DENY write; halt integration | agent writes |

Decision algorithm (normative pseudocode):

```text
decide(op):
  risk = classify(op)                  # R0..R4, deterministic
  if policy_missing(op) or invalid(result): return DENY        # POL-10, never downgradable
  if risk > contract.autonomy_ceiling:      return DENY        # POL-09, never downgradable
  verdict, rule_ids = rules.evaluate(op)                       # POL-01..08,11,12
  if POL-08 in rule_ids:                    return DENY        # fail closed, never downgradable
  if strictness == advisory and verdict == DENY and risk <= ceiling:
      verdict = ASK                  # human may authorize; still recorded
  if strictness == lockdown and risk >= R3: verdict = DENY     # org window
  audit.append(op, verdict, rule_ids)          # append-only
  return verdict
```

### 12.3 Coverage — every route, not just Bash

Native Claude tool calls · MCP tools · subagent tool calls · mod-issued `process.run` · interactive process APIs · mod-issued filesystem writes · `$.http` network requests · Git/external side effects.

Use `argv`-based process execution and explicit executable/argument-vector policies. Do NOT rely on string matching as the only security control.

### 12.4 Independent controls (outside the agent)

GitHub branch protection (required reviews + checks; force-push to main impossible) · CI least-privilege permissions · deployment-environment approval rules · credential scoping (agents never hold production credentials; privileged procedures issue short-lived scoped access).

### 12.5 Policy strictness modes (normative)

Configured in `autonomy-policy.yaml` (Git-tracked, reviewed like code). Default: `enforced`.

| Mode | Behaviour |
|---|---|
| `advisory` | DENY verdicts from POL-01..07, POL-11, POL-12 MAY downgrade to ASK when risk ≤ ceiling. POL-08 / POL-09 / POL-10 MUST NEVER downgrade. Every verdict is recorded. |
| `enforced` | Rules apply exactly as written. |
| `lockdown` | All R3+ operations DENY regardless of approvals (org release window); R0–R2 per rules. |

---

## 13. Persistent state and engineering artifacts

### 13.1 Logical layout

```text
.agentic/
├── config/        project-profile.yaml · autonomy-policy.yaml · verification.yaml
├── tasks/         active/ · completed/
├── plans/         NEM-001.md
├── decisions/     ADR-001.md
├── evidence/      NEM-001/
├── reviews/       NEM-001/
├── runs/          session-records/
└── logs/          append-only JSONL audit
```

### 13.2 Storage boundaries

| Boundary | Contents |
|---|---|
| Git-tracked | Project profiles, approved standards, ADRs, deliberate durable documentation |
| Local persistent store | Active workflow state (SQLite, transactional), cache, session metadata, preferences |
| Append-only records | Execution events, approvals, audit history (JSONL) |
| CI artifacts | Test logs, build outputs, workflow evidence |

### 13.3 Store rules (normative)

- One authoritative workflow state store. No mod may independently edit copies of task/evidence data.
- SQLite for mutable workflow state where concurrency/recovery matter; JSON/JSONL for portable contracts and append-only records.
- Schema versions + migrations MUST exist. Required tables: `tasks`, `contracts`, `evidence`, `findings`, `decisions`, `approvals`, `checkpoints`, `schema_migrations`.
- NEVER overwrite a corrupt state file with an empty default and report successful initialization. Corrupt/missing critical state ⇒ explicit controlled recovery path; workflow BLOCKED.

### 13.4 Checkpoint / resume protocol

```text
checkpoint = {
  task_id, mode, profile, state, step_index, seed, rng_state,
  usage, sim_clock, diff_fingerprint,
  gates[], evidence[], decisions[], findings[], dag{}, agent_states{},
  approvals_granted, external_ops, counters{denials,rework,verify_attempts,stale_events},
  controls_snapshot, timeline_tail
}
```

Checkpoint schema (JSON Schema, draft 2020-12; collections typed loosely, contents validated by their own schemas):

```json
{
  "$id": "nemesis://schema/checkpoint/1",
  "type": "object",
  "required": ["task_id","mode","state","step_index","diff_fingerprint","gates","evidence","controls_snapshot","persisted_at"],
  "properties": {
    "task_id": {"type":"string"},
    "mode": {"type":"string"},
    "profile": {"type":"string"},
    "state": {"type":"string"},
    "step_index": {"type":"integer","minimum":0},
    "seed": {"type":"integer"},
    "rng_state": {"type":"integer"},
    "diff_fingerprint": {"type":"string","pattern":"^sha256:[0-9a-f]+$"},
    "gates": {"type":"array"},
    "evidence": {"type":"array"},
    "decisions": {"type":"array"},
    "findings": {"type":"array"},
    "dag": {"type":"object"},
    "agent_states": {"type":"object"},
    "approvals_granted": {"type":"integer","minimum":0},
    "external_ops": {"type":"integer","minimum":0},
    "counters": {"type":"object"},
    "controls_snapshot": {"type":"object"},
    "timeline_tail": {"type":"array"},
    "persisted_at": {"type":"string","format":"date-time"}
  }
}
```

Protocol:

1. Persist a checkpoint at every state transition and step boundary.
2. On interruption: persist; never assume unfinished agents/commands completed.
3. On resume: restore exact state; re-evaluate the current/failed gate under CURRENT conditions; continue from `step_index`.
4. Checkpoints MUST survive process reload (local persistent store), not only memory.

---

## 14. Operating modes (one engine; no duplicated logic)

| Mode ID | Mode | State subset | Entry criteria | Mandatory gates | Completion contract |
|---|---|---|---|---|---|
| M-QF | Quick Fix | INTAKE→DISCOVERY→EXECUTION→VERIFICATION→REVIEW→INTEGRATION→RETRO | Reproducible defect/failing check | G-EXEC (RED+GREEN), G-VERIFY, G-REVIEW | Fix verified + reviewed |
| M-FEAT | Feature | Full chain | Acceptance criteria present | All gates + G-APPROVAL + G-RELEASE | GO/CONDITIONAL_GO with evidence |
| M-REF | Refactor | Full chain | Behaviour-preserving intent | Baseline evidence + equivalence proof + regression | Zero behaviour delta proven |
| M-ARCH | Architecture | INTAKE→DISCOVERY→SPEC→PLANNING→APPROVAL→RETRO | Structural change proposed | G-SPEC (ADR), G-APPROVAL | Approved ADR + implementation plan (execution = separate contract) |
| M-AUD | Security Audit | INTAKE→DISCOVERY→REVIEW→RETRO | Scope agreed; R0 only | POL-07 enforced; findings triaged | Findings + prioritized remediation contracts |
| M-INC | Incident | INTAKE→DISCOVERY→EXECUTION→VERIFICATION→REVIEW→INTEGRATION→RELEASE_READINESS→RELEASED→RETRO | Active production problem | Containment approval; regression proof; expedited review | Mitigated + regression-tested + retro |
| M-RES | Research | INTAKE→DISCOVERY→REVIEW→RETRO | Analysis-only authorization | Sources cited; claims evidence-graded | Recommendations with evidence grades |
| M-EVO | Evolution | Full chain via PR | Durable scheduler trigger | Dedupe; bounded scope; full loop; reviewable PR | Merged bounded improvement + learning |

Mode definition schema:

```yaml
mode:
  id: M-FEAT
  states: [NEW, INTAKE, DISCOVERY, SPECIFICATION, PLANNING, APPROVAL, EXECUTION, VERIFICATION, REVIEW, INTEGRATION, RELEASE_READINESS, RELEASED, RETROSPECTIVE]
  entry_criteria: ["acceptance criteria present"]
  permitted_risk_max: R3   # R4 only via privileged procedure
  mandatory_gates: [G-INTAKE, G-DISCOVERY, G-SPEC, G-PLAN, G-APPROVAL, G-EXEC, G-VERIFY, G-REVIEW, G-INTEGRATION, G-RELEASE, G-RETRO]
  completion_contract: "GO or CONDITIONAL_GO with fresh evidence and recorded approvals"
```

---

## 15. Agent orchestration

### 15.1 Roles

| Role | Responsibility | Model strategy |
|---|---|---|
| Orchestrator | Task state, dependencies, delegation; never writes product code | Strong reasoning |
| Repository Analyst | Read-only investigation, impact analysis | Efficient + targeted retrieval |
| Architect | Design, boundaries, compatibility, ADRs | Strong reasoning |
| Implementer | Production code + targeted tests inside contract | Claude coding agent |
| Test Engineer | Test strategy, regression selection, coverage gaps, RED evidence | Specialist test agent |
| Security Reviewer | Threats, permissions, data handling | Security-focused |
| Code Reviewer | Independent implementation review (different lineage) | Separate strong model |
| Release Engineer | Integration, changelog, readiness, rollback, authorized delivery | Balanced + checklists |

### 15.2 Delegation rules

Use native Claude subagents/agent teams where suitable; use Nexum when orchestration must continue across independent sessions or external environments. Enforce section 7.4 parallel rules. `$.session.send` carries structured results; `agent.spawn` assigns role/model/ownership at birth.

### 15.3 Structured agent result (JSON Schema)

```json
{
  "$id": "nemesis://schema/agent-result/1",
  "type": "object",
  "required": ["agent_id","task_node","status","evidence_refs","files_touched","blockers"],
  "properties": {
    "agent_id": {"type":"string"},
    "task_node": {"type":"string"},
    "status": {"enum":["completed","blocked","failed","cancelled"]},
    "evidence_refs": {"type":"array","items":{"type":"string"}},
    "files_touched": {"type":"array","items":{"type":"string"}},
    "blockers": {"type":"array","items":{"type":"string"}},
    "deviations": {"type":"array","items":{"type":"string"}}
  }
}
```

`status:"completed"` is a CLAIM. The workflow transitions the node to done only after required verification passes.

---

## 16. Failure handling and recovery (central)

| ID | Failure | Required behaviour |
|---|---|---|
| F-01 | Claude session interrupted | Resume from persisted task state |
| F-02 | Agent failure | Record structured result; retry only within bounded policy |
| F-03 | Conflicting agent changes | Stop integration; resolve ownership before any write |
| F-04 | Test failure | Preserve logs; enter diagnosis, not blind retry |
| F-05 | Stale evidence | Invalidate affected checks; re-run against current diff |
| F-06 | Missing mandatory gate | Block the transition |
| F-07 | Corrupt workflow state | Stop; controlled recovery; never empty-default reset |
| F-08 | Hook failure | Report degraded protection; sensitive operations fail closed |
| F-09 | External API failure | Retry only safe, idempotent operations |
| F-10 | Review disagreement | Escalate for independent resolution |

Every run MUST be resumable without assuming unfinished agents or commands completed successfully.

---

## 17. Continuous repository evolution (Nexum + ci-agent)

Runs OUTSIDE the lifetime of an interactive Claude session.

```text
Scheduled trigger / CI event → Repository discovery → Health & defect audit
→ Candidate improvements → Impact·risk·value scoring → Dedupe vs issues/PRs
→ Select bounded task → Isolated branch/worktree → Plan → Implement → Verify → Review
→ Create pull request → Human/required CI approval → Merge → Record learning
```

- Audit categories (11): failing/missing tests; defects/suspicious error handling; security vulnerabilities; dependency/runtime compatibility; dead code/duplication; architecture boundary violations; performance regressions; API compatibility; documentation drift; CI failures/unreliable automation; simplification opportunities.
- Scoring: `score = impact × value ÷ risk` (each 1–10). Deduplicate against open issues and PRs before selection.
- Bounds (defaults, configurable): one concern per task; ≤ 8 files; ≤ 400 diff lines; full deterministic loop; reviewable PR. Autonomous evolution MUST NOT continuously rewrite arbitrary repository areas.
- Session timers monitor only; GitHub Actions / Nexum / a durable scheduler own recurrence.

---

## 18. Observability (outcomes, not activity)

| ID | Metric | Calculation | Source |
|---|---|---|---|
| MX-01 | Task completion rate | completed ÷ accepted tasks | workflow state machine |
| MX-02 | First-pass verification rate | first-attempt passes ÷ runs | evidence engine |
| MX-03 | Review defect rate | P0–P2 findings ÷ reviewed tasks | review manager |
| MX-04 | Rework rate | repeated implementation cycles ÷ tasks | DAG execution log |
| MX-05 | Evidence freshness | checks matching current fingerprint ÷ checks | evidence engine |
| MX-06 | Mean time to completion | Σ durations ÷ completed tasks | workflow timestamps |
| MX-07 | Tokens per completed task | Σ request tokens ÷ completed tasks | `turn.step` telemetry |
| MX-08 | Context-to-output ratio | context tokens ÷ output tokens | `turn.step` telemetry |
| MX-09 | Policy denials | deny verdicts per run | central policy engine |
| MX-10 | Escaped defects | post-release issues ÷ releases | issue tracker linkage |
| MX-11 | Agent failure rate | failed delegations ÷ delegations | agent coordinator |
| MX-12 | CI success rate | green integrated runs ÷ integrated runs | ci-agent / GitHub checks |

Rules: every metric has a defined calculation and source; model-reported estimates MUST NOT become operational facts. Dashboards MUST make blockers, stale evidence and failed gates more prominent than decorative agent activity.

---

## 19. Model and provider strategy

| Workload | Preferred approach |
|---|---|
| Prompt classification | Small efficient model or deterministic rules |
| Repository discovery | Claude agent + targeted retrieval |
| Architecture design | Strong reasoning model |
| Implementation | Claude coding agent |
| Test analysis | Specialist test agent |
| Independent review | Separate reviewer agent/model |
| Security review | Security-focused analysis |
| Log summarization | Efficient local model where suitable |
| Long-running coordination | Nexum |
| Deterministic validation | Ordinary code and test tools (no model) |

Rules: `turn.step` redirects compatible Claude Code requests only — it is NOT a general external-provider router. Ollama integration goes through `ollama-sdk` behind supported HTTP/process APIs; the adapter owns provider differences, retries, auth, schemas. The kit owns which workload needs a model. Prompt caching: reuse stable static prefixes.

---

## 20. Implementation roadmap (dependency order — the "how")

> Do NOT start with Mission Control UI or more agents. Make the underlying workflow trustworthy first. Each task is a small, independently tested change.

### 20.1 Phase 1 foundational blockers (FIRST)

| Task ID | Repo | Change | Proving tests | Done when |
|---|---|---|---|---|
| T1.1 | agentic-sdlc-kit | Gate fail-closed: missing/invalid gates ⇒ BLOCKED; remove every silent-advance path | `gate.missing.test.ts`, `gate.invalid.test.ts` | No transition possible with a missing/invalid gate |
| T1.2 | agentic-mods + kit | Execution governance coverage: one authority for all 8 routes (12.3); argv-based decisions | `policy.pathways.test.ts` (8 routes) | Every route yields allow/ask/deny from the central engine |
| T1.3 | ci-agent + repo CI | CI parity: CI runs the actual full local release validation, not a reduced approximation | `ci.parity.test.ts` (mechanical command-set comparison) | Command sets identical |
| T1.4 | agentic-sdlc-kit | Durable state + freshness: SQLite transactional store; diff-fingerprint invalidation; corrupt state ⇒ controlled recovery | `evidence.staleness.test.ts`, `state.recovery.test.ts` | Stale evidence cannot pass G-VERIFY; corrupt state never silently resets |
| T1.5 | agentic-mods + kit | Failure injection + resume: chaos harness (hook crash, interruption, stale evidence); checkpoint/resume | `recovery.resume.test.ts` | Every interrupted run resumes from exact checkpoint |

### 20.2 Phase 2 tasks — workflow engine & TDD lifecycle

| Task ID | Repo | Change | Proving tests | Done when |
|---|---|---|---|---|
| T2.1 | agentic-sdlc-kit | TaskContract schema + validation at INTAKE; append-only amendments | `contract.schema.test.ts`, `contract.amendment.test.ts` | Invalid contracts rejected; criteria never silently rewritten |
| T2.2 | agentic-sdlc-kit | State machine: only table-legal transitions (6.2); checkpoint on every transition | `workflow.transitions.test.ts` | Illegal transitions impossible; checkpoint precedes next step |
| T2.3 | agentic-sdlc-kit | Discovery + project profiles; impact report; retrieval budget | `discovery.profile.test.ts` | Profile activates; whole-repo context never loaded |
| T2.4 | agentic-sdlc-kit | DAG decomposition + ownership map | `dag.ownership.test.ts` | Cycles rejected; overlap rejected (POL-12) |
| T2.5 | agentic-sdlc-kit | TDD enforcement + impact-based selection | `tdd.red.test.ts`, `verify.impact.test.ts` | No GREEN without RED or recorded exception; selection matches 9.1 |
| T2.6 | agentic-sdlc-kit | Review contract + readiness verdicts | `review.independence.test.ts`, `release.verdict.test.ts` | Same-lineage reviewer rejected for significant changes; GO/CONDITIONAL_GO/NO_GO truth table holds |

### 20.3 Phase 3 tasks — agent orchestration

| Task ID | Repo | Change | Proving tests | Done when |
|---|---|---|---|---|
| T3.1 | agentic-sdlc-kit | Role definitions + delegation contracts | `agents.roles.test.ts` | Orchestrator never writes product code; roles enforce 15.1 |
| T3.2 | agentic-mods | `agent.spawn` integration: role/model/ownership at birth | `agents.spawn.test.ts` | Every subagent born with contract-bound ownership |
| T3.3 | agentic-sdlc-kit + mods | Worktree isolation for concurrent writers; single integration owner | `agents.worktree.test.ts` | Concurrent writers isolated; reconciliation owned by one agent |
| T3.4 | agentic-sdlc-kit | Structured-result ingestion (15.3) | `agents.result.test.ts` | Schema-validated; `completed` claim ≠ node done until verification |
| T3.5 | nexum + kit | Cross-session handoff via checkpoint | `nexum.handoff.test.ts` | Run resumes in a different session from exact state |

### 20.4 Phase 4 tasks — context, memory & model services

| Task ID | Repo | Change | Proving tests | Done when |
|---|---|---|---|---|
| T4.1 | agent-memory-kit + kit | Memory promotion pipeline | `memory.promotion.test.ts` | Only verified records persisted; secrets/transcripts rejected |
| T4.2 | agentic-sdlc-kit | Tiered retrieval + budgets (11.1) | `context.tiers.test.ts` | Tier contents/budgets enforced; stable prefix cached |
| T4.3 | agentic-sdlc-kit | Compaction invariants (11.2) | `context.compaction.test.ts` | Contract/state/boundaries/evidence refs survive compaction |
| T4.4 | ollama-sdk | Provider adapter: requests/auth/streaming/retries/parsing | `provider.adapter.test.ts` | Adapter contains zero routing decisions |
| T4.5 | agentic-mods + kit | `turn.step` telemetry + provider-aware routing | `telemetry.usage.test.ts` | Real per-request usage recorded; estimates never become facts |

### 20.5 Phase 5 tasks — developer experience

| Task ID | Repo | Change | Proving tests | Done when |
|---|---|---|---|---|
| T5.1 | agentic-mods | Command registry → shared engine ops (8.1) | `commands.registry.test.ts` | No model round-trip; no forked workflow logic in handlers |
| T5.2 | agentic-mods | Single theme owner | `theme.owner.test.ts` | Concurrent `$.theme.set` coordinated, never overwritten |
| T5.3 | agentic-mods | Dashboards: blockers/stale/gates outrank activity | `ui.dashboard.test.ts` | Render-priority assertion holds |
| T5.4 | agentic-mods | Approval UI as governance events | `ui.approval.test.ts` | `ui.press` produces an append-only approval record |
| T5.5 | agentic-mods | `/nemesis doctor` diagnostics | `diag.doctor.test.ts` | Detects failed/skipped hooks and version mismatches |

### 20.6 Phase 6 tasks — CI, release & autonomous evolution

| Task ID | Repo | Change | Proving tests | Done when |
|---|---|---|---|---|
| T6.1 | ci-agent | GitHub integration: PR review, findings, checks | `ci.github.test.ts` | CI results bound to intended commit; local reports never substitute |
| T6.2 | nexum + kit | Audit runner: 11 categories (17) | `evolution.audit.test.ts` | All categories scanned; candidates structured |
| T6.3 | nexum + kit | Scoring + dedupe vs issues/PRs | `evolution.dedupe.test.ts` | `impact×value÷risk` applied; duplicates skipped before selection |
| T6.4 | agentic-sdlc-kit | Evolution bounds enforcement | `evolution.bounds.test.ts` | > 8 files or > 400 lines (defaults) blocked; one concern per task |
| T6.5 | nexum + ci-agent | PR creation + readiness + audit trail + metrics | `evolution.pr.test.ts` | Full loop; approvals recorded; MX-* emitted from real sources |

### 20.7 Phase exit criteria

| Phase | Scope | Exit criterion (testable) |
|---|---|---|
| PH-1 Runtime & security foundation | T1.1–T1.5 | A task cannot advance with a missing policy, mandatory gate or stale evidence |
| PH-2 Workflow engine & TDD lifecycle | T2.1–T2.6 | A feature progresses intake → verified completion via a deterministic workflow |
| PH-3 Agent orchestration | T3.1–T3.5 | Independent tasks execute concurrently without corrupting state or bypassing verification |
| PH-4 Context, memory & model services | T4.1–T4.5 | Agents resume with compact, relevant context and independently verified memory |
| PH-5 Developer experience | T5.1–T5.5 | Developers control the whole workflow without reading raw agent transcripts |
| PH-6 CI, release & autonomous evolution | T6.1–T6.5 | The system delivers bounded improvements through reviewable, verified PRs |

### 20.8 End-to-end proof (first deliverable after Phase 1)

One real Rails or TypeScript feature — `NEM-001` authentication — from intake to `GO`:
fresh evidence, independent review, recorded authorization, honest final report. Acceptance: all DOD-* satisfied or explicitly N/A with reason.

---

## 21. CI gates (all required before release)

| ID | Gate | Requirement |
|---|---|---|
| CI-01 | Manifest | All plugin manifests validate |
| CI-02 | Types | Strict TypeScript, zero errors |
| CI-03 | Build | Every mod builds cleanly |
| CI-04 | Registry | No stale/missing plugin entries |
| CI-05 | Dependencies | All internal packages resolve |
| CI-06 | API compatibility | Min + latest supported CC versions |
| CI-07 | Plugin validation | `claude plugin validate` passes |
| CI-08 | Behaviour tests | `claude plugin test` green (event simulation, mocked processes, stubbed APIs, UI interactions) |
| CI-09 | UI tests | Buttons, inputs, panes, state |
| CI-10 | Security tests | Every execution + network pathway; fail-closed assertions |
| CI-11 | Integration tests | Cross-mod interactions verified |
| CI-12 | Live smoke | Real interactive/headless load (mocked tests never replace terminal/Desktop/VS Code smoke) |
| CI-13 | Release | Versioning, changelog, provenance |

---

## 22. Definition of done (per task AND per system)

- [ ] DOD-01 Explicit objective + testable acceptance criteria (TaskContract).
- [ ] DOD-02 Repository state and pre-existing changes preserved and distinguished.
- [ ] DOD-03 Implementation follows the approved plan or records deviations.
- [ ] DOD-04 Mandatory tests/checks have CURRENT evidence (fingerprint match).
- [ ] DOD-05 Independent review complete (separate lineage for significant changes).
- [ ] DOD-06 Blocking findings resolved (P0/P1 closed; P2 closed or explicitly excepted).
- [ ] DOD-07 CI confirms the integrated change on the intended commit.
- [ ] DOD-08 External actions have recorded authorization (one per operation class).
- [ ] DOD-09 Workflow and audit state recoverable (checkpoint proven).
- [ ] DOD-10 Durable memory contains only useful, verified information.
- [ ] DOD-11 Final report states what changed, what passed, what remains, what was NOT verified.

The system MUST be allowed to return `BLOCKED` or `NO_GO`. A workflow that always reports success is not autonomous engineering; it is uncontrolled automation.

---

## 23. Appendix A — reference pseudocode

### A.1 Evidence stamping

```text
stamp(task, check, run):
  fp = fingerprint(task.relevant_paths)        # canonical serialization, section 9.4
  record = {evidence_id, task_id, check, command, exit_code,
            result: exit_code == 0 ? PASS : FAIL,
            head_sha: git.head(), diff_fingerprint: "sha256:" + fp,
            started_at, completed_at, output_reference}
  evidence.append(record)            # append-only
  on_file_change(path in task.relevant_paths):
      mark_stale(all evidence where fingerprint != current_fp)
```

### A.2 Gate evaluation with resume

```text
advance(task, to_state):
  gate = GATES[to_state]
  result = gate.evaluate(task)       # deterministic; no model input
  if result != PASS and result != WARN_ALLOWED:
      task.state = BLOCKED; task.blocked_at = to_state
      checkpoint.persist(task)
      return BLOCKED(reason, remediation)
  checkpoint.persist(task)
  task.state = to_state
resume(task):
  restore(checkpoint)
  advance(task, task.blocked_at or task.next_state)   # same gate, current conditions
```

### A.3 Ownership conflict detection

```text
on_write(agent, path):
  owner = ownership_map.owner_of(path)
  if owner != agent: return DENY(POL-12)
  if any(other_agent.claims contains path): halt_integration(); reassign(); re_verify(G-PLAN)
```

---

## 24. Appendix B — documentation reference library

| Document | What to study |
|---|---|
| Mods overview | Extension architecture, trust model, installation |
| Create a mod | Plugin layout, `hooks.json`, reload, validate |
| Interface | Panes, bands, themes, controls, shaders, state |
| Interface gallery | UI elements and rendering examples |
| Events | Middleware chain; tool/prompt/model interception |
| Mods API | Commands, tools, models, process, files, sessions |
| Testing | Event simulation, mocked processes, UI interaction tests |
| Troubleshooting | Skipped hooks, reload failures, `claude --debug` |
| Org administration | Managed mods, `allowManagedModsOnly`, ordering |
| Mods reference | Type declarations — the implementation authority for the installed version |

Version floors: catalogue floor `2.1.330`; `tool.offer` ≥ `2.1.331`; `$.process.open` ≥ `2.1.336`. Do not assume newly documented APIs exist in the catalogue's minimum-version matrix.

---

## 25. Final design decision

Build NEMESIS as a policy-governed, evidence-driven software engineering control plane with Claude Code CLI as its primary interactive agent runtime.

- Claude reasons, plans and implements.
- Native Claude agents perform bounded delegated work.
- `agentic-sdlc-kit` owns deterministic workflow and verification.
- Nexum coordinates long-running and cross-session execution.
- `agent-memory-kit` supplies durable engineering knowledge.
- `ollama-sdk` supplies external/local model connectivity.
- `ci-agent` independently validates and reviews repository changes.
- `agentic-mods` connects the platform to Claude Code's events, tools, commands and interface.

**The goal is not to maximize the number of agents. It is to maximize the amount of engineering work completed safely, reproducibly and with verifiable evidence.**

---

## 26. Appendix C — ID namespace index (grep map)

| Namespace | Range | Defined in |
|---|---|---|
| PR-* | PR-01 … PR-10 | §2 |
| ST-* | ST-00 … ST-12, ST-B / ST-F / ST-C | §6.1 |
| G-* | G-PREFLIGHT, G-INTAKE, G-DISCOVERY, G-SPEC, G-PLAN, G-APPROVAL, G-EXEC, G-VERIFY, G-REVIEW, G-INTEGRATION, G-RELEASE, G-RELEASED, G-RETRO | §6.4 |
| R* | R0 … R4 | §12.1 |
| POL-* | POL-01 … POL-12 | §12.2 |
| M-* | M-QF, M-FEAT, M-REF, M-ARCH, M-AUD, M-INC, M-RES, M-EVO | §14 |
| F-* | F-01 … F-10 | §16 |
| MX-* | MX-01 … MX-12 | §18 |
| T*.* | T1.1–T1.5, T2.1–T2.6, T3.1–T3.5, T4.1–T4.5, T5.1–T5.5, T6.1–T6.5 | §20 |
| CI-* | CI-01 … CI-13 | §21 |
| DOD-* | DOD-01 … DOD-11 | §22 |
| Schemas | `nemesis://schema/task-contract/1`, `nemesis://schema/evidence/1`, `nemesis://schema/checkpoint/1`, `nemesis://schema/agent-result/1` | §7.1.1, §9.3, §13.4, §15.3 |

---

## 27. Appendix D — revision notes (v1.0.0 consolidation)

- Supersedes the 0.9 narrative draft; duplicated prose removed; this file is the single authority.
- Added stable `ST-*` stage IDs; state count corrected to 13 workflow + 3 terminal (the "14-state" label in earlier drafts was a miscount).
- Added the `G-PREFLIGHT` bootstrap row to the transition table (§6.2).
- Defined strictness modes normatively (§12.5); POL-08 / POL-09 / POL-10 are never downgradable under `advisory` (fail-closed integrity).

---

## 28. Appendix E — revision notes (v1.1.0 amendment)

Recorded in ADR-0050. Minor version: no ID, state, gate or schema is removed or renamed, and every rule keeps its verdict; one rule's scope widens, so hosts that relied on the narrower scope see more DENY verdicts.

- POL-06 (§12.2) now covers commit, push and pull-request creation as well as release and publish, and treats failed or unknown evidence like stale or missing evidence. v1.0.0 named only "PR/release"; the engine checked only release and publish, so a host could commit or push over failing checks.
- §9.4 states the same rule and requires hosts to pass each Git action as its own operation kind (`commit`, `push`, `pull-request`), never one kind for all three, so audit records keep the real action.
- The authorization model is unchanged: the §12.1 risk bands are exactly as in v1.0.0. `commit` and `pull-request` carry the same band as `push` (R3), the band they had when hosts sent them as `push`, so no host can do more than before. Whether a local commit or a draft pull request should sit in a lower band is a separate governance decision (backlog REG-015); this amendment does not decide it.
- Hosts that sent `push` for commits or pull requests, or that omitted evidence for them, must pass the real kind and current evidence; see `docs/guides/12-upgrade-and-troubleshoot.md`, "Policy behaviour changes".

---

## 29. Appendix F — revision notes (v1.2.0 amendment)

Recorded in ADR-0061, which decides backlog REG-015. Minor version: no ID, state, gate, rule, risk band or verdict changes.

- §12.1 gains the "Standing approval" clause. The owner's approval for R3 may be recorded once for commits, pushes to feature branches and opening pull requests, instead of being asked for each time.
- The risk-band table keeps its v1.0.0 text, and Appendix E's open question about a lower band is closed: the actions stay in R3.
- The engine has no input for an approval, so it neither checks nor enforces one. That is unchanged from v1.1.0.

---

## 30. Appendix G — revision notes (v1.3.0 amendment)

Recorded in ADR-0063. Minor version: no ID, state, gate, rule, risk band or verdict changes.

- §12.1 "Standing approval" also covers `merge` and `release` in a repository that autonomous mode covers, once the required checks have passed on the exact head and a second session has reviewed it. Outside that mode nothing changes.
- The engine still has no input for an approval, so it neither checks nor enforces one.
