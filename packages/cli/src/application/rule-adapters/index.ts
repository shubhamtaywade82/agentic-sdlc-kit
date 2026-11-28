// packages/cli/src/application/rule-adapters/index.ts
//
// The adapters the CLI registers for every constitution evaluation: core's import-boundary plus
// the process-backed ast-grep and linter adapters. Core evaluates; this module decides what can
// run in this environment.

import { builtinAdapters, type AdapterRegistry } from '@agentic-sdlc-kit/core';
import { astGrepAdapter } from './ast-grep.js';
import { linterAdapter } from './linter.js';

export function constitutionAdapters(): AdapterRegistry {
  const registry = new Map(builtinAdapters());
  registry.set(astGrepAdapter.kind, astGrepAdapter);
  registry.set(linterAdapter.kind, linterAdapter);
  return registry;
}
