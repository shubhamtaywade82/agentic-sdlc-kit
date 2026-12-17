# @agentic-sdlc-kit/core

Runtime-independent core: workflow engine, project-profile generator and
validator, artifacts writer, policy evaluator, and verification runner.

## Architectural invariant

This package imports **only** from `@agentic-sdlc-kit/contracts`. It MUST
NOT import any host runtime SDK, and MUST NOT import from
`@agentic-sdlc-kit/claude-code-adapter` or any future adapter package.

The boundary contract is `RuntimeEvent` (declared in
`packages/claude-code-adapter/src/contracts/runtime-event.ts`). Future
runtime adapters translate host events to `RuntimeEvent`; `core` consumes
that contract.

See `docs/architecture/ARCHITECTURE.md` §2.2, §6 and ADR-0004.

## Public surface (M1)

- `workflows/engine.ts` — pure workflow state machine.
- `project-profile/generator.ts` — `RepositoryScan → ProjectProfile`.
- `project-profile/validator.ts` — zod validation; never throws.
- `policy/evaluator.ts` — pure `evaluate(action, context) → PolicyDecision`.
  INVARIANT: `deny` cannot become `allow` via any later stage.
- `artifacts/writer.ts` — writes JSON/Markdown under `.ai-kit/` and `docs/`
  only; path escapes are rejected with `ARTIFACT_WRITE_DENIED`.
- `discovery/repository-scanner.ts` — interface + M1 stub (M2 implements).
- `verification/runner.ts` — interface + M1 dry-run (M6 implements real).

## Usage

```ts
import { createWorkflowState, transition, validateProfile, evaluate } from '@agentic-sdlc-kit/core';

const state = createWorkflowState('RUN-001', 'feature');
const started = transition(state, 'start'); // → in_progress
```

### Autonomy policy engine

`decideOperation` (SPEC §12.2) is exported from the root and from a lightweight
subpath. Use the subpath when the engine is inlined into a standalone bundle,
such as an installed hook: it loads only the engine and the dependency-free
vocabulary in `@agentic-sdlc-kit/contracts/autonomy`, never zod.

```ts
import { decideOperation } from '@agentic-sdlc-kit/core/autonomy';
import type { AutonomyContext, AutonomyOperation } from '@agentic-sdlc-kit/contracts/autonomy';

const ctx: AutonomyContext = { strictness: 'enforced', ceiling: 'R4' };
const decision = decideOperation({ kind: 'push', evidenceFresh: true } satisfies AutonomyOperation, ctx);
```

Both imports are the same function; the decision logic lives only in
`src/autonomy/decide.ts`. To validate untrusted input first, use
`AutonomyOperationSchema` from the contracts root.

### Evidence verdict engine

`evaluateEvidenceChecks`, `overallEvidenceVerdict`, `worstEvidenceVerdict`,
`parseStrengthVerdict` and `evaluateStrengthFreshness` (CD-02, ENF-05) decide
whether recorded checks and test-strength runs are current. They are exported
from the root and from the lightweight `@agentic-sdlc-kit/core/evidence` subpath,
which loads only `src/evidence/` and the dependency-free vocabulary in
`@agentic-sdlc-kit/contracts/evidence`, never zod.

```ts
import { evaluateEvidenceChecks } from '@agentic-sdlc-kit/core/evidence';
import type {
  EvidenceCheckRecord,
  EvidenceFreshnessInput,
} from '@agentic-sdlc-kit/contracts/evidence';

const record: EvidenceCheckRecord<'build'> = {
  check: 'build',
  argv: ['npm', 'run', 'build'],
  exitCode: 0,
  fingerprint: 'sha256:current',
  ranAt: Date.now(),
  durationMs: 1000,
  source: 'run',
};
const input: EvidenceFreshnessInput<'build'> = {
  required: ['build'],
  latest: new Map([['build', record]]),
  currentFingerprint: 'sha256:current',
  nowMs: Date.now(),
  maxAgeMs: 30 * 60_000,
};
evaluateEvidenceChecks(input)[0]?.verdict; // 'PASS'
```

## Build

```bash
pnpm install
pnpm --filter @agentic-sdlc-kit/core build
pnpm --filter @agentic-sdlc-kit/core test
```
