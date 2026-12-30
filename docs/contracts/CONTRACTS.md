# CONTRACTS.md — Agentic SDLC Kit

Status: M0 frozen. The contracts declared here are implemented as TypeScript
types and zod schemas in `packages/contracts/src/`. Changes to these
contracts require an ADR and a `schemaVersion` bump where persistent.

The keyword "MUST" follows RFC 2119.

## 1. Common

### 1.1 Result and error conventions (M1-08)

```ts
// packages/contracts/src/common/result.ts
export type Ok<T> = { ok: true; value: T };
export type Err<E> = { ok: false; error: E };
export type Result<T, E = KitError> = Ok<T> | Err<E>;

export const ok = <T>(value: T): Ok<T> => ({ ok: true, value });
export const err = <E>(error: E): Err<E> => ({ ok: false, error });

// packages/contracts/src/common/errors.ts
export type KitErrorCode =
  | 'CONTRACT_INVALID'
  | 'PROFILE_INVALID'
  | 'PLAN_INVALID'
  | 'VERIFICATION_FAILED'
  | 'APPROVAL_DENIED'
  | 'APPROVAL_REQUIRED'
  | 'POLICY_VIOLATION'
  | 'DISCOVERY_FAILED'
  | 'ARTIFACT_WRITE_DENIED'
  | 'TIMEOUT'
  | 'INTERNAL';

export interface KitError {
  code: KitErrorCode;
  message: string;
  cause?: unknown;
  details?: Record<string, unknown>;
}
```

Every function in `core` and `cli` returns `Result<T>` rather than throwing.
Exceptions are reserved for programmer errors (e.g., violating an
architectural invariant). This is enforced by ESLint.

### 1.2 Identifiers

```ts
export type FeatureId = string; // FEATURE-NNN
export type TaskId = string; // TASK-NNN
export type RunId = string; // RUN-NNN or content-derived
export type CheckId = string; // e.g., "unit-tests"
```

Identifiers MUST match `/^[A-Z]+-[0-9]{3,}$/` or `/^[a-z][a-z0-9-]{0,63}$/`.
The validator lives in `packages/contracts/src/common/identifier.ts`.

## 2. Project (M1-07)

### 2.1 ProjectProfile

```ts
// packages/contracts/src/project/project-profile.ts
export interface ProjectProfile {
  schemaVersion: 1;
  name: string;
  stack: string[]; // e.g., ["node-typescript", "react"]
  commands: {
    test?: string[][]; // argument arrays, never shell strings
    lint?: string[][];
    typecheck?: string[][];
    build?: string[][];
  };
}
```

Every command MUST be an array of arguments. The executor (M6) MUST run
these with `shell: false`. A string command is a contract violation.

An optional `verification` section (ADR-0022) configures the test-strength
stage:

```ts
export interface ProjectProfile {
  // ...as above...
  verification?: {
    strength?: {
      enabled: boolean; // default false — opt-in
      threshold: number; // 0-100 mutation score percentage
      budgetMs: number; // hard cap on the mutation run
      scope: 'diff' | 'suite';
      gateMode: 'warn' | 'enforce';
    };
  };
}
```

The zod schema `ProjectProfileSchema` is exported alongside the type and is
the single source of truth for validation.

### 2.2 RepositoryScan (declared; implemented in M2)

```ts
export interface RepositoryScan {
  root: string; // absolute path
  detectedStacks: string[];
  packageManagers: string[];
  entryPoints: string[];
  testFrameworks: string[];
  hasMigrations: boolean;
  hasCi: boolean;
  agentInstructionFiles: string[]; // CLAUDE.md, AGENTS.md, etc.
  git: { branch: string; dirty: boolean; headSha: string };
}
```

Repository scanning is **read-only** and MUST NOT execute any
discovered script.

## 3. Workflow

