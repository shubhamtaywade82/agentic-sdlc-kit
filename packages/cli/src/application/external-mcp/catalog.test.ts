import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOG, catalogIds } from './catalog.js';
import { installServer } from './registry-commands.js';
import { loadUserRegistry } from './user-registry.js';

describe('external MCP catalog', () => {
  it('registers rails-flow-explorer, ruby-agent-skills, rails-mcp-server, and coatepec', () => {
    expect(catalogIds()).toEqual([
      'coatepec',
      'rails-flow-explorer',
      'rails-mcp-server',
      'ruby-agent-skills',
    ]);
    expect(CATALOG['ruby-agent-skills']?.tools.every((t) => t.capability === 'repository.read')).toBe(true);
    expect(CATALOG['rails-mcp-server']?.tools.every((t) => t.capability === 'repository.read')).toBe(true);
    expect(CATALOG['coatepec']?.tools.every((t) => t.capability === 'process.test')).toBe(true);
  });

  it('installs extra catalog servers into the user registry', async () => {
    const home = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cat-'));
    const location = { env: {}, home };
    try {
      expect((await installServer('ruby-agent-skills', false, location)).exitCode).toBe(0);
      expect((await installServer('rails-mcp-server', false, location)).exitCode).toBe(0);
      expect((await installServer('coatepec', false, location)).exitCode).toBe(0);
      const loaded = await loadUserRegistry(location);
      expect(loaded.ok && loaded.config.servers.map((s) => s.id)).toEqual([
        'ruby-agent-skills',
        'rails-mcp-server',
        'coatepec',
      ]);
    } finally {
      await fs.rm(home, { recursive: true, force: true });
    }
  });
});
