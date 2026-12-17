// packages/cli/src/commands/feature.ts
//
// `kit feature <feature-id> [action] [task-id] [--dry-run] [--json]`.
//
// Phase driver for the TDD feature workflow (ADR-0018). The agent writes
// tests and implementations between invocations; the kit verifies,
// records evidence, and blocks completion without a complete
// Red -> Green -> Refactor chain per task.
//
// `kit feature <id> run` is Mode 1 (kit-orchestrated, ADR-0019): the kit
// drives the SAME TDD state machine through a configured agent provider
// in an isolated git worktree. Providers are injected at construction
// (createFeatureCommand({ agentProviders })); since PR4 the shipped CLI
// registers claude-code by DEFAULT — and gates on its healthCheck: when
// the claude CLI is missing or misconfigured, `run` fails blocked
// (exit 3) with an honest message, never a silent manual-workflow
// fallback (ADR-0019 §1, ADR-0020 §4).
//
// This file is the public barrel. The implementation lives in ./feature/:
//   command (the command object), dispatch (routing), lifecycle (start,
//   status, recover, auto), tdd (red/green/refactor and strength), verify,
//   orchestrate (Mode 1), formats (text), help, output (refusals), types.

export { createFeatureCommand, featureCommand } from './feature/command.js';
export type { FeatureCommandOptions } from './feature/types.js';
