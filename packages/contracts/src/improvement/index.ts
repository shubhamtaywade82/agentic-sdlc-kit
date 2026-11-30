// packages/contracts/src/improvement/index.ts
// Continuous-improvement contracts (ADR-0028).
//   finding       deterministic findings for the "project" target (never sent upstream)
//   issue         findings grouped by rule and path: one group, one project issue
//   kit-feedback  allowlisted records about the kit itself (the "kit" target)
//   config        .ai-kit/improvement.yml
//   review        focused AI review requests, served by ci-agent's gated workflow
export * from './finding.js';
export * from './issue.js';
export * from './kit-feedback.js';
export * from './config.js';
export * from './review.js';
