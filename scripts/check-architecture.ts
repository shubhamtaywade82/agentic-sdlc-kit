// scripts/check-architecture.ts
//
// Architecture invariant gate. Runs in CI after `pnpm install` and BEFORE
// `pnpm verify`. Fails the build if any invariant is violated.
//
// Invariants (ARCHITECTURE.md §6):
//   1. contracts imports nothing from sibling packages.
//   2. core imports only from contracts.
//   3. cli imports only from core and contracts.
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

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { isSdkScannedFile, sdkImportViolations } from './sdk-boundary.js';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);

interface Pkg {
  name: string;
  dir: string;
  allowedImports: ReadonlyArray<string>;
}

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
    allowedImports: ['@agentic-sdlc-kit/contracts', '@agentic-sdlc-kit/core'],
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
  // Stub packages (scaffold, not yet wired): registered so drift is
  // visible — they import nothing from siblings today, and the gate
  // keeps it that way until they are wired for real (ARCH-03).
  {
    name: 'cockpit',
    dir: path.join(ROOT, 'packages/cockpit'),
    allowedImports: [], // stub: no sibling imports yet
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

const SIBLING_PREFIX = '@agentic-sdlc-kit/';

const isTsFile = (name: string): boolean => name.endsWith('.ts') || name.endsWith('.tsx');

async function listTsFiles(
  dir: string,
  accept: (name: string) => boolean = isTsFile,
  skip: ReadonlySet<string> = new Set(['node_modules', 'dist']),
): Promise<string[]> {
  const out: string[] = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    if (skip.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      out.push(...(await listTsFiles(full, accept, skip)));
    } else if (e.isFile() && accept(e.name)) {
      out.push(full);
    }
  }
  return out;
}

interface Violation {
  pkg: string;
  file: string;
  importStatement: string;
  reason: string;
}

/** Test-only files (PR3 exception): may import @agentic-sdlc-kit/testing. */
function isTestFile(file: string): boolean {
  const base = path.basename(file);
  return base.endsWith('.test.ts') || /^test-[a-z0-9-]*\.ts$/.test(base);
}

/**
 * Remove line comments and block comments without touching string
 * literals (a URL or a TODO quoting an import is not code). Conservative,
 * line-oriented: good enough for gating imports, not a JS parser.
 */
function stripComments(source: string): string {
  const out: string[] = [];
  let inBlock = false;
  for (const line of source.split('\n')) {
    let kept = '';
    let inString: '"' | "'" | '`' | null = null;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inString) {
        kept += ch;
        if (ch === inString && line[i - 1] !== '\\') inString = null;
        continue;
      }
      if (inBlock) {
        if (line[i] === '*' && line[i + 1] === '/') {
          inBlock = false;
          i++; // consume the '/'
        }
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        inString = ch;
        kept += ch;
        continue;
      }
      if (ch === '/' && line[i + 1] === '/') break; // rest of line is a comment
      if (ch === '/' && line[i + 1] === '*') {
        inBlock = true;
        i++; // consume the '*'
        continue;
      }
      kept += ch;
    }
    out.push(kept);
  }
  return out.join('\n');
}

