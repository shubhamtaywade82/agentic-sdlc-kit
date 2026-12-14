// scripts/check-architecture/imports.ts
// Import-statement matching and the per-package allow-list decision.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { isTestFile } from './scan.js';
import { stripComments } from './strip.js';
import type { Pkg, Violation } from './types.js';

const SIBLING_PREFIX = '@agentic-sdlc-kit/';

/**
 * Module specifiers of static imports, `export ... from`, and quoted dynamic imports, in
 * source order. A fresh regex per call: the `g` flag carries lastIndex.
 */
export function importSpecifiers(content: string): string[] {
  //   import ... from "..."
  //   a dynamic import with a quoted specifier (dynamic)
  //   export ... from "..."
  const importRegex = /(?:import|export)(?:\s+[^;]*?\s+from|\s*\(\s*)\s*["']([^"']+)["']/g;
  const specifiers: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = importRegex.exec(content)) !== null) {
    const specifier = m[1];
    if (specifier !== undefined) specifiers.push(specifier);
  }
  return specifiers;
}

/**
 * The violation for one import specifier, or undefined when it is allowed. Relative and external
 * specifiers are never checked. A sibling's dist/ is always refused.
 */
export function specifierViolation(
  pkg: Pkg,
  file: string,
  specifier: string,
  root: string,
): Violation | undefined {
  // Only check @agentic-sdlc-kit/* imports; relative and external imports are fine.
  if (!specifier.startsWith(SIBLING_PREFIX)) return undefined;
  const rel = path.relative(root, file);
  // Reject dist/ imports outright.
  if (specifier.includes('/dist/') || specifier.endsWith('/dist')) {
    return {
      pkg: pkg.name,
      file: rel,
      importStatement: specifier,
      reason: "imports from a sibling's dist/ (forbidden)",
    };
  }
  // Extract the package name: @agentic-sdlc-kit/<name>[/...]
  const sibling = specifier.slice(SIBLING_PREFIX.length).split('/')[0];
  if (sibling === undefined) return undefined;
  const allowed = [...pkg.allowedImports];
  if (isTestFile(file)) allowed.push(`${SIBLING_PREFIX}testing`);
  if (allowed.includes(SIBLING_PREFIX + sibling)) return undefined;
  return {
    pkg: pkg.name,
    file: rel,
    importStatement: specifier,
    reason: `package ${sibling} not in allow-list for ${pkg.name} (allowed: ${
      allowed.map((s) => s.slice(SIBLING_PREFIX.length)).join(', ') || 'none'
    })`,
  };
}

/** Every import violation in one source file, in source order. */
export async function fileImportViolations(
  pkg: Pkg,
  file: string,
  root: string,
): Promise<Violation[]> {
  const raw = await fs.readFile(file, 'utf8');
  // Strip // and /* */ comments before matching: a TODO that sketches a
  // future import ("replace with `import … from '@agentic-sdlc-kit/mod-sdk'`")
  // is not an import. Only real statements gate.
  const content = stripComments(raw);
  const out: Violation[] = [];
  for (const specifier of importSpecifiers(content)) {
    const violation = specifierViolation(pkg, file, specifier, root);
    if (violation !== undefined) out.push(violation);
  }
  return out;
}