```ts
// packages/contracts/src/workflow/workflow.ts
export type WorkflowMode = 'app' | 'feature' | 'fix' | 'refactor';

export type WorkflowStatus = 'pending' | 'in_progress' | 'blocked' | 'completed' | 'failed';

export interface WorkflowState {
  runId: RunId;
  mode: WorkflowMode;
  status: WorkflowStatus;
  startedAt?: string; // ISO 8601
  currentTaskId?: TaskId;
  taskHistory: Array<{
    taskId: TaskId;
    status: CheckStatus;
    evidence?: string[];
  }>;
}

export type WorkflowTransition = 'start' | 'block' | 'resume' | 'complete' | 'fail';
```

The transition table is enforced by `core.workflows.engine` and is the only
allowed way to mutate `WorkflowState.status`.

### 3.1 NextAction — the host-driven agent protocol (ADR-0021)

```ts
// packages/contracts/src/workflow/next-action.ts
export type NextRequiredAction =
  | 'feature.start' // no run state for this feature
  | 'task.red' // write the failing test, then run red
  | 'task.green' // implement, then run green
  | 'task.refactor' // refactor (behavior preserved), then run refactor
  | 'task.baseline' // refactor stories: the kit runs the full profile before any change (ADR-0041)
  | 'feature.verify' // all tasks completed — audit + final verification
  | 'run.completed'; // passed final verification; nothing further required

```

**Compatibility (KIT-026):** `task.baseline` was added to `NextRequiredAction` with `schemaVersion` still
`1`. It is emitted only for refactor stories. A host that parses `kit next --json` output strictly with an
older `@agentic-sdlc-kit/contracts` rejects it, so such hosts need `@agentic-sdlc-kit/contracts` from the
release that adds `task.baseline` or later.

```ts
export interface LessonRef {
  lessonId: string;
  summary: string;
  advisory: true; // a literal: a lesson is advice, NEVER authority
}

export interface NextAction {
  schemaVersion: 1;
  featureId: string;
  status: WorkflowStatus;
  taskId?: string; // present iff task-scoped
  phase?: 'red' | 'green' | 'refactor' | 'baseline';
  requiredAction: NextRequiredAction;
  verificationCommand: string[]; // the task's own command from the plan (ADR-0018 P1)
  nextInvocation: string; // the literal CLI invocation
  blockingQuestions: string[]; // honest: empty = not waiting on a human
  advisoryLessons: LessonRef[]; // advisory only — never satisfies an invariant
  constraints: { timeoutMs: number; maxOutputBytes: number };
}
```

`kit next [feature-id] --json` emits this payload. Derivation fails
closed: corrupt state and diverged plans are errors, never guesses;
`run.completed` requires a journaled passed finalization.

### 3.2 JournalEvent — the hash-chained execution record (ADR-0021)

```ts
// packages/contracts/src/observer/journal.ts
export type JournalEventKind =
  | 'workflow.started'
  | 'phase.recorded' // attempt satisfied its invariant and advanced
  | 'phase.rejected' // recorded but did NOT advance (non-assertion Red)
  | 'phase.failed' // attempt ran and violated its invariant
  | 'workflow.finalized'
  | 'completion.verdict'; // Kit issued a completion verdict (§6.4); other kinds: see the source

export interface JournalActor {
  kind: 'agent' | 'human' | 'kit'; // declared via --host / KIT_HOST, never inferred
  host?: string; // 'claude-code' | 'cursor' | 'agy' | 'ci' | ...
}

export interface JournalEvent {
  schemaVersion: 1;
  seq: number; // 0-based, strictly increasing, no gaps
  ts: string;
  featureId: string; // run id == feature id (one run per feature)
  taskId?: string;
  kind: JournalEventKind;
  actor: JournalActor;
  payload: Record<string, unknown>; // redacted, bounded detail
  prevHash: string; // previous event's hash; 'GENESIS' for seq 0
  hash: string; // SHA-256 over the canonical serialization without `hash`
}
```

