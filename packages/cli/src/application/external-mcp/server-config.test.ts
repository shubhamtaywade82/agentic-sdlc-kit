// The registry is validated as a whole: a partly read file could drop a restriction silently.
import { describe, expect, it } from 'vitest';
import { parseServerConfig } from './server-config.js';

const grant = { name: 'read_note', capability: 'repository.read' };
const server = { id: 'fake', command: 'node', tools: [grant] };

describe('parseServerConfig', () => {
  it('applies the defaults: enabled, legacy protocol, bounded timeout and sizes', () => {
    const parsed = parseServerConfig(JSON.stringify({ schemaVersion: 1, servers: [server] }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.config.servers[0]).toMatchObject({
      enabled: true,
      protocol: 'legacy',
      args: [],
      envAllowlist: [],
      timeoutMs: 30_000,
      maxInputBytes: 16_384,
      maxOutputBytes: 65_536,
    });
  });

  it('refuses a capability outside the kit taxonomy', () => {
    const bad = {
      schemaVersion: 1,
      servers: [{ ...server, tools: [{ name: 'x', capability: 'shell.exec' }] }],
    };
    expect(parseServerConfig(JSON.stringify(bad)).ok).toBe(false);
  });

  it('refuses an unknown key, because a misspelt restriction would otherwise be ignored', () => {
    const bad = { schemaVersion: 1, servers: [{ ...server, timeout: 5 }] };
    expect(parseServerConfig(JSON.stringify(bad)).ok).toBe(false);
  });

  it('refuses a duplicate server id', () => {
    const result = parseServerConfig(
      JSON.stringify({ schemaVersion: 1, servers: [server, server] }),
    );
    expect(result).toEqual({
      ok: false,
      error: expect.stringContaining("duplicate server id 'fake'"),
    });
  });

  it('refuses a tool granted twice on one server', () => {
    const bad = {
      schemaVersion: 1,
      servers: [{ ...server, tools: [grant, { ...grant, capability: 'git.read' }] }],
    };
    const result = parseServerConfig(JSON.stringify(bad));
    expect(result).toEqual({
      ok: false,
      error: expect.stringContaining("grants tool 'read_note' twice"),
    });
  });

  it('refuses text that is not JSON', () => {
    expect(parseServerConfig('{ nope').ok).toBe(false);
  });
});
