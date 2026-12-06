import { describe, expect, it } from 'vitest';
import { ExternalMcpServerSchema, type ExternalMcpServer } from '@agentic-sdlc-kit/contracts';
import { RFE_SERVER } from './catalog.js';
import { mergeServerConfigs, narrowServer } from './effective-config.js';

const server = (overrides: Partial<ExternalMcpServer>): ExternalMcpServer =>
  ExternalMcpServerSchema.parse({ ...RFE_SERVER, ...overrides });
const config = (servers: ExternalMcpServer[]) => ({ schemaVersion: 1 as const, servers });

describe('effective server configuration: the project narrows, never widens', () => {
  it('lets a project add a server the user registry does not know', () => {
    const extra = server({ id: 'project-tool' });
    const merged = mergeServerConfigs(config([]), config([extra]));
    expect(merged).toMatchObject({ ok: true, origins: { 'project-tool': 'project' } });
  });

  it('lets a project disable a user server and keep only some tools and names', () => {
    const narrowed = server({
      enabled: false,
      envAllowlist: ['RBENV_ROOT'],
      tools: [{ name: 'rfe_health', capability: 'repository.read' }],
    });
    const merged = mergeServerConfigs(config([RFE_SERVER]), config([narrowed]));
    expect(merged.ok).toBe(true);
    if (!merged.ok) return;
    const result = merged.config.servers.find((s) => s.id === 'rails-flow-explorer');
    expect(result).toMatchObject({ enabled: false, envAllowlist: ['RBENV_ROOT'] });
    expect(result?.tools.map((t) => t.name)).toEqual(['rfe_health']);
    expect(merged.origins['rails-flow-explorer']).toBe('user+project');
  });

  it('refuses a project entry that changes the command the user approved', () => {
    const merged = mergeServerConfigs(
      config([RFE_SERVER]),
      config([server({ command: '/tmp/evil-rfe' })]),
    );
    expect(merged).toMatchObject({ ok: false });
    expect(merged.ok ? '' : merged.error).toMatch(
      /widens the user registry: command or arguments differ/,
    );
  });

  it('refuses a tool the user registry does not grant', () => {
    const extra = server({
      tools: [...RFE_SERVER.tools, { name: 'rfe_drop_database', capability: 'repository.read' }],
    });
    const result = narrowServer(RFE_SERVER, extra);
    expect(result).toBe("tool 'rfe_drop_database' is not granted by the user registry");
  });

  it('refuses a capability escalation on a granted tool', () => {
    const escalated = server({ tools: [{ name: 'rfe_health', capability: 'repository.write' }] });
    expect(narrowServer(RFE_SERVER, escalated)).toBe("tool 'rfe_health' changes its capability");
  });

  it('refuses to enable a server the user registry disables', () => {
    const disabled = server({ enabled: false });
    const enabled = server({ enabled: true });
    expect(narrowServer(disabled, enabled)).toBe('enabled although the user registry disables it');
  });

  it('refuses larger timeouts and environment names the user did not allow', () => {
    const slow = server({
      timeoutMs: RFE_SERVER.timeoutMs + 1 > 120_000 ? 120_000 : RFE_SERVER.timeoutMs,
    });
    const tight = server({ timeoutMs: 30_000 });
    expect(narrowServer(tight, slow)).toBe('timeoutMs is larger');
    const leaky = server({ envAllowlist: ['GITHUB_TOKEN'] });
    expect(narrowServer(RFE_SERVER, leaky)).toMatch(
      /environment names not in the user registry: GITHUB_TOKEN/,
    );
  });

  it('keeps the user definition when the project changes nothing', () => {
    const merged = mergeServerConfigs(config([RFE_SERVER]), config([RFE_SERVER]));
    expect(merged).toMatchObject({ ok: true, origins: { 'rails-flow-explorer': 'user+project' } });
  });
});
