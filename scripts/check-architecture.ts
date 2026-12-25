// scripts/check-architecture.ts
//
// Architecture invariant gate. Runs in CI after `pnpm install` and BEFORE
// `pnpm verify`. Fails the build if any invariant is violated.
//
// Invariants (ARCHITECTURE.md §6):
//   1. contracts imports nothing from sibling packages.
//   2. core imports only from contracts.
//   3. cli imports only from core and contracts, plus cockpit as an optional lazy import
//      (`kit cockpit`; the TUI stays out of the CLI's own dependencies).
//   4. testing imports only from contracts.
//   5. claude-code-adapter imports only from contracts.
//   6. No package imports from a sibling's dist/.
//   7. Only the external-mcp layer and the kit's MCP server import @modelcontextprotocol/*
//      (ADR-0029). The rule lives in sdk-boundary.ts and is checked over the whole repo.
//
// EXCEPTION (PR3, ADR-0019 §4): `*.test.ts` files may additionally import
// `@agentic-sdlc-kit/testing`. The runtime surface of every package keeps
// its discipline; tests may use the shared fixtures/validators — the
// canonical MockAgentProvider lives in testing and the CLI's orchestration
// integration tests (ADR-0019 §5, PR3 acceptance) drive the real command
// through it. Non-test files remain fully restricted.
//
// We enforce this by scanning each package's src/**/*.ts files (plus a
// plugin's hooks/, policies/, and tests/ dirs — ARCH-03: the "plugins
// MUST NOT import from cli or from each other" invariant was untested
// for a whole file class) for import statements and checking them
// against the per-package allow-list.
//
// Stubs and mods are registered too, with allow-lists reflecting what
// they import TODAY (nothing): the scaffold is not exempt from the
// gate, so drift (a future import of cli, or of a sibling plugin)
// fails CI instead of appearing once the stub gains code.
//
// Implementation lives in scripts/check-architecture/ (scan, strip, imports,
// package-check, sdk-check, types). This file holds the package registry and the
// entry: ROOT resolves from this file's own location, so it must not move.

import path from 'node:path';
import { checkPackage } from './check-architecture/package-check.js';
import { checkSdkBoundary } from './check-architecture/sdk-check.js';
import type { Pkg, Violation } from './check-architecture/types.js';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);

