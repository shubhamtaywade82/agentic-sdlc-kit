// packages/cli/src/commands/code-intelligence.ts
//
// `kit codeintel setup` and `kit codeintel doctor`: connect a repository to the code-intelligence
// provider contributed by a stack pack (ADR-0045). Everything the command does is driven by pack
// data — the provider and server ids, the recommended profile policy, the health call — so this
// file names no technology: a second stack ships a pack manifest, and this command serves it
// unchanged. The server is installed once per user (`kit mcp install <serverId>`), so setup writes
// only the project's selection of the provider. Doctor ends with a real call through the broker,
// so it proves the chain works instead of inferring it from configuration.
//
// Successor of the stack-specific command this file replaced (removed in the same commit):
// auto-detection replaces the command's technology prefix; the stack pack that detects the
// repository names the provider, so the command no longer does.
//
// This file is the public barrel. The implementation lives in ./code-intelligence/:
//   shared (types, USAGE, fail), contributions (selection), project-file (writes project.yml),
//   health (grant check and health judgement), doctor, actions (list, setup), command (dispatch).

export { codeIntelCommand } from './code-intelligence/command.js';
export { contributingPacks } from './code-intelligence/contributions.js';
export { healthFromEnvelope } from './code-intelligence/health.js';
export type { ContributingPack } from './code-intelligence/shared.js';
