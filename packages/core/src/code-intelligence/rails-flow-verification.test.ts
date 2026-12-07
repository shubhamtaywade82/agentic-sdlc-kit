import { describe, expect, it } from 'vitest';
import { SymbolImpactSchema, TypedImpactAnalysisSchema } from '@agentic-sdlc-kit/contracts';
import type { CodeIntelligenceToolCaller } from '@agentic-sdlc-kit/contracts';
import { RailsFlowExplorerProvider } from './rails-flow-provider.js';

const repository = '/repos/shop';
const revision = 'abc1234';
const LIMITATION = 'This is static source analysis, not a runtime trace.';

/** A caller that answers each rfe_* tool from a fixed table. Repeated tool names take the next answer in order. */
function fakeCaller(answers: Record<string, unknown[]>): CodeIntelligenceToolCaller {
  const next = new Map<string, number>();
  return {
    async call<T>(tool: string): Promise<T> {
      const list = answers[tool];
      if (!list) throw new Error(`no answer for ${tool}`);
      const index = next.get(tool) ?? 0;
      next.set(tool, index + 1);
      return list[Math.min(index, list.length - 1)] as T;
    },
  };
}

const verifiedReport = {
  repository,
  revision,
  focusNodeId: 'model:User',
  changedFiles: ['app/models/user.rb'],
  matchedSymbols: [],
  unverifiedNotes: [],
  directCallers: [
    {
      id: 'source-reference:app/models/user.rb',
      kind: 'file',
      label: 'app/models/user.rb',
      file: 'app/models/user.rb',
      verification: 'confirmed',
      relation: 'association_class_name',
      lines: [2],
    },
    { id: 'service:Messages', kind: 'service', label: 'Messages', file: 'app/services/messages.rb', verification: 'unverified' },
  ],
  transitiveCallers: [],
  relatedTests: [],
  textualReferences: [{ id: 'file:README.md', kind: 'file', label: 'README.md', file: 'README.md' }],
  verification: { status: 'ok', confirmed: 1, unverified: 1, addedFromSource: 1, limitations: [LIMITATION] },
};

describe('RailsFlowExplorerProvider carries caller verification from RFE', () => {
  it('marks a source-confirmed caller explicit with its relation and lines, and an unverified one inferred', async () => {
    const caller = fakeCaller({ rfe_impact_analysis: [verifiedReport] });
    const impact = await new RailsFlowExplorerProvider({ caller }).symbolImpact('repo-1', 'q', 'model:User');
    expect(impact.directCallers[0]).toMatchObject({
      id: 'source-reference:app/models/user.rb',
      verification: 'confirmed',
      relation: 'association_class_name',
      lines: [2],
      confidence: 'explicit',
    });
    expect(impact.directCallers[1]).toMatchObject({ verification: 'unverified', confidence: 'inferred' });
    expect(SymbolImpactSchema.parse(impact).callerVerification).toMatchObject({ confirmed: 1, unverified: 1, addedFromSource: 1 });
  });

  it('keeps non-Ruby matches as textual references and states the limitations as unverified risks', async () => {
    const caller = fakeCaller({ rfe_impact_analysis: [verifiedReport] });
    const impact = await new RailsFlowExplorerProvider({ caller }).symbolImpact('repo-1', 'q', 'model:User');
    expect(impact.textualReferences?.map((n) => n.file)).toEqual(['README.md']);
    expect(impact.unverifiedRisks).toContain(LIMITATION);
  });

  it('keeps the strongest verdict when a caller is reported for several queries', async () => {
    const unverifiedFirst = {
      ...verifiedReport,
      directCallers: [{ id: 'service:Ledger', kind: 'service', label: 'Ledger', file: 'app/services/ledger.rb', verification: 'unverified' }],
      textualReferences: [],
      verification: { status: 'ok', confirmed: 0, unverified: 1, addedFromSource: 0, limitations: [LIMITATION] },
    };
    const confirmedLater = {
      ...unverifiedFirst,
      directCallers: [{ id: 'service:Ledger', kind: 'service', label: 'Ledger', file: 'app/services/ledger.rb', verification: 'confirmed', relation: 'code', lines: [9] }],
      verification: { status: 'ok', confirmed: 1, unverified: 0, addedFromSource: 0, limitations: [LIMITATION] },
    };
    const caller = fakeCaller({ rfe_get_changed_impact: [unverifiedFirst, confirmedLater] });
    const analysis = await new RailsFlowExplorerProvider({ caller }).analyzeImpact('repo-1', 'q', [
      'app/services/ledger.rb',
      'app/models/ledger.rb',
    ]);
    const ledger = analysis.invocationCallers.direct.filter((c) => c.id === 'service:Ledger');
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ verification: 'confirmed', relation: 'code', lines: [9], confidence: 'explicit' });
    expect(analysis.callerVerification).toMatchObject({ confirmed: 1, unverified: 0 });
  });

  it('maps an older RFE payload without verification exactly as before', async () => {
    const legacy = {
      repository,
      revision,
      focusNodeId: 'service:Billing',
      directCallers: [{ id: 'job:Sync', kind: 'job', label: 'Sync', file: 'app/jobs/sync.rb' }],
      transitiveCallers: [],
      relatedTests: [],
    };
    const caller = fakeCaller({ rfe_impact_analysis: [legacy] });
    const impact = await new RailsFlowExplorerProvider({ caller }).symbolImpact('repo-1', 'q', 'service:Billing');
    expect(impact.directCallers[0]).toMatchObject({ id: 'job:Sync', confidence: 'inferred' });
    expect(impact.directCallers[0]).not.toHaveProperty('verification');
    expect(impact.callerVerification).toBeUndefined();
    expect(impact.textualReferences).toBeUndefined();
  });

  it('accepts the new fields in both impact schemas and rejects an unknown verdict', () => {
    const caller = fakeCaller({ rfe_impact_analysis: [verifiedReport] });
    return new RailsFlowExplorerProvider({ caller }).symbolImpact('repo-1', 'q', 'model:User').then((impact) => {
      expect(() => SymbolImpactSchema.parse(impact)).not.toThrow();
      const bad = { ...impact, directCallers: [{ ...impact.directCallers[0], verification: 'maybe' }] };
      expect(() => SymbolImpactSchema.parse(bad)).toThrow();
      expect(TypedImpactAnalysisSchema.shape.callerVerification).toBeDefined();
    });
  });
});
