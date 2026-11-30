// packages/contracts/src/improvement/index.ts
// Continuous-improvement contracts (ADR-0028).
//   finding       deterministic findings for the "project" target (never sent upstream)
//   kit-feedback  allowlisted records about the kit itself (the "kit" target)
//   config        .ai-kit/improvement.yml
export * from './finding.js';
export * from './kit-feedback.js';
export * from './config.js';
