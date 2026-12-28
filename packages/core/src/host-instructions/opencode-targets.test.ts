// packages/core/src/host-instructions/opencode-targets.test.ts
//
// OpenCode slash commands and MCP registration, verified against the OpenCode
// docs (commands: .opencode/commands/*.md; MCP: opencode.json, mcp.servers.<id>,
// type "local", command as an array, env under "environment"). Cursor ships no
// command files: its command format could not be verified, so it is rules-only.

import { describe, expect, it } from 'vitest';
import { inspectManaged, planHostTargets, type McpServerEntry } from './index.js';

const entry: McpServerEntry = {
  command: '/usr/local/bin/kit',
  args: ['mcp'],
  env: { PATH: '/usr/bin:/bin' },
};

describe('opencode targets', () => {
  it('ships the three protocol commands under .opencode/commands at project scope', () => {
    const paths = planHostTargets('opencode', 'project')!.map((t) => t.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        '.opencode/commands/kit-feature.md',
        '.opencode/commands/kit-fix.md',
        '.opencode/commands/kit-resume.md',
      ]),
    );
  });

  it('puts the same commands in the global commands directory at user scope', () => {
    const paths = planHostTargets('opencode', 'user')!.map((t) => t.path);
    expect(paths).toEqual(
      expect.arrayContaining(['.config/opencode/commands/kit-feature.md', '.config/opencode/commands/kit-fix.md']),
    );
  });

  it('writes command files OpenCode can read: description frontmatter, $ARGUMENTS, no Claude-only key, host named', () => {
    const cmd = planHostTargets('opencode', 'project')!.find((t) => t.path === '.opencode/commands/kit-feature.md')!;
    expect(cmd.mode).toBe('file');
    expect(cmd.content.startsWith('---\ndescription: ')).toBe(true);
    expect(cmd.content).not.toContain('argument-hint');
    expect(cmd.content).toContain('$ARGUMENTS');
    expect(cmd.content).toContain('KIT_HOST=opencode');
    expect(cmd.content).not.toContain('KIT_HOST=claude-code');
  });

  it('keeps the instruction block first, so the existing AGENTS.md path contract holds', () => {
    expect(planHostTargets('opencode', 'project')![0]!.path).toBe('AGENTS.md');
    expect(planHostTargets('opencode', 'user')![0]!.path).toBe('.config/opencode/AGENTS.md');
  });

  it('registers the kit MCP server as mcp.servers.kit in project opencode.json, in OpenCode field names', () => {
    const mcp = planHostTargets('opencode', 'project', { kitMcp: entry })!.find((t) => t.path === 'opencode.json');
    expect(mcp).toMatchObject({ mode: 'mcp-server', serverId: 'kit', keyPath: ['mcp', 'servers'] });
    expect(JSON.parse(mcp!.content)).toEqual({
      type: 'local',
      command: ['/usr/local/bin/kit', 'mcp'],
      environment: { PATH: '/usr/bin:/bin' },
    });
  });

  it('registers the kit MCP server in user-scope opencode.json as mcp.servers.kit', () => {
    const mcpTargets = planHostTargets('opencode', 'user', { kitMcp: entry })!.filter((t) => t.mode === 'mcp-server');
    expect(mcpTargets).toHaveLength(1);
    expect(mcpTargets[0]).toMatchObject({
      path: '.config/opencode/opencode.json',
      serverId: 'kit',
      keyPath: ['mcp', 'servers'],
    });
    expect(JSON.parse(mcpTargets[0]!.content)).toEqual({
      type: 'local',
      command: ['/usr/local/bin/kit', 'mcp'],
      environment: { PATH: '/usr/bin:/bin' },
    });
  });

  it('plans no MCP target when the CLI resolved no kit entry, at either scope', () => {
    expect(planHostTargets('opencode', 'user')!.some((t) => t.mode === 'mcp-server')).toBe(false);
    expect(planHostTargets('opencode', 'project')!.some((t) => t.mode === 'mcp-server')).toBe(false);
  });
});

describe('cursor targets', () => {
  it('ships plain-Markdown project commands with no Claude frontmatter', () => {
    const targets = planHostTargets('cursor', 'project', { kitMcp: entry })!;
    const feature = targets.find((t) => t.path === '.cursor/commands/kit-feature.md')!;
    expect(feature.content.startsWith('Arguments: the text typed after the command name')).toBe(true);
    expect(feature.content).not.toContain('argument-hint');
    expect(feature.content).not.toMatch(/^---$/m);
    expect(feature.content).toContain('$ARGUMENTS');
  });

  it('has no Cursor target at user scope', () => {
    expect(planHostTargets('cursor', 'user')).toBeNull();
  });

  const guard = '/opt/kit/dist/plugins/sdlc-guard/opencode/guard.ts';

  it('registers the kit guard plugin in .opencode/plugin at project scope when the CLI passes its path', () => {
    const t = planHostTargets('opencode', 'project', { opencodeGuard: guard })!.find(
      (x) => x.path === '.opencode/plugin/kit-guard.ts',
    );
    expect(t).toBeDefined();
    expect(t!.mode).toBe('file');
    expect(t!.content.startsWith(`export { KitGuard } from ${JSON.stringify(guard)};\n`)).toBe(true);
  });

  it('registers the guard plugin in the global plugin directory at user scope', () => {
    const paths = planHostTargets('opencode', 'user', { opencodeGuard: guard })!.map((t) => t.path);
    expect(paths).toContain('.config/opencode/plugin/kit-guard.ts');
  });

  it('writes the guard plugin as valid TypeScript whose ownership trailer still verifies', () => {
    const t = planHostTargets('opencode', 'project', { opencodeGuard: guard })!.find(
      (x) => x.path === '.opencode/plugin/kit-guard.ts',
    )!;
    const lines = t.content.trimEnd().split('\n');
    expect(lines.every((l) => l.startsWith('export ') || l.startsWith('//'))).toBe(true);
    expect(inspectManaged(t.content)).toBe('unmodified');
    expect(inspectManaged(t.content.replace('KitGuard', 'Other'))).toBe('modified');
  });

  it('installs no guard plugin when the CLI cannot locate the guard', () => {
    const paths = planHostTargets('opencode', 'project')!.map((t) => t.path);
    expect(paths.some((p) => p.includes('/plugin/'))).toBe(false);
  });
});