Persisted at `.ai-kit/journal/feature-runs/<featureId>.jsonl`
(append-only; runtime data, gitignored like `.ai-kit/state/`). The
journal is observability, never authority: events never authorize and
never substitute for evidence records, and journal write failures never
block the workflow. Modification, insertion, and reordering are
detectable via `kit journal <id> --verify`; tail truncation is not
detectable from the journal alone (ADR-0021 §3.4).

## 4. Specification (M3)

```ts
// packages/contracts/src/specification/specification.ts
export interface FeatureSpecification {
  id: FeatureId;
  title: string;
  overview: string;
  problem: string;
  scope: { in: string[]; out: string[] };
  actors: Array<{ name: string; role: string }>;
  functionalRequirements: Array<{ id: string; statement: string }>;
  nonFunctionalRequirements: Array<{ id: string; statement: string }>;
  acceptanceCriteria: Array<{ id: string; criterion: string }>;
  edgeCases: string[];
  dependencies: string[];
  risks: Array<{ id: string; severity: 'low' | 'medium' | 'high'; description: string }>;
  openQuestions: Array<{ id: string; question: string; resolved: boolean }>;
}

export interface BddScenario {
  feature: string;
  scenario: string;
  given: string[];
  when: string[];
  then: string[];
}
```

`kit validate-spec` (M3) checks required sections, unique IDs, ambiguous
acceptance criteria, traceability from requirements to scenarios, unresolved
high-risk questions, and explicit scope boundaries.

## 5. Planning (M4)

```ts
// packages/contracts/src/planning/task.ts
export interface Task {
  id: TaskId;
  description: string;
  acceptanceCriteria: string[];
  verification: { command: string[]; expectedStatus: CheckStatus };
  dependencies: TaskId[];
  likelyFiles: string[];
  estimatedScope: 'xs' | 's' | 'm' | 'l' | 'xl';
  risk: 'low' | 'medium' | 'high';
}

export interface DependencyEdge {
  from: TaskId;
  to: TaskId;
  reason: string;
}

export interface ImplementationPlan {
  featureId: FeatureId;
  tasks: Task[];
  edges: DependencyEdge[];
  verticalSlices: TaskId[][]; // ordered
}
```

`kit validate-plan` (M4) checks missing dependencies, circular dependencies,
invalid task IDs, missing acceptance criteria, missing verification, tasks
that are too large, tasks without links to requirements, and missing
integration or regression coverage.

## 6. Verification (M6)

```ts
// packages/contracts/src/verification/report.ts
export type CheckStatus = 'passed' | 'failed' | 'skipped' | 'blocked';

export interface Check {
  id: CheckId;
  status: CheckStatus;
  command?: string[];
  durationMs?: number;
  evidence?: string[];
  errors?: string[];
}

export interface VerificationReport {
  runId: RunId;
  commitSha?: string;
  status: 'passed' | 'failed' | 'blocked';
  checks: Check[];
}
```

**Critical invariants:**

- `passed` means execution succeeded.
- `failed` means execution found a failure.
- `skipped` means the check was not performed.
- `blocked` means the check could not safely proceed.
- A skipped check MUST NOT be counted as `passed`.
- A scanner failure MUST be reported as `failed` (or `blocked` if the failure
  prevents a verdict), never as `passed`.

These invariants are enforced by `core.verification.runner` and tested in
`packages/testing/src/validators/verification.ts`.

### 6.3 StrengthEvidence (M38, ADR-0022)

```ts
// packages/contracts/src/verification/strength.ts
export type MutationTool =
  'stryker' | 'mutmut' | 'mutant' | 'go-mutesting' | 'gremlins' | 'cargo-mutants' | 'stryker-net';

export interface StrengthEvidence {
  schemaVersion: 1;
  taskId?: string;
  tool: MutationTool;
  toolVersion?: string;
  status: 'passed' | 'failed' | 'incomplete';
  score?: number; // 0-100; present iff status is not 'incomplete'
  mutantsGenerated: number;
  mutantsKilled: number;
  mutantsSurvived: number;
  threshold: number; // configured mutation-score threshold
  scope: 'diff' | 'suite';
  scopeFiles: string[];
  durationMs: number;
  budgetMs: number; // hard cap; a timeout is 'incomplete'
  summary: string; // bounded, redacted
}
```