async function checkPackage(pkg: Pkg): Promise<Violation[]> {
  // Plugins use hooks/, policies/, and tests/ instead of src/. Scan
  // whichever exists. tests/ joins the scan (ARCH-03): the sibling-import
  // invariant must hold for test files too — the testing-exception above
  // still applies, via isTestFile.
  const candidateDirs = ['src', 'hooks', 'policies', 'tests'].map((d) => path.join(pkg.dir, d));
  const violations: Violation[] = [];
  let files: string[] = [];
  let foundAny = false;
  for (const dir of candidateDirs) {
    try {
      const list = await listTsFiles(dir);
      if (list.length > 0) {
        files = files.concat(list);
        foundAny = true;
      }
    } catch {
      // dir doesn't exist; skip
    }
  }
  if (!foundAny) {
    return [
      {
        pkg: pkg.name,
        file: pkg.dir,
        importStatement: '',
        reason: 'no src/, hooks/, policies/, or tests/ TypeScript files found',
      },
    ];
  }
  for (const file of files) {
    const raw = await fs.readFile(file, 'utf8');
    // Strip // and /* */ comments before matching: a TODO that sketches a
    // future import ("replace with `import … from '@agentic-sdlc-kit/mod-sdk'`")
    // is not an import. Only real statements gate.
    const content = stripComments(raw);
    // Match import statements. Handles:
    //   import ... from "..."
    //   a dynamic import with a quoted specifier (dynamic)
    //   export ... from "..."
    const importRegex = /(?:import|export)(?:\s+[^;]*?\s+from|\s*\(\s*)\s*["']([^"']+)["']/g;
    let m: RegExpExecArray | null;
    while ((m = importRegex.exec(content)) !== null) {
      const specifier = m[1];
      if (specifier === undefined) continue;
      // Only check @agentic-sdlc-kit/* imports; relative and external imports are fine.
      if (!specifier.startsWith(SIBLING_PREFIX)) continue;
      // Reject dist/ imports outright.
      if (specifier.includes('/dist/') || specifier.endsWith('/dist')) {
        violations.push({
          pkg: pkg.name,
          file: path.relative(ROOT, file),
          importStatement: specifier,
          reason: "imports from a sibling's dist/ (forbidden)",
        });
        continue;
      }
      // Extract the package name: @agentic-sdlc-kit/<name>[/...]
      const sibling = specifier.slice(SIBLING_PREFIX.length).split('/')[0];
      if (sibling === undefined) continue;
      const allowed = [...pkg.allowedImports];
      if (isTestFile(file)) allowed.push(`${SIBLING_PREFIX}testing`);
      if (!allowed.includes(SIBLING_PREFIX + sibling)) {
        violations.push({
          pkg: pkg.name,
          file: path.relative(ROOT, file),
          importStatement: specifier,
          reason: `package ${sibling} not in allow-list for ${pkg.name} (allowed: ${
            allowed.map((s) => s.slice(SIBLING_PREFIX.length)).join(', ') || 'none'
          })`,
        });
      }
    }
  }
  return violations;
}

/**
 * The boundary is walked from the repo root, so a module file anywhere is scanned and a new
 * top-level directory cannot escape the gate. Build outputs (node_modules, dist), the git
 * directory, and .github are skipped by name; none of them is first-party source. No
 * per-directory list is maintained, so there is no list to drift out of the tree it claims
 * to cover. .github is skipped because its only module files are the vendored ci-agent
 * action (SEC-01): a verbatim copy of upstream code pinned to a SHA and guarded byte-for-byte
 * by .github/actions/ci-agent/MANIFEST.json, whose file list is closed — anything added
 * there fails the manifest check in scripts/workflow-permissions.test.ts. That hash gate,
 * not the import-boundary scan, is the integrity authority for vendored code.
 */
const SDK_ROOT_SKIP = new Set(['node_modules', 'dist', '.git', '.github']);

async function checkSdkBoundary(): Promise<Violation[]> {
  const violations: Violation[] = [];
  for (const file of await listTsFiles(ROOT, isSdkScannedFile, SDK_ROOT_SKIP)) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    const source = await fs.readFile(file, 'utf8');
    for (const finding of sdkImportViolations(rel, source)) {
      violations.push({
        pkg: 'mcp-sdk',
        file: rel,
        importStatement: finding.specifier,
        reason: finding.reason,
      });
    }
  }
  return violations;
}

async function main(): Promise<void> {
  let allViolations: Violation[] = [];
  for (const pkg of PACKAGES) {
    const v = await checkPackage(pkg);
    allViolations = allViolations.concat(v);
  }
  allViolations = allViolations.concat(await checkSdkBoundary());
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
