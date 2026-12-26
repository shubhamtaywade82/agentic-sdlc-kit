// packages/core/src/index.ts
//
// Barrel for @agentic-sdlc-kit/core.
//
// Architectural invariant (ARCHITECTURE.md §6):
//   - core imports ONLY from @agentic-sdlc-kit/contracts.
//   - core MUST NOT import any host runtime SDK (Claude Code, etc.).
//   - core MUST NOT import from claude-code-adapter or any future adapter.
//
// Adding an import here from any other @agentic-sdlc-kit/* package besides
// contracts is a Critical bug and fails scripts/check-architecture.ts.

export * from './workflows/index.js';
export * from './locking/directory-lock.js';
export * from './config/index.js';
export * from './host-instructions/index.js';
export * from './project-profile/index.js';
export * from './policy/index.js';
// SPEC §12.2 autonomy policy engine: the Kit's authoritative decision for host
// operations. Only the entry point is public; the rule internals stay private,
// and the operation/context/decision types come from @agentic-sdlc-kit/contracts.
export { decideOperation } from './autonomy/decide.js';
// CD-02/ENF-05 evidence verdict engine: freshness, rollup and strength reading
// for hosts. The lightweight ./evidence entry exports the same functions.
export * from './evidence/index.js';
export * from './artifacts/index.js';
export * from './discovery/index.js';
export * from './specification/index.js';
export * from './planning/index.js';
export * from './tdd/index.js';
export * from './stacks/index.js';
export * from './packs/index.js';
export * from './learning/index.js';
export * from './verification/index.js';
export * from './review/index.js';
export * from './readiness/index.js';
export * from './acceptance-contracts/index.js';
export * from './recovery/index.js';
export * from './scaffolding/index.js';
export * from './secret-guard/index.js';
export * from './elicitation/index.js';
export * from './constitution/index.js';
export * from './onboard/index.js';
export * from './context/index.js';
export * from './text/escape-controls.js';
export * from './bench/index.js';
export * from './measured-routing/index.js';
export * from './execution/index.js';
export * from './knowledge/export.js';
export * from './knowledge/bundle.js';
export * from './knowledge/namespace-store.js';

// Continuous improvement, Phase 1 (deterministic findings). Namespaced to avoid name clashes.
export * as improvement from './improvement/index.js';
export * from './dashboard/run-snapshot.js';
export * from './dashboard/review-snapshot.js';

// Work intake (ADR-0052): classify a request, choose its recipe and capabilities.
export * from './work/index.js';
export * from './approval/index.js';
export { allKnownCapabilities, availableCapabilities } from './work/capability-registry.js';