**Critical invariants:**

- `passed` means the tool ran to completion AND the score is at or above
  the configured threshold.
- `failed` means the tool ran to completion and the score is below it.
- `incomplete` means the run did not complete (budget exceeded, tool
  missing, report unparsable). An `incomplete` run carries NO score — an
  unknown strength is never a fabricated number, and never counts as
  passed.
- `mutantsKilled + mutantsSurvived` MUST NOT exceed `mutantsGenerated`.
- The mutation score is a proxy for test strength, not proof of it
  (ADR-0022 honest limits). `gateMode: enforce` refuses completion below
  threshold or on `incomplete`; `warn` only logs.

The project profile surface is `verification.strength`
(`enabled`/`threshold`/`budgetMs`/`scope`/`gateMode`), documented in
ADR-0022 and validated by `ProjectProfileSchema`.

### 6.4 CompletionVerdict: what a completion gate may trust (TK-01)

```ts
// packages/contracts/src/control-plane/completion-verdict.ts
interface CompletionVerdict {
  schemaVersion: 1;
  claims: {
    runId: string; // Kit feature run == journal featureId
    taskId: string;
    workflow: WorkflowMode;
    outcome: 'pass' | 'fail';
    acceptanceCriteriaHash: string; // SHA-256 hex, optionally sha256:-prefixed
    evidenceLedgerHash: string;
    codeStateHash: string;
    issuedAt: string;
    keyId: string; // looked up in trusted Kit config, never trusted from the verdict
  };
  journalRef: { seq: number; eventHash: string }; // the run's `completion.verdict` event
  signature: string; // base64 Ed25519 over canonical {schemaVersion, claims, journalRef}
}

// packages/contracts/src/control-plane/completion-verdict-verify.ts
verifyCompletionVerdict({ verdict, expected, journal, trustedKeys }): CompletionVerdictCheck;
// packages/contracts/src/control-plane/completion-gate-mode.ts
resolveCompletionGateMode({ kit, task, repo }): ResolvedCompletionGateMode;
applyCompletionGateMode(check, mode): CompletionGateDecision;
```

**Critical invariants:**

- A caller-made "approved" never passes: the verdict must be signed by a key
  that trusted Kit config names, and the run's journal must hold a
  `completion.verdict` event for the task whose `payload.verdictDigest` is
  `completionVerdictDigest(claims)`.
- The gate compares run, task, workflow and the three hashes with what it
  observes itself; the code state hash is computed at completion time, so a
  verdict taken on older code is refused as `stale_code_state`.
- The journal is re-checked (seq, prevHash, digests, one run) and its tail
  must equal the anchor Kit reports. Any later event on the task (except
  `next.offered`) or a run reset (`workflow.started`, `criteria.locked`,
  `criteria.accepted`, `control.pinned`, `control.accepted`) supersedes the
  verdict.
- A run-scoped verdict has `taskId === runId` and speaks for every task, so
  every later event except `next.offered` supersedes it, whatever its task.
  This is the only scope Kit issues (ADR-0059).
- `trustedKeys` comes from `readTrustedVerdictKeys(configDir)`, where `configDir`
  is `.config/agentic-sdlc-kit` in the home directory of the account record. Never
  take it from `HOME` or `XDG_CONFIG_HOME`: a repository can set those. A relative
  directory, or a trust file that is missing, malformed, a symlink, owned by
  someone else or writable by others, trusts nobody (`no_trusted_key`).
- Blank, missing or extra fields are refused; nothing is inferred.
- Mode (D5): trusted Kit config sets `enforce` or `warn`, default `enforce`;
  task and repo config may only tighten it. Warn refuses exactly what enforce
  refuses and only reports the refusal at warning level; `kit_unreachable` and
  every other refusal are refused in both modes.

