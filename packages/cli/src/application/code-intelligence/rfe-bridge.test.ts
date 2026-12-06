import { describe, expect, it, vi } from 'vitest';
import { ExternalMcpConfigSchema, makeProfile } from '@agentic-sdlc-kit/contracts';
import {
  RFE_READ_ONLY_TOOLS,
  createCodeIntelligenceProvider,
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
    // The broker always receives its options; with no registry override they are empty.
    expect(callSpy).toHaveBeenCalledWith(
      '/repos/vault',
      {
        serverId: 'rails-flow-explorer',
        tool: 'rfe_list_repositories',
        args: {},
        workflowId: 'FEAT-001',
      },
      {},
    );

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
});
