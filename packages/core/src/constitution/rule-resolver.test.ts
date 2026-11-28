// packages/core/src/constitution/rule-resolver.test.ts
//
// Offline tests for file-scope rule resolution (ADR-0023 M1).

import { describe, expect, it } from 'vitest';
import { EngineeringRuleSchema, type EngineeringRule } from '@agentic-sdlc-kit/contracts';
import { resolveRules } from './rule-resolver.js';

function rule(overrides: Record<string, unknown> = {}): EngineeringRule {
  return EngineeringRuleSchema.parse({
    schemaVersion: 1,
    id: 'ARCH-CORE-001',
    title: 't',
    statement: 's',
    rationale: 'r',
    scope: { paths: ['packages/core/src/**'] },
    status: 'active',
    mode: 'blocking',
    check: { kind: 'import-boundary', from: 'packages/core', allow: ['@agentic-sdlc-kit/contracts'] },
    source: 'human',
    confidence: 1,
    owner: 'architecture',
    ...overrides,
  });
}

const ids = (res: ReturnType<typeof resolveRules>): string[] | null =>
  res.ok ? res.value.map((r) => r.rule.id) : null;

describe('resolveRules: file scope', () => {
  it('returns a rule with the changed files it matched', () => {
    const res = resolveRules([rule()], {
      files: ['packages/core/src/a.ts', 'packages/cli/src/b.ts'],
      stacks: [],
    });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value[0]?.matchedFiles).toEqual(['packages/core/src/a.ts']);
  });

  it('omits a rule when no changed file is in scope', () => {
    const res = resolveRules([rule()], { files: ['packages/cli/src/b.ts'], stacks: [] });
    expect(ids(res)).toEqual([]);
  });

  it('exclude takes precedence over paths', () => {
    const r = rule({ scope: { paths: ['packages/core/src/**'], exclude: ['**/*.test.ts'] } });
    expect(ids(resolveRules([r], { files: ['packages/core/src/a.test.ts'], stacks: [] }))).toEqual([]);
    expect(ids(resolveRules([r], { files: ['packages/core/src/a.ts'], stacks: [] }))).toEqual([
      'ARCH-CORE-001',
    ]);
  });

  it('matches only the non-excluded files in matchedFiles', () => {
    const r = rule({ scope: { paths: ['src/**'], exclude: ['src/gen/**'] } });
    const res = resolveRules([r], { files: ['src/a.ts', 'src/gen/b.ts'], stacks: [] });
    expect(res.ok && res.value[0]?.matchedFiles).toEqual(['src/a.ts']);
  });

  it('never returns mode off rules', () => {
    const r = rule({ mode: 'off' });
    expect(ids(resolveRules([r], { files: ['packages/core/src/a.ts'], stacks: [] }))).toEqual([]);
  });

  it('returns rules sorted by id regardless of input order', () => {
    const a = rule({ id: 'ZZ-OTHER-001', scope: { paths: ['x/**'] } });
    const b = rule({ id: 'ARCH-CORE-001' });
    const res = resolveRules([a, b], { files: ['x/1.ts', 'packages/core/src/a.ts'], stacks: [] });
    expect(ids(res)).toEqual(['ARCH-CORE-001', 'ZZ-OTHER-001']);
  });

  it('deduplicates and sorts changed files for deterministic output', () => {
    const r = rule({ scope: { paths: ['src/**'] } });
    const res = resolveRules([r], { files: ['src/b.ts', './src/a.ts', 'src/b.ts'], stacks: [] });
    expect(res.ok && res.value[0]?.matchedFiles).toEqual(['src/a.ts', 'src/b.ts']);
  });

  it('returns nothing for an empty changed-file set', () => {
    expect(ids(resolveRules([rule()], { files: [], stacks: [] }))).toEqual([]);
  });
});

describe('resolveRules: stacks', () => {
  const railsOnly = rule({ id: 'RAILS-SERVICE-001', scope: { stacks: ['ruby-rails'], paths: ['app/**'] } });

  it('applies a stack-restricted rule when the stack is present', () => {
    const res = resolveRules([railsOnly], { files: ['app/x.rb'], stacks: ['ruby-rails', 'node'] });
    expect(ids(res)).toEqual(['RAILS-SERVICE-001']);
  });

  it('skips a stack-restricted rule when the stack is absent', () => {
    expect(ids(resolveRules([railsOnly], { files: ['app/x.rb'], stacks: ['node'] }))).toEqual([]);
  });

  it('treats an empty stack set as inapplicable for stack-restricted rules', () => {
    expect(ids(resolveRules([railsOnly], { files: ['app/x.rb'], stacks: [] }))).toEqual([]);
  });

  it('applies unrestricted rules regardless of stack', () => {
    const open = rule({ scope: { paths: ['app/**'] } });
    expect(ids(resolveRules([open], { files: ['app/x.rb'], stacks: [] }))).toEqual(['ARCH-CORE-001']);
  });
});

describe('resolveRules: fail closed on unsafe input', () => {
  it('rejects an unsafe changed-file path rather than ignoring it', () => {
    const res = resolveRules([rule()], { files: ['../etc/passwd'], stacks: [] });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.details?.file).toBe('../etc/passwd');
  });

  it('rejects an absolute changed-file path', () => {
    expect(resolveRules([rule()], { files: ['/etc/passwd'], stacks: [] }).ok).toBe(false);
  });

  it('rejects a rule whose scope escapes the repository, naming the rule', () => {
    const bad = rule({ id: 'SEC-ESC-001', scope: { paths: ['../outside/**'] } });
    const res = resolveRules([bad], { files: ['a.ts'], stacks: [] });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.details?.id).toBe('SEC-ESC-001');
  });

  it('rejects an absolute exclude pattern', () => {
    const bad = rule({ scope: { paths: ['src/**'], exclude: ['/abs/**'] } });
    expect(resolveRules([bad], { files: ['src/a.ts'], stacks: [] }).ok).toBe(false);
  });
});
