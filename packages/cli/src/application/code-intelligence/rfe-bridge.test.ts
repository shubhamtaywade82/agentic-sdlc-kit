import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ExternalMcpConfigSchema, makeProfile } from '@agentic-sdlc-kit/contracts';
import {
  RFE_READ_ONLY_TOOLS,
  collectFeatureImpact,
  createCodeIntelligenceProvider,
  createExternalMcpCodeIntelligenceCaller,
  defaultRfeMcpServerConfig,
} from './rfe-bridge.js';
import * as externalMcp from '../external-mcp/index.js';

describe('cli code-intelligence rfe-bridge', () => {
  it('produces a strict ExternalMcpServer preset with read-only rfe_* capabilities', () => {
    const server = defaultRfeMcpServerConfig();
    const config = ExternalMcpConfigSchema.parse({
      schemaVersion: 1,
      servers: [server],
    });
    expect(config.servers[0]?.id).toBe('rails-flow-explorer');
    const reads = config.servers[0]?.tools
      .filter((t) => t.capability === 'repository.read')
      .map((t) => t.name);
    expect(reads).toEqual([...RFE_READ_ONLY_TOOLS]);
    // Index refresh writes RFE's cache, so it is its own capability and never a read grant.
    expect(config.servers[0]?.tools.find((t) => t.name === 'rfe_refresh_graph')?.capability).toBe(
      'code_index.refresh',
    );
    expect(config.servers[0]?.tools).toHaveLength(RFE_READ_ONLY_TOOLS.length + 1);
    expect(config.servers[0]?.envAllowlist).toEqual(
      expect.arrayContaining(['GEM_HOME', 'GEM_PATH', 'RFE_DB_PATH']),
    );
  });

  it('returns null when codeIntelligence is unset and delegates via callExternalTool when enabled', async () => {
    const disabledProfile = makeProfile({ name: 'node-app', stack: ['node'], commands: {} });
    expect(
      createCodeIntelligenceProvider({
        profile: disabledProfile,
        projectRoot: '/tmp/node-app',
      }),
    ).toBeNull();

    const callSpy = vi.spyOn(externalMcp, 'callExternalTool').mockResolvedValueOnce({
      executionId: 'exec-1',
      status: 'success',
      recorded: true,
      value: {
        omittedBlocks: 0,
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              repos: [
                {
                  id: 'repo-1',
                  name: 'vault',
                  path: '/repos/vault',
                  branch: 'main',
                  revision: 'abc1234',
                  updatedAt: '2026-12-05T00:00:00.000Z',
                },
              ],
            }),
          },
        ],
      },
    });

    const enabledProfile = makeProfile({
      name: 'vault',
      stack: ['rails'],
      commands: {},
      codeIntelligence: {
        provider: 'rails-flow-explorer',
        serverId: 'rails-flow-explorer',
        failOpen: true,
        requireFreshRevision: true,
      },
    });
    const created = createCodeIntelligenceProvider({
      profile: enabledProfile,
      projectRoot: '/repos/vault',
      expectedRevision: 'abc1234',
      workflowId: 'FEAT-001',
    });
    expect(created).not.toBeNull();
    expect(created?.failOpen).toBe(true);

    const discovered = await created?.provider.discoverProject('/repos/vault');
    expect(discovered?.registeredId).toBe('repo-1');
    expect(discovered?.provenance.stale).toBe(false);
    // Without a registry override the broker is called with the request alone.
    expect(callSpy).toHaveBeenCalledWith('/repos/vault', {
      serverId: 'rails-flow-explorer',
      tool: 'rfe_list_repositories',
      args: {},
      workflowId: 'FEAT-001',
    });

    // A profile may declare a fail-closed policy: the bridge must hand it through, not drop it.
    const strictProfile = makeProfile({
      name: 'vault',
      stack: ['rails'],
      commands: {},
      codeIntelligence: {
        provider: 'rails-flow-explorer',
        serverId: 'rails-flow-explorer',
        failOpen: false,
        requireFreshRevision: true,
      },
    });
    const strict = createCodeIntelligenceProvider({
      profile: strictProfile,
      projectRoot: '/repos/vault',
    });
    expect(strict?.failOpen).toBe(false);

    callSpy.mockRestore();
  });

  it('unwraps the rfe-mcp context envelope so payload fields resolve', async () => {
    // Shape mirrors rails-flow-explorer mcp-server ContextEnvelope.
    const envelopeText = JSON.stringify({
      schemaVersion: '1',
      repository: 'repo-1',
      revision: 'abc1234',
      generatedAt: '2026-12-05T00:00:00.000Z',
      providers: ['rails-ai-context'],
      truncated: false,
      data: {
        matches: [{ id: 'service:Documents::Uploader', kind: 'service', label: 'Uploader' }],
      },
      evidence: [],
      unverifiedNotes: [],
    });
    const callSpy = vi.spyOn(externalMcp, 'callExternalTool').mockResolvedValueOnce({
      executionId: 'exec-3',
      status: 'success',
      recorded: true,
      value: { omittedBlocks: 0, content: [{ type: 'text', text: envelopeText }] },
    });
    const profile = makeProfile({
      name: 'vault',
      stack: ['rails'],
      commands: {},
      codeIntelligence: {
        provider: 'rails-flow-explorer',
        serverId: 'rails-flow-explorer',
        failOpen: true,
        requireFreshRevision: true,
      },
    });
    const created = createCodeIntelligenceProvider({ profile, projectRoot: '/repos/vault' });

    const result = await created?.provider.searchFeature('repo-1', 'upload');

    expect(result?.matches.map((m) => m.id)).toEqual(['service:Documents::Uploader']);
    expect(result?.provenance.revision).toBe('abc1234');
    callSpy.mockRestore();
  });

  it('collects a feature impact snapshot when the profile enables code intelligence', async () => {
    const envelopeOf = (data: unknown) => ({
      executionId: 'exec',
      status: 'success' as const,
      recorded: true,
      value: {
        omittedBlocks: 0,
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify({
              schemaVersion: '1.0',
              repository: 'repo-1',
              revision: 'abc1234',
              data,
            }),
          },
        ],
      },
    });
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-rfe-impact-'));
    const callSpy = vi
      .spyOn(externalMcp, 'callExternalTool')
      .mockResolvedValueOnce(
        envelopeOf({
          repos: [{ id: 'repo-1', name: 'vault', path: tmp, branch: 'main', revision: 'abc1234' }],
        }),
      )
      .mockResolvedValueOnce(
        envelopeOf({
          changedFiles: ['app/services/charge.rb'],
          matchedSymbols: [{ id: 'service:Charge', kind: 'service', label: 'Charge' }],
          directCallers: [],
          transitiveCallers: [],
          dataDependents: [],
          relatedTests: [],
          unverifiedNotes: [],
        }),
      );
    const base = { name: 'vault', stack: ['rails'], commands: {} };
    try {
      const disabled = await collectFeatureImpact({
        profile: makeProfile(base),
        projectRoot: tmp,
        featureId: 'FEAT-001',
        query: 'charge',
      });
      expect(disabled).toBeNull();

      const outcome = await collectFeatureImpact({
        profile: makeProfile({
          ...base,
          codeIntelligence: {
            provider: 'rails-flow-explorer',
            serverId: 'rails-flow-explorer',
            failOpen: true,
            requireFreshRevision: false,
          },
        }),
        projectRoot: tmp,
        featureId: 'FEAT-001',
        query: 'charge',
      });
      // Shows the degraded reason on failure instead of a bare status mismatch.
      expect(outcome?.status === 'collected' ? 'collected' : outcome).toBe('collected');
      const saved =
        outcome?.status === 'collected' ? await fs.readFile(outcome.impactPath, 'utf8') : '';
      expect(saved).toContain('service:Charge');
      expect(callSpy).toHaveBeenLastCalledWith(
        tmp,
        expect.objectContaining({
          tool: 'rfe_get_changed_impact',
          args: { repoId: 'repo-1', query: 'charge', files: [] },
        }),
      );
    } finally {
      callSpy.mockRestore();
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('surfaces explicit error when external broker rejects or fails a call', async () => {
    const callSpy = vi.spyOn(externalMcp, 'callExternalTool').mockResolvedValueOnce({
      executionId: 'exec-2',
      status: 'denied',
      reason: 'unknown_server',
      recorded: true,
    });
    const profile = makeProfile({
      name: 'vault',
      stack: ['rails'],
      commands: {},
      codeIntelligence: {
        provider: 'rails-flow-explorer',
        serverId: 'rails-flow-explorer',
        failOpen: true,
        requireFreshRevision: true,
      },
    });
    const created = createCodeIntelligenceProvider({
      profile,
      projectRoot: '/repos/vault',
    });
    await expect(created?.provider.searchFeature('repo-1', 'secret')).rejects.toThrow(
      /unknown_server/,
    );
    callSpy.mockRestore();
  });

  it('grants rfe_refresh_graph, which rewrites the index, only under its own gated capability', () => {
    expect(RFE_READ_ONLY_TOOLS).not.toContain('rfe_refresh_graph');
    const refresh = defaultRfeMcpServerConfig().tools.find((t) => t.name === 'rfe_refresh_graph');
    expect(refresh?.capability).toBe('code_index.refresh');
  });

  it('names the tool when a successful call carries no text at all', async () => {
    const callSpy = vi.spyOn(externalMcp, 'callExternalTool').mockResolvedValueOnce({
      executionId: 'exec-3',
      status: 'success',
      recorded: true,
      value: { omittedBlocks: 1, content: [] },
    });
    const caller = createExternalMcpCodeIntelligenceCaller('/repos/vault', 'rails-flow-explorer');
    await expect(caller.call('rfe_search_feature', {})).rejects.toThrow(
      'External code-intelligence tool rfe_search_feature returned no JSON text',
    );
    callSpy.mockRestore();
  });

  it('reports non-JSON text by tool and length, never by the text itself', async () => {
    const payload = 'class Vault; API_TOKEN = "s3cr3t"; end';
    const callSpy = vi.spyOn(externalMcp, 'callExternalTool').mockResolvedValueOnce({
      executionId: 'exec-4',
      status: 'success',
      recorded: true,
      value: { omittedBlocks: 0, content: [{ type: 'text', text: payload }] },
    });
    const caller = createExternalMcpCodeIntelligenceCaller('/repos/vault', 'rails-flow-explorer');
    const err = await caller.call('rfe_get_source', {}).catch((e: unknown) => e as Error);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe(
      `External code-intelligence tool rfe_get_source returned text that is not JSON (${payload.length} chars)`,
    );
    expect(err.message).not.toContain('s3cr3t');
    callSpy.mockRestore();
  });
});
