// packages/cli/src/application/ecosystem/claude-settings.test.ts
import { describe, expect, it } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { decisionIn, readKitBridgeSettings } from './claude-settings.js';

async function sandbox(): Promise<{ root: string; home: string; cleanup: () => Promise<void> }> {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-claude-settings-'));
  const root = path.join(base, 'repo');
  const home = path.join(base, 'home');
  await fs.mkdir(path.join(root, '.claude'), { recursive: true });
  await fs.mkdir(path.join(home, '.claude'), { recursive: true });
  return { root, home, cleanup: () => fs.rm(base, { recursive: true, force: true }) };
}

describe('decisionIn', () => {
  it('reads kit-bridge from enabledPlugins keyed by plugin@marketplace', () => {
    expect(decisionIn({ enabledPlugins: { 'kit-bridge@agentic-mods': true } })).toBe(true);
    expect(decisionIn({ enabledPlugins: { 'kit-bridge@agentic-mods': false } })).toBe(false);
  });

  it('ignores other plugins and values that are not booleans', () => {
    expect(decisionIn({ enabledPlugins: { 'other@x': true, 'kit-bridge@x': 'yes' } })).toBeUndefined();
  });

  it('treats a document without enabledPlugins, or no object at all, as undecided', () => {
    expect(decisionIn({ env: {} })).toBeUndefined();
    expect(decisionIn(null)).toBeUndefined();
    expect(decisionIn(['kit-bridge@x'])).toBeUndefined();
  });
});

describe('readKitBridgeSettings', () => {
  it('returns the local, project and user files in precedence order, undecided when they are absent', async () => {
    const box = await sandbox();
    try {
      const read = await readKitBridgeSettings(box.root, box.home);
      expect(read).toEqual({
        ok: true,
        settings: [
          { source: path.join(box.root, '.claude', 'settings.local.json'), enabled: undefined },
          { source: path.join(box.root, '.claude', 'settings.json'), enabled: undefined },
          { source: path.join(box.home, '.claude', 'settings.json'), enabled: undefined },
        ],
      });
    } finally {
      await box.cleanup();
    }
  });

  it('reads the decision from each file that sets it', async () => {
    const box = await sandbox();
    try {
      await fs.writeFile(
        path.join(box.root, '.claude', 'settings.json'),
        JSON.stringify({ enabledPlugins: { 'kit-bridge@agentic-mods': true } }),
      );
      await fs.writeFile(
        path.join(box.home, '.claude', 'settings.json'),
        JSON.stringify({ enabledPlugins: { 'kit-bridge@agentic-mods': false } }),
      );
      const read = await readKitBridgeSettings(box.root, box.home);
      expect(read.ok && read.settings.map((s) => s.enabled)).toEqual([undefined, true, false]);
    } finally {
      await box.cleanup();
    }
  });

  it('fails the whole read when a governing file is malformed, and names that file', async () => {
    const box = await sandbox();
    try {
      await fs.writeFile(path.join(box.root, '.claude', 'settings.json'), '{ "enabledPlugins": ');
      const read = await readKitBridgeSettings(box.root, box.home);
      expect(read.ok).toBe(false);
      if (!read.ok) expect(read.error).toContain('settings.json is not valid JSON');
    } finally {
      await box.cleanup();
    }
  });
});
