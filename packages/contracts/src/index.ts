// packages/contracts/src/index.ts
//
// Barrel for @agentic-sdlc-kit/contracts.
//
// Architectural invariant (ARCHITECTURE.md §6): this package imports
// nothing from sibling packages. Adding an import here from any other
// @agentic-sdlc-kit/* package is a Critical bug and fails the
// scripts/check-architecture.ts gate.

// M1 surface:
export * from './common/index.js';
export * from './project/index.js';
export * from './workflow/index.js';
export * from './dashboard/index.js';
export * from './agent-tools/index.js';
export * from './specification/index.js';
export * from './planning/index.js';
export * from './verification/index.js';
export * from './policy/index.js';

// M8 surface:
export * from './application/index.js';
export * from './product/index.js';
export * from './architecture/index.js';
export * from './scaffolding/index.js';

// M9 surface:
export * from './maintenance/index.js';

// M10–M11 shared security surface:
export * from './runtime-guard/index.js';
export * from './secret-guard/index.js';

// M12 routing surface:
export * from './routing/index.js';

// M13 observer surface:
export * from './observer/index.js';

// M14 stack packs + patterns surface:
export * from './stack-pack/index.js';

// Installed-pack lock (`.ai-kit/packs.lock.json`): pins each installed pack's digest.
export * from './packs/lock.js';
export * from './patterns/index.js';

// M15 installer surface:
export * from './installer/index.js';

// M19 evaluation surface:
export * from './evaluation/index.js';

// M27–M35 self-evolution surface:
export * from './learning/index.js';
export * from './evolution/index.js';

// M36 agent execution surface (ADR-0019, ADR-0020):
export * from './agent/index.js';

// ADR-0023 engineering constitution surface:
export * from './constitution/index.js';

// ADR-0023 §7 onboarding surface (kit onboard --dry-run):
export * from './onboard/index.js';

// Task-scoped project context (roadmap Phase 3):
export * from './context/index.js';

// Agent regression benchmark (roadmap Phase 5, #46):
export * from './benchmark/index.js';

// Per-run execution isolation (roadmap Phase 8, #49):
export * from './execution/index.js';

// Continuous improvement findings (deterministic scanners; no matched values):
export * from './improvement/index.js';

// Provider-neutral Code Intelligence contract (rails-flow-explorer and future analyzers):
export * from './code-intelligence/index.js';

// P2.2 global configuration surface ($XDG_CONFIG_HOME/agentic-sdlc-kit/config.yml):
export * from './config/index.js';

// First-class code review contracts:
export * from './review/index.js';

// Cross-repo control-plane contracts (ADR-0047; single fingerprint, CT-*):
export * from './control-plane/index.js';

// Ecosystem link snapshot (ecosystem-status/1): read-only facts about linked tools.
export * from './ecosystem/index.js';

// Work intake (ADR-0052): work kinds, maturity, verification profiles and the route.
export * from './work/index.js';

// Universal Engineering Orchestration: proposed work, evidence and outcome schemas.
export * from './universal-engineering-orchestration/index.js';

export * from './canonical/canonical.js';
export * from './canonical/sign.js';
export * from './canonical/keys.js';