const PACKAGES: ReadonlyArray<Pkg> = [
  {
    name: 'contracts',
    dir: path.join(ROOT, 'packages/contracts'),
    allowedImports: [], // contracts imports nothing from siblings
  },
  {
    name: 'core',
    dir: path.join(ROOT, 'packages/core'),
    allowedImports: ['@agentic-sdlc-kit/contracts'],
  },
  {
    name: 'cli',
    dir: path.join(ROOT, 'packages/cli'),
    allowedImports: [
      '@agentic-sdlc-kit/contracts',
      '@agentic-sdlc-kit/core',
      '@agentic-sdlc-kit/cockpit',
      '@agentic-sdlc-kit/taskview-adapter',
    ],
  },
  {
    name: 'taskview-adapter',
    dir: path.join(ROOT, 'packages/taskview-adapter'),
    allowedImports: ['@agentic-sdlc-kit/contracts'],
  },
  {
    name: 'testing',
    dir: path.join(ROOT, 'packages/testing'),
    allowedImports: ['@agentic-sdlc-kit/contracts'],
  },
  {
    name: 'claude-code-adapter',
    dir: path.join(ROOT, 'packages/claude-code-adapter'),
    allowedImports: ['@agentic-sdlc-kit/contracts'],
  },
  {
    name: 'mod-sdk',
    dir: path.join(ROOT, 'packages/mod-sdk'),
    allowedImports: ['@agentic-sdlc-kit/contracts', '@agentic-sdlc-kit/core'],
  },
  // Plugins: each Mod imports from contracts, core (where applicable),
  // and mod-sdk. Plugins MUST NOT import from cli or from each other.
  {
    name: 'plugin-sdlc-guard',
    dir: path.join(ROOT, 'plugins/sdlc-guard'),
    allowedImports: [
      '@agentic-sdlc-kit/contracts',
      '@agentic-sdlc-kit/core',
      '@agentic-sdlc-kit/mod-sdk',
    ],
  },
  {
    name: 'plugin-secret-guard',
    dir: path.join(ROOT, 'plugins/secret-guard'),
    allowedImports: [
      '@agentic-sdlc-kit/contracts',
      '@agentic-sdlc-kit/core',
      '@agentic-sdlc-kit/mod-sdk',
    ],
  },
  {
    name: 'plugin-model-router',
    dir: path.join(ROOT, 'plugins/model-router'),
    allowedImports: ['@agentic-sdlc-kit/contracts', '@agentic-sdlc-kit/mod-sdk'],
  },
  {
    name: 'plugin-run-observer',
    dir: path.join(ROOT, 'plugins/run-observer'),
    allowedImports: ['@agentic-sdlc-kit/contracts', '@agentic-sdlc-kit/mod-sdk'],
  },
  {
    name: 'plugin-stop-gate',
    dir: path.join(ROOT, 'plugins/stop-gate'),
    allowedImports: ['@agentic-sdlc-kit/contracts', '@agentic-sdlc-kit/mod-sdk'],
  },
  {
    name: 'plugin-session-brief',
    dir: path.join(ROOT, 'plugins/session-brief'),
    allowedImports: ['@agentic-sdlc-kit/contracts', '@agentic-sdlc-kit/mod-sdk'],
  },
  {
    name: 'plugin-sdlc-dashboard',
    dir: path.join(ROOT, 'plugins/sdlc-dashboard'),
    allowedImports: ['@agentic-sdlc-kit/contracts', '@agentic-sdlc-kit/mod-sdk'],
  },
  // Stub packages (scaffold, not yet wired; cockpit below is the first
  // one wired): registered so drift is visible — they import nothing from siblings today, and the gate
  // keeps it that way until they are wired for real (ARCH-03).
  {
    name: 'cockpit',
    dir: path.join(ROOT, 'packages/cockpit'),
    allowedImports: ['@agentic-sdlc-kit/contracts'], // DashboardSnapshot type for the TUI
  },
  {
    name: 'external-mod-adapters',
    dir: path.join(ROOT, 'packages/external-mod-adapters'),
    allowedImports: [], // stub: no sibling imports yet
  },
  {
    name: 'preset-resolver',
    dir: path.join(ROOT, 'packages/preset-resolver'),
    allowedImports: [], // stub: no sibling imports yet
  },
  {
    name: 'sdlc-bridge',
    dir: path.join(ROOT, 'packages/sdlc-bridge'),
    allowedImports: ['@agentic-sdlc-kit/contracts'], // type-only scaffold import (declared in its header)
  },
  // Mods (marketplace scaffold): their src/ carries defineMod stand-ins
  // with no sibling imports yet; audit-visualizer carries only README +
  // hooks. Registered with empty allow-lists so the first real import
  // is a deliberate allow-list decision, not silent drift (ARCH-03).
  ...['architecture-guard', 'change-contract', 'evidence-gate', 'pr-readiness', 'regression-orchestrator', 'release-conductor', 'sdlc-controller', 'tdd-conductor']
    .map((mod) => ({
      name: `mod-${mod}`,
      dir: path.join(ROOT, 'mods', mod),
      allowedImports: [] as string[],
    })),
  {
    name: 'mod-audit-visualizer',
    dir: path.join(ROOT, 'mods/audit-visualizer'),
    allowedImports: [], // README + hooks only (tests removed in #231)
  },
];

async function main(): Promise<void> {
  let allViolations: Violation[] = [];
  for (const pkg of PACKAGES) {
    const v = await checkPackage(pkg, ROOT);
    allViolations = allViolations.concat(v);
  }
  allViolations = allViolations.concat(await checkSdkBoundary(ROOT));
  if (allViolations.length === 0) {
    console.log('check-architecture: OK — all invariants hold');
    return;
  }
  console.error(`check-architecture: ${allViolations.length} violation(s) found`);
  for (const v of allViolations) {
    console.error(`  [${v.pkg}] ${v.file}: ${v.importStatement}`);
    console.error(`    → ${v.reason}`);
  }
  process.exit(1);
}

main().catch((e) => {
  console.error('check-architecture: internal error', e);
  process.exit(2);
});
