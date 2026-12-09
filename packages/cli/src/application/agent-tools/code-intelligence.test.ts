import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeProfile, type CodeIntelligenceConfig } from '@agentic-sdlc-kit/contracts';
import { serializeProfileToYaml } from '@agentic-sdlc-kit/core';
import { callAgentTool } from './dispatch.js';
import * as externalMcp from '../external-mcp/index.js';

const SELECTION: CodeIntelligenceConfig = {
  provider: 'rails-flow-explorer',
  serverId: 'rails-flow-explorer',
  failOpen: true,
  requireFreshRevision: true,
};

function unwrap(result: { ok: boolean; value?: unknown; error?: string }): Record<string, unknown> {
  if (!result.ok) throw new Error(result.error);
  return result.value as Record<string, unknown>;
}

describe('kit_code_* tools', () => {
  let root: string;
  let home: string;
  let registry: { env: NodeJS.ProcessEnv; home: string };

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-code-project-'));
    home = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-code-home-'));
    registry = { env: {}, home };
    await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
    await fs.rm(home, { recursive: true, force: true });
  });

  async function selectProvider(failOpen: boolean): Promise<void> {
    const profile = makeProfile({
      name: 'shop',
      stack: ['rails'],
      commands: {},
      codeIntelligence: { ...SELECTION, failOpen },
    });
    await fs.writeFile(path.join(root, '.ai-kit', 'project.yml'), serializeProfileToYaml(profile));
  }

  it('reports disabled when the project selects no provider', async () => {
    const value = unwrap(
      await callAgentTool(
        'kit_code_search',
        { query: 'checkout' },
        { projectRoot: root, registry },
      ),
    );
    expect(value).toMatchObject({ status: 'disabled' });
  });

  it('reports unavailable, not an error, when failOpen allows the workflow to continue', async () => {
    await selectProvider(true);
    const value = unwrap(
      await callAgentTool(
        'kit_code_search',
        { query: 'checkout' },
        { projectRoot: root, registry },
      ),
    );
    expect(value).toMatchObject({ status: 'unavailable' });
  });

  it('fails the call when the project requires code intelligence and it is unavailable', async () => {
    await selectProvider(false);
    const result = await callAgentTool(
      'kit_code_search',
      { query: 'checkout' },
      { projectRoot: root, registry },
    );
    expect(result).toMatchObject({ ok: false });
    expect(result.ok ? '' : result.error).toMatch(/failOpen: false/);
  });

  it('reports health as not reachable when rails-ai-context cannot be reached through the broker', async () => {
    await selectProvider(true);
    const broker = vi.spyOn(externalMcp, 'callExternalTool').mockResolvedValueOnce({
      executionId: 'e0',
      status: 'success',
      recorded: true,
      value: {
        omittedBlocks: 0,
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              status: 'degraded',
              provider: { status: 'missing', error: 'rails-ai-context is not installed' },
            }),
          },
        ],
      },
    } as never);
    try {
      const value = unwrap(
        await callAgentTool('kit_code_health', {}, { projectRoot: root, registry }),
      );
      expect(value).toMatchObject({
        status: 'ok',
        result: { ok: false, details: 'rails-ai-context is not installed' },
      });
    } finally {
      broker.mockRestore();
    }
  });

  it('reports a provider refusal as a refusal, even when failOpen allows continuing', async () => {
    await selectProvider(true);
    const broker = vi
      .spyOn(externalMcp, 'callExternalTool')
      .mockImplementation(async (_root, request) => {
        if (request.tool === 'rfe_list_repositories') {
          const repos = [
            {
              id: 'r1',
              name: 'shop',
              path: root,
              branch: 'main',
              revision: 'abc1234',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ];
          return {
            executionId: 'e1',
            status: 'success',
            recorded: true,
            value: {
              omittedBlocks: 0,
              content: [{ type: 'text', text: JSON.stringify({ repos }) }],
            },
          } as never;
        }
        return {
          executionId: 'e2',
          status: 'failed',
          reason: 'tool_error',
          recorded: true,
        } as never;
      });
    try {
      const value = unwrap(
        await callAgentTool('kit_code_source', { file: '.env' }, { projectRoot: root, registry }),
      );
      expect(value).toMatchObject({ status: 'refused' });
    } finally {
      broker.mockRestore();
    }
  });

  it('rejects input outside the contract and refuses unknown tool names', async () => {
    await selectProvider(true);
    expect(
      await callAgentTool('kit_code_search', { query: '' }, { projectRoot: root, registry }),
    ).toMatchObject({ ok: false });
    expect(
      await callAgentTool(
        'kit_code_search',
        { query: 'x', command: 'rm -rf /' },
        { projectRoot: root, registry },
      ),
    ).toMatchObject({ ok: false });
    expect(
      await callAgentTool('kit_code_unknown', {}, { projectRoot: root, registry }),
    ).toMatchObject({ ok: false });
  });
});
