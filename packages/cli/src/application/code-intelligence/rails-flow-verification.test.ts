import { describe, expect, it } from 'vitest';
import { SymbolImpactSchema, TypedImpactAnalysisSchema } from '@agentic-sdlc-kit/contracts';
import type { CodeIntelligenceToolCaller } from '@agentic-sdlc-kit/contracts';
import { RailsFlowExplorerProvider } from './rails-flow-provider.js';
import { RfeContractError, dedupeCallers } from './rails-flow-mapping.js';

const repository = '/repos/shop';
const revision = 'abc1234';
const LIMITATION = 'This is static source analysis, not a runtime trace.';

/** A caller that answers each rfe_* tool in order. A call beyond the answers given is an error, never a reused answer. */
function fakeCaller(answers: Record<string, unknown[]>): CodeIntelligenceToolCaller {
  const next = new Map<string, number>();
  return {
    async call<T>(tool: string): Promise<T> {
      const list = answers[tool];
      if (!list) throw new Error(`no answer for ${tool}`);
      const index = next.get(tool) ?? 0;
      if (index >= list.length) throw new Error(`unexpected call ${index + 1} to ${tool}`);
      next.set(tool, index + 1);
      return list[index] as T;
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
    {
      id: 'service:Messages',
      kind: 'service',
      label: 'Messages',
      file: 'app/services/messages.rb',
      verification: 'unverified',
    },
  ],
  transitiveCallers: [],
  relatedTests: [],
  textualReferences: [
    { id: 'file:README.md', kind: 'file', label: 'README.md', file: 'README.md' },
  ],
  verification: {
    status: 'ok',
    confirmed: 1,
    unverified: 1,
    addedFromSource: 1,
    limitations: [LIMITATION],
  },
};

describe('RailsFlowExplorerProvider carries caller verification from RFE', () => {
  it('marks a source-confirmed caller explicit with its relation and lines, and an unverified one inferred', async () => {
    const caller = fakeCaller({ rfe_impact_analysis: [verifiedReport] });
    const impact = await new RailsFlowExplorerProvider({ caller }).symbolImpact(
      'repo-1',
      'q',
      'model:User',
    );
    expect(impact.directCallers[0]).toMatchObject({
      id: 'source-reference:app/models/user.rb',
      verification: 'confirmed',
      relation: 'association_class_name',
      lines: [2],
      confidence: 'explicit',
    });
    expect(impact.directCallers[1]).toMatchObject({
      verification: 'unverified',
      confidence: 'inferred',
    });
    expect(SymbolImpactSchema.parse(impact).callerVerification).toMatchObject({
      confirmed: 1,
      unverified: 1,
      addedFromSource: 1,
    });
  });

  it('keeps non-Ruby matches as textual references and states the limitations as unverified risks', async () => {
    const caller = fakeCaller({ rfe_impact_analysis: [verifiedReport] });
    const impact = await new RailsFlowExplorerProvider({ caller }).symbolImpact(
      'repo-1',
      'q',
      'model:User',
    );
    expect(impact.textualReferences?.map((n) => n.file)).toEqual(['README.md']);
    expect(impact.unverifiedRisks).toContain(LIMITATION);
  });

  it('keeps the strongest verdict when a caller is reported for several queries', async () => {
    const unverifiedFirst = {
      ...verifiedReport,
      directCallers: [
        {
          id: 'service:Ledger',
          kind: 'service',
          label: 'Ledger',
          file: 'app/services/ledger.rb',
          verification: 'unverified',
        },
      ],
      textualReferences: [],
      verification: {
        status: 'ok',
        confirmed: 0,
        unverified: 1,
        addedFromSource: 0,
        limitations: [LIMITATION],
      },
    };
    const confirmedLater = {
      ...unverifiedFirst,
      directCallers: [
        {
          id: 'service:Ledger',
          kind: 'service',
          label: 'Ledger',
          file: 'app/services/ledger.rb',
          verification: 'confirmed',
          relation: 'code',
          lines: [9],
        },
      ],
      verification: {
        status: 'ok',
        confirmed: 1,
        unverified: 0,
        addedFromSource: 0,
        limitations: [LIMITATION],
      },
    };
    const caller = fakeCaller({ rfe_get_changed_impact: [unverifiedFirst, confirmedLater] });
    const analysis = await new RailsFlowExplorerProvider({ caller }).analyzeImpact('repo-1', 'q', [
      'app/services/ledger.rb',
      'app/models/ledger.rb',
    ]);
    const ledger = analysis.invocationCallers.direct.filter((c) => c.id === 'service:Ledger');
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({
      verification: 'confirmed',
      relation: 'code',
      lines: [9],
      confidence: 'explicit',
    });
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
    const impact = await new RailsFlowExplorerProvider({ caller }).symbolImpact(
      'repo-1',
      'q',
      'service:Billing',
    );
    expect(impact.directCallers[0]).toMatchObject({ id: 'job:Sync', confidence: 'inferred' });
    expect(impact.directCallers[0]).not.toHaveProperty('verification');
    expect(impact.callerVerification).toBeUndefined();
    expect(impact.textualReferences).toBeUndefined();
  });

  it('accepts the new fields in both impact schemas and rejects an unknown verdict', () => {
    const caller = fakeCaller({ rfe_impact_analysis: [verifiedReport] });
    return new RailsFlowExplorerProvider({ caller })
      .symbolImpact('repo-1', 'q', 'model:User')
      .then((impact) => {
        expect(() => SymbolImpactSchema.parse(impact)).not.toThrow();
        const bad = {
          ...impact,
          directCallers: [{ ...impact.directCallers[0], verification: 'maybe' }],
        };
        expect(() => SymbolImpactSchema.parse(bad)).toThrow();
        expect(TypedImpactAnalysisSchema.shape.callerVerification).toBeDefined();
      });
  });
});

describe('RailsFlowExplorerProvider refuses a malformed RFE verification', () => {
  const withoutLimitations = {
    ...verifiedReport,
    verification: { status: 'ok', confirmed: 1, unverified: 1, addedFromSource: 1 },
  };

  it('rejects a symbol impact whose verification lacks its limitations, with a named error', async () => {
    const caller = fakeCaller({ rfe_impact_analysis: [withoutLimitations] });
    const provider = new RailsFlowExplorerProvider({ caller });
    await expect(provider.symbolImpact('repo-1', 'q', 'model:User')).rejects.toBeInstanceOf(
      RfeContractError,
    );
  });

  it('rejects a changed-file analysis whose verification has non-numeric counts', async () => {
    const bad = {
      ...verifiedReport,
      verification: { ...verifiedReport.verification, confirmed: '1' },
    };
    // One call per query: the class anchor and the feature query.
    const caller = fakeCaller({ rfe_get_changed_impact: [bad, bad] });
    const provider = new RailsFlowExplorerProvider({ caller });
    await expect(
      provider.analyzeImpact('repo-1', 'q', ['app/models/user.rb']),
    ).rejects.toBeInstanceOf(RfeContractError);
  });

  it('fails visibly on an extra call instead of reusing the last answer', async () => {
    const caller = fakeCaller({ rfe_impact_analysis: [verifiedReport] });
    await caller.call('rfe_impact_analysis', {});
    await expect(caller.call('rfe_impact_analysis', {})).rejects.toThrow(/unexpected call 2/);
  });
});

describe('RailsFlowExplorerProvider reads a null verification as no verification', () => {
  it('maps a symbol impact whose verification is null exactly like one without it', async () => {
    const caller = fakeCaller({
      rfe_impact_analysis: [
        {
          repository,
          revision,
          focusNodeId: 'service:Billing',
          directCallers: [{ id: 'job:Sync', kind: 'job', label: 'Sync', file: 'app/jobs/sync.rb' }],
          transitiveCallers: [],
          relatedTests: [],
          verification: null,
        },
      ],
    });
    const impact = await new RailsFlowExplorerProvider({ caller }).symbolImpact(
      'repo-1',
      'q',
      'service:Billing',
    );
    expect(impact.directCallers[0]).toMatchObject({ id: 'job:Sync', confidence: 'inferred' });
    expect(impact.callerVerification).toBeUndefined();
  });
});

describe('dedupeCallers', () => {
  const symbol = (id: string, file: string, verification?: string) => ({
    id,
    kind: 'controller',
    label: id,
    file,
    ...(verification ? { verification } : {}),
  });
  const sourceRef = (file: string) => ({
    id: `source-reference:${file}`,
    kind: 'file',
    label: file,
    file,
    verification: 'confirmed',
    relation: 'code',
    lines: [4],
  });

  it('keeps a node that is both direct and transitive only as direct', () => {
    const dashboard = symbol('controller:Dashboard', 'app/dashboard.rb');
    const result = dedupeCallers(
      [dashboard],
      [dashboard, symbol('controller:Other', 'app/other.rb')],
    );
    expect(result.direct.map((n) => n.id)).toEqual(['controller:Dashboard']);
    expect(result.transitive.map((n) => n.id)).toEqual(['controller:Other']);
  });

  it('folds a file-level entry into the symbol from the same file and keeps the confirmed verdict', () => {
    const result = dedupeCallers(
      [
        symbol('controller:Orders', 'app/orders.rb', 'unverified'),
        sourceRef('app/orders.rb'),
        sourceRef('lib/task.rake'),
      ],
      [],
    );
    expect(result.direct.map((n) => n.id)).toEqual([
      'controller:Orders',
      'source-reference:lib/task.rake',
    ]);
    expect(result.direct[0]).toMatchObject({
      verification: 'confirmed',
      relation: 'code',
      lines: [4],
    });
  });

  it('keeps the source-checked entry when a plain file node names the same file', () => {
    const plain = {
      id: 'file:lib/boot.rb',
      kind: 'file',
      label: 'lib/boot.rb',
      file: 'lib/boot.rb',
    };
    const result = dedupeCallers([plain, sourceRef('lib/boot.rb')], []);
    expect(result.direct.map((n) => n.id)).toEqual(['source-reference:lib/boot.rb']);
  });
});
