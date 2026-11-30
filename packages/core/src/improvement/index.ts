// packages/core/src/improvement/index.ts
// Continuous improvement (ADR-0028). Deterministic, no model, no network.
//   project target: findings about the user's own repository (never sent upstream)
//   kit target:     sanitized feedback about the kit itself, submitted only by the user
export * from './validators.js';
export * from './detectors.js';
export * from './scan.js';
export * from './files.js';
export * from './repo-scan.js';
export * from './issue-key.js';
export * from './report.js';
export * from './config.js';
export * from './scrub.js';
export * from './kit-feedback.js';
export * from './kit-issue.js';
export * from './egress.js';
export * from './project-issue.js';
