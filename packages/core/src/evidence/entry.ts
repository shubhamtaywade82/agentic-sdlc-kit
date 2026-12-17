// packages/core/src/evidence/entry.ts
//
// @agentic-sdlc-kit/core/evidence — the lightweight entry point for the Kit's
// evidence verdict engine. Hosts that inline the engine into a standalone
// bundle (agentic-mods evidence-gate) import this subpath instead of the core
// root, so the bundle carries only the engine and the dependency-free contracts
// vocabulary. These are the same functions the core root exports; the rules
// live only in checks.ts and strength.ts.

export { evaluateEvidenceChecks, overallEvidenceVerdict, worstEvidenceVerdict } from './checks.js';
export { evaluateStrengthFreshness, parseStrengthVerdict } from './strength.js';
