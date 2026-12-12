import { describe, expect, it } from 'vitest';
import type { CodeIntelligenceToolCaller } from '@agentic-sdlc-kit/contracts';
import { RailsFlowExplorerProvider } from './rails-flow-provider.js';

const repository = '/repos/shop';
const revision = 'abc1234';

/** A caller that answers each rfe_* tool from a fixed table, and records the calls it received. */
function fakeCaller(
  answers: Record<string, unknown>,
): CodeIntelligenceToolCaller & { calls: Array<[string, Record<string, unknown>]> } {
  const calls: Array<[string, Record<string, unknown>]> = [];
  return {
    calls,
    async call<T>(tool: string, args: Record<string, unknown>): Promise<T> {
      calls.push([tool, args]);
      if (!(tool in answers)) throw new Error(`no answer for ${tool}`);
      return answers[tool] as T;
    },
  };
}

describe('RailsFlowExplorerProvider mapping of rfe_* payloads', () => {
  it('reports health from rfe_health, not from the repository listing', async () => {
    const caller = fakeCaller({
      rfe_health: {
        status: 'degraded',
        provider: { name: 'rails-ai-context', status: 'unreachable', error: 'ENOENT' },
        repositories: 1,
      },
    });
    expect(await new RailsFlowExplorerProvider({ caller }).health()).toEqual({
      ok: false,
      details: 'ENOENT',
    });
    expect(caller.calls.map(([tool]) => tool)).toEqual(['rfe_health']);
  });

  it('keeps the match reason and the analysis notice from a search', async () => {
    const caller = fakeCaller({
      rfe_search_feature: {
        repository,
        revision,
        notes: ['Static analysis only: rails-ai-context could not boot the application.'],
        matches: [
          {
            id: 'service:Billing',
            kind: 'service',
            label: 'Billing',
            file: 'app/services/billing.rb',
            matchedBy: 'label',
            metadata: {},
          },
        ],
      },
    });
    const result = await new RailsFlowExplorerProvider({ caller }).searchFeature(
      'repo-1',
      'billing',
      5,
    );
    expect(result.notes).toHaveLength(1);
    expect(result.matches).toEqual([
      {
        id: 'service:Billing',
        kind: 'service',
        label: 'Billing',
        file: 'app/services/billing.rb',
        matchedBy: 'label',
      },
    ]);
    expect(result.provenance).toMatchObject({
      repository,
      revision,
      sources: ['rails-flow-explorer'],
    });
    expect(caller.calls[0]).toEqual([
      'rfe_search_feature',
      { repoId: 'repo-1', query: 'billing', limit: 5 },
    ]);
  });

  it('keeps RFE confidence on an edge and treats an unknown value as inferred', async () => {
    const edge = (confidence: string) => ({
      id: 'e1',
      kind: 'calls',
      source: 'a',
      target: 'b',
      confidence,
    });
    const caller = fakeCaller({
      rfe_get_symbol: {
        repository,
        revision,
        node: { id: 'a', kind: 'service', label: 'A' },
        incoming: [edge('explicit')],
        outgoing: [edge('guessed')],
      },
    });
    const detail = await new RailsFlowExplorerProvider({ caller }).getSymbol('repo-1', 'q', 'a');
    expect(detail.incoming[0]?.confidence).toBe('explicit');
    expect(detail.outgoing[0]?.confidence).toBe('inferred');
  });

  it('carries the snapshot revision on a path and on an explained edge', async () => {
    const caller = fakeCaller({
      rfe_find_path: { repository, revision, path: ['a', 'b'] },
      rfe_explain_edge: {
        repository,
        revision,
        edge: { id: 'e1', kind: 'calls', source: 'a', target: 'b', confidence: 'explicit' },
        evidence: [
          {
            provider: 'rails-ai-context',
            kind: 'static_analysis',
            file: 'app/a.rb',
            description: 'calls b',
          },
        ],
      },
    });
    const provider = new RailsFlowExplorerProvider({ caller });
    expect((await provider.findPath('repo-1', 'q', 'a', 'b')).path).toEqual(['a', 'b']);
    const explained = await provider.explainEdge('repo-1', 'q', 'e1');
    expect(explained.evidence[0]).toEqual({
      provider: 'rails-ai-context',
      kind: 'static_analysis',
      file: 'app/a.rb',
      description: 'calls b',
    });
    expect(explained.provenance.revision).toBe(revision);
  });

  it('maps a symbol impact report, with inferred callers and data dependents', async () => {
    const caller = fakeCaller({
      rfe_impact_analysis: {
        repository,
        revision,
        focusNodeId: 'service:Billing',
        directCallers: [{ id: 'job:Sync', kind: 'job', label: 'Sync', file: 'app/jobs/sync.rb' }],
        transitiveCallers: [],
        dataDependents: [{ id: 'model:Invoice', kind: 'model', label: 'Invoice' }],
        relatedTests: [
          {
            id: 'test:spec/billing_spec.rb',
            kind: 'test',
            label: 'billing_spec',
            file: 'spec/billing_spec.rb',
          },
        ],
      },
    });
    const impact = await new RailsFlowExplorerProvider({ caller }).symbolImpact(
      'repo-1',
      'q',
      'service:Billing',
    );
    expect(impact.focusSymbolId).toBe('service:Billing');
    expect(impact.directCallers[0]).toMatchObject({ id: 'job:Sync', confidence: 'inferred' });
    expect(impact.dataDependencies[0]).toMatchObject({
      relation: 'data_dependency',
      confidence: 'inferred',
    });
    expect(impact.relatedTests[0]?.file).toBe('spec/billing_spec.rb');
    // An empty caller list is never presented as proof of no callers.
    expect(impact.unverifiedRisks.join(' ')).toMatch(/static analysis and may be incomplete/);
  });
  it('anchors a symbol impact to the symbol name, so the feature query cannot hide its callers', async () => {
    const caller = fakeCaller({
      rfe_impact_analysis: {
        repository,
        revision,
        focusNodeId: 'model:Expense',
        directCallers: [],
        transitiveCallers: [],
        relatedTests: [],
      },
    });
    await new RailsFlowExplorerProvider({ caller }).symbolImpact(
      'repo-1',
      'expense',
      'model:Expense',
    );
    expect(caller.calls[0]).toEqual([
      'rfe_impact_analysis',
      { repoId: 'repo-1', query: 'Expense', focusNodeId: 'model:Expense' },
    ]);
  });

  it('analyses each changed Rails class under its own name, and merges the answers', async () => {
    const answers: Record<string, unknown> = {
      Expense: {
        repository,
        revision,
        changedFiles: ['app/models/expense.rb'],
        matchedSymbols: [{ id: 'model:Expense', kind: 'model', label: 'Expense' }],
        directCallers: [
          {
            id: 'service:SettlementPaymentService',
            kind: 'service',
            label: 'SettlementPaymentService',
          },
        ],
        transitiveCallers: [],
        dataDependents: [],
        relatedTests: [],
        unverifiedNotes: ['dynamic dispatch'],
      },
      expense: {
        repository,
        revision,
        changedFiles: ['app/models/expense.rb'],
        matchedSymbols: [{ id: 'model:Expense', kind: 'model', label: 'Expense' }],
        directCallers: [],
        transitiveCallers: [],
        dataDependents: [],
        relatedTests: [
          {
            id: 'test:test/services/settlement_payment_service_test.rb',
            kind: 'test',
            label: 'settlement',
            file: 'test/services/settlement_payment_service_test.rb',
          },
        ],
        unverifiedNotes: ['dynamic dispatch'],
      },
    };
    const calls: string[] = [];
    const caller: CodeIntelligenceToolCaller = {
      async call<T>(tool: string, args: Record<string, unknown>): Promise<T> {
        calls.push(String(args.query));
        return answers[String(args.query)] as T;
      },
    };
    const analysis = await new RailsFlowExplorerProvider({ caller }).analyzeImpact(
      'repo-1',
      'expense',
      ['app/models/expense.rb'],
    );
    expect(calls.sort()).toEqual(['Expense', 'expense']);
    expect(analysis.invocationCallers.direct.map((c) => c.id)).toEqual([
      'service:SettlementPaymentService',
    ]);
    expect(analysis.relatedTests.map((t) => t.file)).toEqual([
      'test/services/settlement_payment_service_test.rb',
    ]);
    expect(analysis.unverifiedRisks.filter((r) => r === 'dynamic dispatch')).toHaveLength(1);
  });
});
