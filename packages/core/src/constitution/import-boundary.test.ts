// packages/core/src/constitution/import-boundary.test.ts
//
// Unit and equivalence tests for the import-boundary adapter. The oracle in
// this file mirrors scripts/check-architecture.ts (per-file logic), so the
// adapter and the existing gate are compared on the same inputs.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EngineeringRuleSchema, type EngineeringRule, type RuleCheck } from '@agentic-sdlc-kit/contracts';
import { checkImportBoundary, extractImportSites } from './import-boundary.js';
import { globToRegExp } from './path-glob.js';

const SIBLING = '@agentic-sdlc-kit/';
const TEST_FILE_GLOBS = ['**/*.test.ts', '**/test-*.ts'];

// --- Oracle: scripts/check-architecture.ts per-file logic, verbatim semantics.
function oracleFlagged(content: string, allowed: readonly string[], isTest: boolean): string[] {
  const re = /(?:import|export)(?:\s+[^;]*?\s+from|\s*\(\s*)\s*["']([^"']+)["']/g;
  const flagged: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    const spec = m[1];
    if (spec === undefined || !spec.startsWith(SIBLING)) continue;
    if (spec.includes('/dist/') || spec.endsWith('/dist')) {
      flagged.push(spec);
      continue;
    }
    const sibling = spec.slice(SIBLING.length).split('/')[0];
    const ok = [...allowed, ...(isTest ? [`${SIBLING}testing`] : [])];
    if (!ok.includes(SIBLING + sibling)) flagged.push(spec);
  }
  return flagged;
}

// --- Adapter, configured the way the dogfood rules are generated.
function rule(allow: string[], deny: string[] = [`${SIBLING}**/dist`, `${SIBLING}**/dist/**`]): EngineeringRule {
  return EngineeringRuleSchema.parse({
    schemaVersion: 1,
    id: 'ARCH-CORE-001',
    title: 't',
    statement: 's',
    rationale: 'r',
    scope: { paths: ['packages/core/src/**/*.ts'] },
    status: 'active',
    mode: 'blocking',
    check: { kind: 'import-boundary', from: SIBLING, allow, deny },
    source: 'declared',
    confidence: 1,
    owner: 'architecture',
  });
}

function adapterFlagged(content: string, allow: string[], isTest: boolean): string[] {
  const r = rule(allow);
  const check = r.check as Extract<RuleCheck, { kind: 'import-boundary' }>;
  const effective = isTest ? { ...check, allow: [...allow, `${SIBLING}testing`] } : check;
  return checkImportBoundary(r, effective, [{ path: 'packages/core/src/x.ts', content }]).map((v) =>
    v.message.split(':')[0] ?? '',
  );
}

// Source fixtures live in fixtures/ (.json/.txt): check-architecture and the
// dogfood rules scan only .ts files, so these literals must not appear here.
const FIXTURES: ReadonlyArray<{ name: string; content: string; allow: string[]; isTest: boolean }> =
  JSON.parse(readFileSync(new URL('./fixtures/import-cases.json', import.meta.url), 'utf8'));

describe('equivalence with scripts/check-architecture.ts', () => {
  it.each(FIXTURES)('$name', ({ content, allow, isTest }) => {
    expect(adapterFlagged(content, allow, isTest)).toEqual(oracleFlagged(content, allow, isTest));
  });

  it('test-file classification matches the checker (.test.ts and test-*.ts only)', () => {
    const isTestByGlob = (p: string): boolean => TEST_FILE_GLOBS.some((g) => globToRegExp(g).test(p));
    expect(isTestByGlob('packages/core/src/a.test.ts')).toBe(true);
    expect(isTestByGlob('packages/core/src/test-utils.ts')).toBe(true);
    expect(isTestByGlob('packages/core/src/a.ts')).toBe(false);
    expect(isTestByGlob('packages/core/src/latest.ts')).toBe(false);
  });
});

describe('extractImportSites', () => {
  it('reports 1-based line numbers of each specifier', () => {
    const sites = extractImportSites(`import a from 'x';\n\nimport b from '${SIBLING}cli';`);
    expect(sites).toEqual([
      { specifier: 'x', line: 1 },
      { specifier: '@agentic-sdlc-kit/cli', line: 3 },
    ]);
  });
});

describe('checkImportBoundary', () => {
  it('reports the file, line, rule and a deterministic fingerprint', () => {
    const r = rule(['@agentic-sdlc-kit/contracts']);
    const check = r.check as Extract<RuleCheck, { kind: 'import-boundary' }>;
    const [v] = checkImportBoundary(r, check, [
      { path: 'packages/core/src/a.ts', content: `\nimport c from '${SIBLING}cli';` },
    ]);
    expect(v?.ruleId).toBe('ARCH-CORE-001');
    expect(v?.path).toBe('packages/core/src/a.ts');
    expect(v?.line).toBe(2);
    expect(v?.fingerprint).toMatch(/^[0-9a-f]{64}$/);
  });

  it('fingerprint survives line movement (identity is not the line number)', () => {
    const r = rule(['@agentic-sdlc-kit/contracts']);
    const check = r.check as Extract<RuleCheck, { kind: 'import-boundary' }>;
    const bad = `import c from '${SIBLING}cli';`;
    const [a] = checkImportBoundary(r, check, [{ path: 'a.ts', content: bad }]);
    const [b] = checkImportBoundary(r, check, [{ path: 'a.ts', content: `\n\n\n${bad}` }]);
    expect(a?.fingerprint).toBe(b?.fingerprint);
    expect(a?.line).not.toBe(b?.line);
  });
});
