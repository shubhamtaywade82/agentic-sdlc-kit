import { describe, expect, it } from 'vitest';
import { CodeIntelligenceConfigSchema, TypedImpactAnalysisSchema } from './provider.js';
import { ProjectProfileSchema } from '../project/project-profile.js';

describe('code-intelligence contracts', () => {
  it('validates config defaults and optional project profile integration', () => {
    // Neutral defaults (ADR-0045): no provider named means nothing is chosen; a named provider
    // without a server reaches through the server of the same id (the common case).
    const cfg = CodeIntelligenceConfigSchema.parse({ provider: 'rails-flow-explorer' });
    expect(cfg.serverId).toBe('rails-flow-explorer');
    expect(cfg.failOpen).toBe(true);
    expect(cfg.requireFreshRevision).toBe(true);

    const none = CodeIntelligenceConfigSchema.parse({});
    expect(none.provider).toBe('none');
    expect(none.serverId).toBe('none');

    const explicit = CodeIntelligenceConfigSchema.parse({
      provider: 'p',
      serverId: 'other-server',
    });
    expect(explicit.serverId).toBe('other-server');

    const profile = ProjectProfileSchema.parse({
      schemaVersion: 1,
      name: 'billing-api',
      stack: ['rails'],
      commands: {},
      codeIntelligence: { provider: 'rails-flow-explorer' },
    });
    expect(profile.codeIntelligence?.provider).toBe('rails-flow-explorer');
  });

  it('accepts any kebab-case provider id: the profile does not enumerate providers (ADR-0045)', () => {
    const cfg = CodeIntelligenceConfigSchema.parse({
      provider: 'some-future-provider',
      serverId: 'some-future-server',
    });
    expect(cfg.provider).toBe('some-future-provider');
    expect(cfg.serverId).toBe('some-future-server');
    expect(CodeIntelligenceConfigSchema.safeParse({ provider: 'Not Kebab' }).success).toBe(false);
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
