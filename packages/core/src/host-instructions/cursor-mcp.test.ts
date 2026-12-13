// packages/core/src/host-instructions/cursor-mcp.test.ts
import { describe, expect, it } from 'vitest';
import { planHostTargets, type McpServerEntry } from './index.js';

const entry: McpServerEntry = {
  command: '/usr/local/bin/kit',
  args: ['mcp'],
  env: { PATH: '/opt/rfe/bin:/usr/bin:/bin' },
};

describe('cursor targets', () => {
  it('writes the rules file and the three project commands when the CLI supplies no MCP entry', () => {
    expect(planHostTargets('cursor', 'project')!.map((t) => t.path)).toEqual([
      '.cursor/rules/sdlc.mdc',
      '.cursor/commands/kit-feature.md',
      '.cursor/commands/kit-fix.md',
      '.cursor/commands/kit-resume.md',
    ]);
  });

  it('adds the kit server to .cursor/mcp.json as an mcp-server target carrying the entry as JSON', () => {
    const mcp = planHostTargets('cursor', 'project', { kitMcp: entry })!.find(
      (t) => t.path === '.cursor/mcp.json',
    );
    expect(mcp).toMatchObject({ mode: 'mcp-server', serverId: 'kit' });
    expect(JSON.parse(mcp!.content)).toEqual(entry);
  });

  it('plans no Cursor surface at user scope, so the machine-specific entry is never planned there', () => {
    expect(planHostTargets('cursor', 'user', { kitMcp: entry })).toBeNull();
  });
});