**Where the verdict is.** Final verification (`kit feature|fix <ID> verify`)
issues it when the user has a trusted signing key. Kit stores the latest one at
`<state root>/state/verdicts/<ID>.json` and reports it from
`kit journal <ID> --verify --json`, which only reads. The unsigned
`completionVerdict` stays beside it:

```ts
signedCompletion: {
  verdict: unknown; // the file's JSON, not validated; null when there is none
  journal: KitJournalRead;
  check: CompletionVerdictCheck; // for the operator; a gate must run its own
}
```

- `verdict` can be any JSON value, because anyone with file access can write that
  file. `verifyCompletionVerdict` parses it. It is `null` when the path is
  missing, not a regular file or not JSON, and when the journal is unreachable.
- `journal` is `{ status: 'available', events, anchorHash }`, where `anchorHash`
  is `''` when the run has no tail anchor (refused as `journal_truncated`). It is
  `{ status: 'unreachable', reason }` when the journal cannot be read again after
  the chain check. A journal that fails the chain check, or does not exist, makes
  the command exit 1 without a report.
- Strings in `check.detail` can come from the verdict file: escape control
  characters before printing them, as the text output does.

The gate observes `expected` itself: `runId` and `taskId` are the run id,
`workflow` is `feature` (also for `kit fix`), `acceptanceCriteriaHash` is
`lockHash` in `docs/plans/<ID>/criteria-lock.json`, `evidenceLedgerHash` is the
hash of the last `workflow.finalized` event whose `payload.dryRun` is not
`true`, and `codeStateHash` is computed as below.

**Code state digest.** Every gate must reproduce this exactly. The golden tree
is `packages/core/test-fixtures/code-state-hash.cross-repo-contract.json`.

1. List `git ls-files -z --cached --others --exclude-standard` at the project
   root and drop duplicates. Files Git ignores are therefore not covered.
   `--exclude-standard` reads `.gitignore`, `.git/info/exclude` and the user's
   global excludes file (`core.excludesFile`, by default `git/ignore` below
   `$XDG_CONFIG_HOME` or `~/.config`). A gate that runs with another home or Git
   configuration can list other files and refuse the verdict as stale.
2. Drop paths under `.ai-kit/state/`, `.ai-kit/journal/`, `.ai-kit/reports/`
   and `.ai-kit/worktrees/`, and the one file Kit writes after signing:
   `.ai-kit/runs/<one segment>/code-intelligence/impact-analysis.json`. Nothing
   else under `.ai-kit/runs/` is dropped.
3. Hash each path's content in the working tree, never the index or `HEAD`, with
   SHA-256 as lowercase hex, after an `lstat`:
   - a regular file: its bytes;
   - a symlink: `link\0`, the link text, `\0`, then the target's bytes only when
     it resolves to a regular file that can be opened (otherwise nothing);
   - missing (`ENOENT`), or below a path that is now a file (`ENOTDIR`):
     deleted, so leave it out.
4. Refuse, with no hash at all, when Git fails, or when any path is a directory
   (a submodule or nested repository), another kind of file (FIFO, socket,
   device), unreadable, or has in its decoded name U+FFFD (not valid UTF-8) or a
   newline (it could spell the lines of other files in step 5).
