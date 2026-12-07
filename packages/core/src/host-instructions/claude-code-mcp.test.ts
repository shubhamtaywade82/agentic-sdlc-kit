// packages/core/src/host-instructions/claude-code-mcp.test.ts
import { describe, expect, it } from 'vitest';
import { planHostTargets, type McpServerEntry } from './index.js';

const entry: McpServerEntry = {
  command: '/usr/local/bin/kit',
  args: ['mcp'],
  env: { PATH: '/opt/rfe/bin:/usr/bin:/bin' },
};

describe('claude-code MCP target', () => {
  it('adds the kit server to the project .mcp.json at project scope', () => {
    const mcp = planHostTargets('claude-code', 'project', { kitMcp: entry })!.find(
      (t) => t.path === '.mcp.json',
    );
    expect(mcp).toMatchObject({ mode: 'mcp-server', serverId: 'kit' });
    expect(JSON.parse(mcp!.content)).toEqual(entry);
  });

  it('never plans .mcp.json at user scope, which has no project to attach it to', () => {
    const user = planHostTargets('claude-code', 'user', { kitMcp: entry })!;
    expect(user.some((t) => t.path === '.mcp.json')).toBe(false);
  });

  it('plans no .mcp.json when the CLI resolved no entry', () => {
    expect(planHostTargets('claude-code', 'project')!.some((t) => t.path === '.mcp.json')).toBe(
      false,
    );
  });
});
