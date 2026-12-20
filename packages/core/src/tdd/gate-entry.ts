// packages/core/src/tdd/gate-entry.ts
//
// @agentic-sdlc-kit/core/tdd-gate — the lightweight entry point for the host
// TDD write gate (ADR-0051). Hosts that inline the gate into a standalone
// bundle (agentic-mods tdd-conductor) import this subpath instead of the core
// root, so the bundle carries only the gate and the dependency-free contracts
// vocabulary. These are the same functions the core root exports; the rules
// live only in host-gate.ts.

export {
  isTestPath,
  nextTddGatePhase,
  productionWriteAllowed,
  tddWriteVerdict,
} from './host-gate.js';