5. Write one `<path>:<hex>` line per path, also for a file named `__proto__`,
   which a plain JavaScript object would drop. Sort the lines by UTF-16 code unit
   (JavaScript's default `sort()`), join them with `\n` without a trailing one,
   and hash the UTF-8 text: `sha256:<hex>` (`computeFingerprint`).

What the signature does not prove is listed in ADR-0059. Consuming the verdict
in Nexum's completion gate is TK-04.

## 7. Policy (M10)

```ts
// packages/contracts/src/policy/policy.ts
export type PolicyAction =
  | 'file.delete'
  | 'file.bulk-modify'
  | 'db.migrate'
  | 'db.production-mutate'
  | 'git.force-push'
  | 'release.deploy'
  | 'secret.modify'
  | 'dependency.remove';

export type PolicyDecision =
  | { action: PolicyAction; verdict: 'allow'; reason: string }
  | { action: PolicyAction; verdict: 'deny'; reason: string }
  | { action: PolicyAction; verdict: 'require-approval'; reason: string; approver: string };

export interface Approval {
  action: PolicyAction;
  approver: string;
  grantedAt: string; // ISO 8601
  rationale: string;
}
```

`core.policy.evaluator` is a pure function: `evaluate(action, context,
policy) => PolicyDecision`. It has deterministic unit tests for every action
× context combination. A bypass that silently turns `deny` into `allow`
is a Critical bug.

## 8. Adapter boundary (M1 declared, M10 wired)

```ts
// packages/claude-code-adapter/src/contracts/runtime-event.ts
export type RuntimeEvent =
  | { kind: 'lifecycle'; phase: 'session-start' | 'session-end' | 'task-start' | 'task-end' }
  | { kind: 'tool-call'; tool: string; input: unknown; output?: unknown }
  | { kind: 'model-request'; model: string; effort: string; tokensIn?: number; tokensOut?: number }
  | { kind: 'verification'; report: VerificationReport };
```

The adapter translates host events to `RuntimeEvent`. The core consumes
`RuntimeEvent` and never the raw host event. This is the boundary that makes
the core runtime-independent (ADR-0004).

## 9. Schema versioning

Persistent artifacts (`ProjectProfile`, `WorkflowState`, `VerificationReport`,
`ImplementationPlan`) carry a `schemaVersion` field. Breaking changes
require:

1. A new ADR documenting the change and migration path.
2. A `schemaVersion` bump.
3. A migration function in `packages/core/src/artifacts/migrations/`.
4. Updated tests in `packages/testing`.

The M1 `schemaVersion` values are:

- `ProjectProfile`: `1`
- `WorkflowState`: `1`
- `VerificationReport`: `1`
- `ImplementationPlan`: `1`

## 10. Contract test policy

Every contract above has a zod schema and a round-trip test in
`packages/testing/src/validators/`. The test parses a sample, validates it,
re-serializes it, parses again, and asserts equality. This catches
non-determinism (e.g., key ordering, undefined vs missing) before it reaches
a consumer.

## 11. Measured routing (issue #48)

Routing can be refined by the recorded outcome of earlier runs. The contract is one observed run.
It carries no free text, so a prompt, a model reply or a source excerpt cannot be recorded. The
policy and the privacy boundary are in ADR-0054.

### 11.1 RoutingOutcome

Issue #48 calls this `RoutingOutcome`. The code name is `MeasuredRoutingObservation`, exported from
`@agentic-sdlc-kit/contracts` (`packages/contracts/src/routing/measured-routing.ts`). Both names
refer to the same schema, `schemaVersion: 1`.

| Field | Type | Meaning |
|---|---|---|
| `id` | identifier, up to 96 characters | The run's id. |
| `occurredAt` | ISO 8601 datetime | When the run ended. |
| `taskType` | `feature`, `fix`, `refactor`, `review` or `verify` | The learning task-type vocabulary. |
| `model` | identifier, up to 80 characters | The model the run used. |
| `effort` | `low`, `medium` or `high` | The effort tier. |
| `verdict` | `passed`, `failed` or `blocked` | The verify verdict. Only `passed` counts as a success. |
| `tokensIn`, `tokensOut` | non-negative integers | Measured token usage. |
| `costUnits` | non-negative number | Measured cost, in the bench's units. |
| `latencyMs` | non-negative integer | Wall-clock duration of the run. |

The schema is strict. Any other key, including free text, is refused.

### 11.2 RoutingTelemetry

A bench runner reports its own run on stdout as `kit-routing-telemetry: {json}`. The JSON carries the
subset `model`, `effort`, `taskType`, `tokensIn`, `tokensOut` and `costUnits`. The parser reads the
last such line. If that line does not validate, there is no observation (`parseRoutingTelemetry`,
`packages/core/src/measured-routing/telemetry.ts`).

### 11.3 Which runs are observed

`observationFromRun` records a run only when its telemetry validates and its stdout is complete. An
infrastructure error or truncated stdout is not recorded, because it says nothing about the model. An
agent failure is recorded with verdict `failed`. A missing measure is never recorded as zero (ADR-0030).

### 11.4 Storage

Observations are appended, one JSON line each, to `state/routing/observations.jsonl` under the Kit
state root (`routingObservationsFile`). The file is local state. An observation is never edited or
deleted.

### 11.5 Routing table cell

`aggregateObservations` groups observations by `(taskType, model, effort)`. Each cell has `n`,
`successes` (verdict `passed`), `successRate`, `interval95` (Wilson 95%), `medianCostUnits` and
`medianLatencyMs`. Cells are sorted by `taskType/model/effort`, so the table is deterministic.

Commands: `kit routing observe --file <obs.json>` validates and appends one observation.
`kit routing table [--task T] [--min-samples N] [--json]` prints the cells, marks those with at least
`minSamples` observations (default 30), and changes nothing. `kit routing choose --task T [--model M] [--json]`
makes one read-only decision from the same evidence and the profile's `routing:` section (§11.6, §11.7).

### 11.6 RoutingChoice (`kit routing choose`)

The decision output, read-only (`packages/contracts/src/routing/routing-choice.ts`, `schemaVersion: 1`,
strict). `mode` is `suggest-only` or `measured`. `model` and `effort` are null unless a rule named them.
`precedence` says which rule decided:

- `explicit`: the request named a model. Measured evidence does not apply.
- `measured`: the table moved the choice to a cell with evidence.
- `policy-default`: the policy default stands. A suggestion may still be reported.
- `no-model`: nothing names a model. No default is configured, or a cost ceiling leaves no fitting evidence.

`suggestion` is the table cell the decision was measured against, or null. It is reported even when it
was not applied.

### 11.7 Routing section of the profile

`routing:` in `.ai-kit/project.yml` is optional (`packages/contracts/src/routing/routing-settings.ts`).
Its keys:

- `mode`: `suggest-only` when absent. `measured` is an explicit opt-in.
- `defaultModel`: the policy default. When absent, no model is named.
- `defaultEffort`: `low`, `medium` or `high`.
- `costCeilingUnits`: a positive number. A candidate whose median cost exceeds it is ineligible.
- `minSamples`: an integer of at least 1. The default is 30.

The section is strict. Any other key is refused.

Round-trip and refusal tests: `packages/testing/src/validators/contracts.test.ts`.

## Elicitation (ADR-0064)

Elicitation records live at `docs/specifications/features/<ID>/ELICITATION.json`.

### v1 (legacy, bank-scoped)
```json
{ "schemaVersion": 1, "featureId": "<ID>", "answers": [{ "questionId", "value", "source", "answeredAt" }] }
```
Questions are drawn from the static bank (`legacy-question-bank.ts`), scoped by project stacks.

### v2 (agent-derived, evidence-gated)
```json
{
  "schemaVersion": 2,
  "featureId": "<ID>",
  "proposal": {
    "proposedBy": { "kind": "agent" | "human", "host?": "string" },
    "proposedAt": "ISO-8601",
    "questions": [{ "id", "prompt", "options", "blocking", "rationale", "evidence": ["path:line"], "riskTags?", "proposedAnswer?" }],
    "basis": ["string"]
  },
  "answers": [{ "questionId", "value", "source", "answeredAt", "confirmedProposal?" }]
}
```

### Gate semantics
- No record → `AWAITING_PROPOSAL` state. Agent proposes questions or attests (questions: [] + non-empty basis).
- No question without evidence (validated `path:line` refs).
- Coverage backstop: evidence touching migrations → schema question; auth files → auth question; external calls → production question.
- Blocking questions remain human-cleared. Agent never answers its own blocking question (exit 3).
- v1 records keep legacy bank-scoped path (backward compat). No automatic rewrite.
