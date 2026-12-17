// PORT-11 (ADR-0042): the near-clone gate at plan validation. Task text
// vs the symbol index — warnings, never refusals; skipped honestly when
// no provider answers. The tests use a fake provider with a fixed
// symbol list so the comparisons are deterministic.

import { describe, expect, it } from 'vitest';
import { evaluateNearCloneGate, symbolTokens } from './near-clone-gate.js';
import type { CodeIntelligenceProvider, ImplementationPlan } from '@agentic-sdlc-kit/contracts';

function plan(descriptions: ReadonlyArray<string>): ImplementationPlan {
  return {
    featureId: 'FEATURE-001',
    tasks: descriptions.map((description, i) => ({
      id: `TASK-00${i + 1}`,
      description,
      acceptanceCriteria: ['the behavior works'],
      verification: { command: ['pnpm', 'exec', 'vitest', 'run', 'a.test.ts'], expectedStatus: 'passed' },
      dependencies: [],
      likelyFiles: ['src/a.ts'],
      estimatedScope: 's' as const,
      risk: 'low' as const,
    })),
    edges: [],
    verticalSlices: [],
  } as ImplementationPlan;
}

/** A provider whose index is exactly the symbols given; deterministic order. */
function fakeProvider(symbols: ReadonlyArray<{ label: string; kind: string; file?: string }>): CodeIntelligenceProvider {
  const matches = symbols.map((s, i) => ({
    id: `sym-${i}`,
    kind: s.kind,
    label: s.label,
    ...(s.file !== undefined ? { file: s.file } : {}),
  }));
  return {
    capabilities: async () => ({} as never),
    health: async () => ({ ok: true }),
    discoverProject: async () => ({ registeredId: 'repo-1', provenance: {} as never }),
    searchFeature: async () => ({ provenance: {} as never, notes: [], matches: matches.slice() }),
    getFeatureGraph: async () => ({} as never),
    getSymbol: async () => ({}) as never,
    getSource: async () => ({ file: 'x', startLine: 1, endLine: 2, content: '' }),
    findPath: async () => ({}) as never,
    analyzeImpact: async () => ({}) as never,
    symbolImpact: async () => ({}) as never,
    explainEdge: async () => ({}) as never,
    getTestTargets: async () => [],
    refreshIndex: async () => ({}) as never,
  } as unknown as CodeIntelligenceProvider;
}

describe('symbolTokens', () => {
  it('splits camelCase, snake_case and kebab-case labels', () => {
    expect([...symbolTokens('parseUserSession')]).toEqual(['parse', 'user', 'session']);
    expect([...symbolTokens('parse_user_session')]).toEqual(['parse', 'user', 'session']);
    expect([...symbolTokens('parse-user-session')]).toEqual(['parse', 'user', 'session']);
  });

  it('drops stop words and fragments', () => {
    expect([...symbolTokens('getTheList')]).toEqual(['list']);
  });
});

describe('evaluateNearCloneGate', () => {
  it('is skipped honestly when no provider is configured', async () => {
    const res = await evaluateNearCloneGate(plan(['do something']), null, 'repo-1');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.ran).toBe(false);
      expect(res.value.skippedReason).toContain('no code-intelligence provider');
      expect(res.value.findings).toEqual([]);
    }
  });

  it('is skipped when the provider is unhealthy', async () => {
    const provider = {
      ...fakeProvider([]),
      health: async () => ({ ok: false, details: 'index empty' }),
    } as unknown as CodeIntelligenceProvider;
    const res = await evaluateNearCloneGate(plan(['do something']), provider, 'repo-1');
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.ran).toBe(false);
  });

  it('flags a task whose text names an existing symbol outright (exact)', async () => {
    const provider = fakeProvider([{ label: 'parseUserSession', kind: 'method', file: 'src/sessions.ts' }]);
    const res = await evaluateNearCloneGate(
      plan(['add a parseUserSession helper for login']),
      provider,
      'repo-1',
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.ran).toBe(true);
    expect(res.value.findings.length).toBe(1);
    const f = res.value.findings[0]!;
    expect(f.match).toBe('exact');
    expect(f.symbol).toBe('parseUserSession');
    expect(f.message).toContain('Extend the existing symbol');
  });

  it('recognizes an exact symbol name written with separators', async () => {
    const provider = fakeProvider([{ label: 'parse_user_session', kind: 'method' }]);
    const res = await evaluateNearCloneGate(
      plan(['mention parse_user_session in the task']),
      provider,
      'repo-1',
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.findings[0]?.match).toBe('exact');
  });

  it('flags >= 2 shared distinctive tokens as a partial match', async () => {
    const provider = fakeProvider([{ label: 'SessionParser', kind: 'class' }]);
    const res = await evaluateNearCloneGate(
      plan(['write a session parser for the audit exports']),
      provider,
      'repo-1',
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.findings.length).toBe(1);
    const f = res.value.findings[0]!;
    expect(f.match).toBe('partial');
    expect([...f.sharedTokens]).toContain('session');
    expect([...f.sharedTokens]).toContain('parser');
    expect(f.message).toContain('a human decides');
  });

  it('one shared word is noise, not a finding', async () => {
    const provider = fakeProvider([{ label: 'AuditReport', kind: 'class' }]);
    const res = await evaluateNearCloneGate(plan(['audit the journal']), provider, 'repo-1');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.ran).toBe(true);
      expect(res.value.findings).toEqual([]);
    }
  });

  it('deduplicates per (task, symbol), keeping the strongest match', async () => {
    const provider = fakeProvider([
      { label: 'parseUserSession', kind: 'method' },
      { label: 'parseUserSession', kind: 'method' },
    ]);
    const res = await evaluateNearCloneGate(plan(['use parseUserSession']), provider, 'repo-1');
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.findings.length).toBe(1);
  });

  it('a plan with no text overlap passes cleanly', async () => {
    const provider = fakeProvider([{ label: 'parseUserSession', kind: 'method' }]);
    const res = await evaluateNearCloneGate(plan(['rename the widget labels']), provider, 'repo-1');
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.findings).toEqual([]);
  });
});
