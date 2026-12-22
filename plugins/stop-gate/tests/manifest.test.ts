// plugins/stop-gate/tests/manifest.test.ts
//
// Guards the Claude Code plugin contract for stop-gate — a CLASSIC
// command hook, unlike the kit's mods-API plugins. What `claude plugin
// validate` and the host loader enforce for classic hooks
// (code.claude.com/docs/en/hooks):
//   1. hooks/hooks.json declares the Stop event with a `type: command`
//      entry whose command runs the kit. There is no `modules` array —
//      the logic lives in the kit CLI, not a .ts module.
//   2. The hook FAILS OPEN by construction: the kit's `--stop-hook`
//      mode always exits 0 and the host lets the stop stand on any
//      missing/invalid output; the timeout is bounded.
//   3. The manifest declares no more than the plugin ships: no
//      capabilities beyond process execution via the classic hook.
//   4. The hook command is exec-form (command + args array), never
//      shell text — the same shell:false discipline the kit itself
//      enforces everywhere else.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const pluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hooksDir = path.join(pluginRoot, 'hooks');

interface CommandHook {
  type?: unknown;
  command?: unknown;
  args?: unknown;
  timeout?: unknown;
}

interface MatcherGroup {
  hooks?: CommandHook[];
}

describe('stop-gate plugin manifest', () => {
  it('declares a Stop command hook in exec form with a bounded timeout', async () => {
    const manifest = JSON.parse(await fs.readFile(path.join(hooksDir, 'hooks.json'), 'utf8')) as {
      description?: unknown;
      hooks?: { Stop?: MatcherGroup[] };
    };
    expect(typeof manifest.description).toBe('string');
    expect(manifest.description).not.toBe('');
    // Classic hooks.json grammar: an event holds matcher groups and each group's
    // `hooks` array holds the handlers. Claude Code ignores a handler placed
    // directly in the event array (`claude plugin validate` warns about it).
    expect(manifest.hooks?.Stop).toHaveLength(1);
    const entries = manifest.hooks!.Stop![0]!.hooks ?? [];
    expect(entries.length).toBe(1);
    const hook = entries[0]!;
    expect(hook.type).toBe('command');
    // Exec form: a binary plus an argv array, never shell text.
    expect(hook.command).toBe('kit');
    expect(hook.args).toEqual(['stop-gate', '--stop-hook']);
    // Bounded: the default Stop timeout is 600s; keep it explicit.
    expect(hook.timeout).toBe(600);
  });

  it('records the session baseline at SessionStart in exec form (ADR-0052)', async () => {
    const manifest = JSON.parse(await fs.readFile(path.join(hooksDir, 'hooks.json'), 'utf8')) as {
      hooks?: { SessionStart?: MatcherGroup[] };
    };
    expect(manifest.hooks?.SessionStart).toHaveLength(1);
    const entries = manifest.hooks!.SessionStart![0]!.hooks ?? [];
    expect(entries.length).toBe(1);
    expect(entries[0]!.type).toBe('command');
    expect(entries[0]!.command).toBe('kit');
    expect(entries[0]!.args).toEqual(['stop-gate', '--session-start']);
    expect(entries[0]!.timeout).toBe(600);
    // Only a new session has a starting point: resume, clear, compact and fork
    // would record the agent's own edits as pre-existing.
    expect((entries[0] as { matcher?: unknown }).matcher).toBe('startup');
  });

  it('ships plugin.json with the required fields', async () => {
    const plugin = JSON.parse(
      await fs.readFile(path.join(pluginRoot, '.claude-plugin', 'plugin.json'), 'utf8'),
    ) as { name?: unknown; version?: unknown; description?: unknown; types?: unknown };
    expect(plugin.name).toBe('stop-gate');
    expect(typeof plugin.version).toBe('string');
    expect(typeof plugin.description).toBe('string');
    // The types file must exist even though it declares no state keys.
    const typesPath = path.resolve(pluginRoot, String(plugin.types));
    await expect(fs.access(typesPath)).resolves.toBeUndefined();
  });

  it('declares capabilities that match what the plugin does (classic process hook only)', async () => {
    const caps = JSON.parse(
      await fs.readFile(path.join(pluginRoot, '.claude-plugin', 'capabilities.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect(caps['id']).toBe('stop-gate');
    expect(caps['hooks']).toEqual(['Stop', 'SessionStart']);
    // The hook spawns the kit as a subprocess — the one capability it needs.
    expect(caps['processExecution']).toBe(true);
    // No host state, no network, no tool-call or model modification.
    expect(caps['networkAccess']).toBe(false);
    expect(caps['modifiesToolCalls']).toBe(false);
    expect(caps['modifiesModels']).toBe(false);
    expect(caps['apiAccess']).toEqual([]);
  });

  it('declares no mods register module (classic hook only, no .ts hook module)', async () => {
    const manifest = JSON.parse(await fs.readFile(path.join(hooksDir, 'hooks.json'), 'utf8')) as {
      modules?: unknown;
    };
    // stop-gate deliberately ships NO register.ts: the mods API's
    // turn.complete is observe-only and cannot block, so the gate runs
    // as a classic command hook out-of-process instead.
    expect(manifest.modules).toBeUndefined();
    await expect(fs.access(path.join(hooksDir, 'register.ts'))).rejects.toThrow();
  });

  it('is independently installable: the shipped surface (hooks/ + policies/) has no workspace imports', async () => {
    // The host loads hooks/ and policies/ (tests are not shipped);
    // like the mods plugins, every import there must be a relative path
    // or the ambient 'claude-code' types — never a workspace package.
    const files: string[] = [];
    const walk = async (dir: string): Promise<void> => {
      for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === 'dist') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) await walk(full);
        else if (entry.name.endsWith('.ts')) files.push(full);
      }
    };
    await walk(path.join(pluginRoot, 'hooks'));
    await walk(path.join(pluginRoot, 'policies'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = await fs.readFile(file, 'utf8');
      const specifiers = [...source.matchAll(/(?:from\s*|import\s*)(['"])([^'"]+)\1/g)].map(
        (m) => m[2] as string,
      );
      const forbidden = specifiers.filter(
        (spec) => !spec.startsWith('.') && !spec.startsWith('/') && spec !== 'claude-code',
      );
      expect(
        forbidden,
        `${path.relative(pluginRoot, file)} imports ${forbidden.join(', ')}`,
      ).toEqual([]);
    }
  });
});
