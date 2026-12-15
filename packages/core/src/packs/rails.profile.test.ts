import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ProfilePack } from '@agentic-sdlc-kit/contracts';

const RAILS_PACK_PROFILE = path.resolve(
  process.cwd(),
  '..',
  '..',
  '..',
  '..',
  '..',
  'nemesis-workspace',
  'developer-integrations',
  'agentic-rails-pack',
  'stack-pack',
  'agentic-rails-pack',
  'profile.json',
);

describe('rails.profile (XT-R1)', () => {
  it('loads a valid ProfilePack from the rails-pack artifact when present', async () => {
    let raw: string;
    try {
      raw = await fs.readFile(RAILS_PACK_PROFILE, 'utf8');
    } catch {
      // rails-pack repo not checked out alongside the kit; skip gracefully
      return;
    }
    const profile = JSON.parse(raw) as ProfilePack;
    expect(profile.id).toBe('agentic-rails-pack');
    expect(profile.stack).toBe('agentic-rails');
    expect(Array.isArray(profile.impactRules)).toBe(true);
    expect(profile.impactRules.length).toBeGreaterThan(0);
    for (const rule of profile.impactRules) {
      expect(typeof rule.pattern).toBe('string');
      expect(['R0', 'R1', 'R2', 'R3', 'R4']).toContain(rule.risk);
    }
    expect(typeof profile.commands).toBe('object');
    expect(Object.keys(profile.commands).length).toBeGreaterThan(0);
    expect(typeof profile.significance).toBe('object');
    expect(Array.isArray(profile.conventions)).toBe(true);
  });

  it('attaches profile to LoadedPack when profile.json is present', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-rails-profile-'));
    const dir = path.join(tmp, 'agentic-rails-pack');
    await fs.mkdir(dir, { recursive: true });
    const manifest = {
      schemaVersion: 1,
      id: 'agentic-rails-pack',
      name: 'Agentic Rails Pack',
      description: 'test',
      version: '0.1.0',
      stacks: ['agentic-rails'],
      kitCompatibility: '>=1.0.0 <99.0.0',
    };
    await fs.writeFile(path.join(dir, 'pack.yml'), JSON.stringify(manifest).replace(/"/g, ''), 'utf8');
    // simpler: use yaml via string
    await fs.writeFile(
      path.join(dir, 'pack.yml'),
      `schemaVersion: 1\nid: agentic-rails-pack\nname: Agentic Rails Pack\ndescription: test\nversion: 0.1.0\nstacks: [agentic-rails]\nkitCompatibility: ">=1.0.0 <99.0.0"\n`,
      'utf8',
    );
    await fs.writeFile(
      path.join(dir, 'profile.json'),
      JSON.stringify({
        id: 'agentic-rails-pack',
        stack: 'agentic-rails',
        impactRules: [{ pattern: 'app/models/**/*.rb', risk: 'R2' }],
        commands: { test: ['bundle', 'exec', 'rspec'] },
        significance: { maxRuntimeMs: 300000 },
        conventions: ['x'],
      }),
      'utf8',
    );
    const { loadPackDirectory } = await import('./read-pack-dir.js');
    const result = await loadPackDirectory(tmp, '2.0.0');
    expect(result.packs.length).toBe(1);
    expect(result.packs[0]?.profile?.id).toBe('agentic-rails-pack');
    await fs.rm(tmp, { recursive: true, force: true });
  });
});