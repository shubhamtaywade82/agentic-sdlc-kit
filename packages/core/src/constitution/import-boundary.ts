// packages/core/src/constitution/import-boundary.ts
//
// Built-in adapter for `check.kind: import-boundary` (ADR-0023 §5).
//
// Semantics (documented in the rule schema and ADR-0023):
//   - `from` is an import-specifier namespace, e.g. "@agentic-sdlc-kit/".
//     Only specifiers under that namespace are governed by `allow`.
//   - `allow` lists permitted namespace packages. An entry permits itself and
//     its subpaths ("@x/contracts" permits "@x/contracts/src/a").
//   - `deny` is a list of globs over any specifier. A match is a violation
//     even when `allow` would permit it (used for sibling dist/ imports).
//
// The import-site regex and namespace rule mirror scripts/check-architecture.ts
// so the two gates reach the same findings; the equivalence test pins this.

import type { EngineeringRule, RuleCheck, RuleViolation } from '@agentic-sdlc-kit/contracts';
import { computeFingerprint } from './fingerprint.js';
import { globToRegExp } from './path-glob.js';

type ImportBoundaryCheck = Extract<RuleCheck, { kind: 'import-boundary' }>;

export interface SourceFile {
  readonly path: string;
  readonly content: string;
}

export interface ImportSite {
  readonly specifier: string;
  readonly line: number;
}

// Identical to scripts/check-architecture.ts: static import/export-from,
// dynamic import(), and export-from. Multi-line clauses are matched.
const IMPORT_PATTERN = /(?:import|export)(?:\s+[^;]*?\s+from|\s*\(\s*)\s*["']([^"']+)["']/g;

export function extractImportSites(content: string): ImportSite[] {
  const sites: ImportSite[] = [];
  const pattern = new RegExp(IMPORT_PATTERN.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content)) !== null) {
    const specifier = match[1];
    if (specifier === undefined) continue;
    const line = content.slice(0, match.index).split('\n').length;
    sites.push({ specifier, line });
  }
  return sites;
}

function isAllowed(specifier: string, allow: readonly string[]): boolean {
  return allow.some((entry) => specifier === entry || specifier.startsWith(`${entry}/`));
}

function denialReason(specifier: string, check: ImportBoundaryCheck): string | null {
  if (check.deny.some((glob) => globToRegExp(glob).test(specifier))) return 'denied import';
  if (!specifier.startsWith(check.from)) return null;
  if (isAllowed(specifier, check.allow)) return null;
  const allowed = check.allow.join(', ') || 'none';
  return `not in allow-list (allowed: ${allowed})`;
}

function violationsForFile(
  rule: EngineeringRule,
  check: ImportBoundaryCheck,
  file: SourceFile,
): RuleViolation[] {
  const out: RuleViolation[] = [];
  for (const site of extractImportSites(file.content)) {
    const reason = denialReason(site.specifier, check);
    if (reason === null) continue;
    out.push({
      ruleId: rule.id,
      path: file.path,
      line: site.line,
      fingerprint: computeFingerprint(rule.id, file.path, `import ${site.specifier}`),
      message: `${site.specifier}: ${reason}`,
    });
  }
  return out;
}

/** Pure: callers supply file contents. Returns violations in source order. */
export function checkImportBoundary(
  rule: EngineeringRule,
  check: ImportBoundaryCheck,
  files: readonly SourceFile[],
): RuleViolation[] {
  return files.flatMap((file) => violationsForFile(rule, check, file));
}
