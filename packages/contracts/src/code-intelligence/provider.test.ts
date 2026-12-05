import { describe, expect, it } from 'vitest';
import { CodeIntelligenceConfigSchema, TypedImpactAnalysisSchema } from './provider.js';
import { ProjectProfileSchema } from '../project/project-profile.js';

describe('code-intelligence contracts', () => {
  it('validates config defaults and optional project profile integration', () => {
    const cfg = CodeIntelligenceConfigSchema.parse({ provider: 'rails-flow-explorer' });
    expect(cfg.serverId).toBe('rails-flow-explorer');
    expect(cfg.failOpen).toBe(true);
    expect(cfg.requireFreshRevision).toBe(true);

    const profile = ProjectProfileSchema.parse({
      schemaVersion: 1,
      name: 'billing-api',
      stack: ['rails'],
      commands: {},
      codeIntelligence: { provider: 'rails-flow-explorer' },
    });
    expect(profile.codeIntelligence?.provider).toBe('rails-flow-explorer');
  });

  it('validates TypedImpactAnalysis provenance and separated impact buckets', () => {
    const parsed = TypedImpactAnalysisSchema.parse({
      provenance: {
        repository: '/repos/billing-api',
        revision: 'abc1234',
        dirty: false,
        generatedAt: '2026-12-05T00:00:00.000Z',
        stale: false,
        sources: ['rails-ai-context'],
      },
      changedFiles: ['app/services/charge.rb'],
      matchedSymbols: [
        { id: 'service:Charge', kind: 'service', label: 'Charge', file: 'app/services/charge.rb' },
      ],
      invocationCallers: {
        direct: [
          {
            id: 'controller:ChargesController',
            kind: 'controller',
            label: 'ChargesController',
            confidence: 'inferred',
          },
        ],
        transitive: [],
      },
      dataDependencies: [
        {
          id: 'model:Invoice',
          kind: 'model',
          label: 'Invoice',
          relation: 'writes',
          confidence: 'inferred',
        },
      ],
      relatedTests: [
        {
          id: 'test:spec/services/charge_spec.rb',
          kind: 'test',
          label: 'spec/services/charge_spec.rb',
        },
      ],
      unverifiedRisks: ['Dynamic dispatch cannot be statically verified.'],
    });
    expect(parsed.invocationCallers.direct).toHaveLength(1);
    expect(parsed.dataDependencies[0]?.relation).toBe('writes');
  });
});
