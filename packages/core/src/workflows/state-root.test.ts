// packages/core/src/workflows/state-root.test.ts
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { kitStateRoot, resolveStateRoot } from './state-root.js';
import { featureRunPath } from './tdd-run-store.js';
import { journalPath, appendJournalEvent, readJournal } from './journal.js';

// A config home that does not exist, so a developer's real global config cannot change these assertions.
const NO_GLOBAL_CONFIG = { XDG_CONFIG_HOME: '/nonexistent/agentic-sdlc-kit-test' };

describe('kitStateRoot', () => {
  it('defaults to <root>/.ai-kit', () => {
    expect(kitStateRoot('/p/app', NO_GLOBAL_CONFIG)).toBe(path.resolve('/p/app', '.ai-kit'));
    expect(kitStateRoot('/p/app', { ...NO_GLOBAL_CONFIG, KIT_STATE_DIR: '' })).toBe(
      path.resolve('/p/app', '.ai-kit'),
    );
  });

  it('relocates under KIT_STATE_DIR with a per-root key', () => {
    const a = kitStateRoot('/p/app', { KIT_STATE_DIR: '/s' });
    const b = kitStateRoot('/q/app', { KIT_STATE_DIR: '/s' });
    expect(a.startsWith('/s/app-')).toBe(true);
    expect(a).not.toBe(b); // same basename, different roots must not collide
    expect(kitStateRoot('/p/app', { KIT_STATE_DIR: '/s' })).toBe(a); // deterministic
  });

  it('fails closed on a relative override', () => {
    expect(() => kitStateRoot('/p/app', { KIT_STATE_DIR: 'rel/dir' })).toThrow(/absolute/);
  });
});

describe('resolveStateRoot precedence: env, then global config, then default (AK-5)', () => {
  let xdg: string;
  let parent: string;
  beforeEach(async () => {
    xdg = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-precedence-xdg-'));
    parent = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-precedence-parent-'));
  });
  afterEach(async () => {
    await fs.rm(xdg, { recursive: true, force: true });
    await fs.rm(parent, { recursive: true, force: true });
  });

  const cfg = (extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
    XDG_CONFIG_HOME: xdg,
    ...extra,
  });
  const writeGlobal = async (text: string): Promise<void> => {
    const dir = path.join(xdg, 'agentic-sdlc-kit');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'config.yml'), text, 'utf8');
  };

  it('falls back to the repository default, and a missing global file changes nothing', () => {
    expect(resolveStateRoot('/p/app', cfg())).toEqual({
      root: path.resolve('/p/app', '.ai-kit'),
      source: 'default',
    });
  });

  it('uses stateDir from the global file, reporting the global-config source', async () => {
    await writeGlobal(`stateDir: ${parent}\n`);
    const resolved = resolveStateRoot('/p/app', cfg());
    expect(resolved.source).toBe('global-config');
    expect(resolved.root).toBe(kitStateRoot('/p/app', { KIT_STATE_DIR: parent }));
  });

  it('lets KIT_STATE_DIR override the global file, reporting the env source', async () => {
    await writeGlobal(`stateDir: ${parent}\n`);
    const resolved = resolveStateRoot('/p/app', cfg({ KIT_STATE_DIR: '/env/dir' }));
    expect(resolved.source).toBe('env');
    expect(resolved.root).toBe(kitStateRoot('/p/app', { KIT_STATE_DIR: '/env/dir' }));
  });

  it('does not read the global file when KIT_STATE_DIR is set, so a broken file cannot block the override', async () => {
    await writeGlobal('stateDir: relative\n');
    expect(resolveStateRoot('/p/app', cfg({ KIT_STATE_DIR: '/env/dir' })).source).toBe('env');
  });

  it('fails closed when the global file is invalid and no override is set', async () => {
    await writeGlobal('stateDir: relative\n');
    expect(() => kitStateRoot('/p/app', cfg())).toThrow(/is invalid/);
  });

  it('keeps the default when the global file sets no stateDir', async () => {
    await writeGlobal('{}\n');
    expect(resolveStateRoot('/p/app', cfg()).source).toBe('default');
  });
});

describe('machinery paths honour KIT_STATE_DIR', () => {
  let tmp: string;
  beforeEach(async () => {
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-state-root-'));
    process.env['KIT_STATE_DIR'] = path.join(tmp, 'state');
  });
  afterEach(async () => {
    delete process.env['KIT_STATE_DIR'];
    await fs.rm(tmp, { recursive: true, force: true });
  });

  it('routes run state and journal outside the project', () => {
    const root = path.join(tmp, 'proj');
    expect(featureRunPath(root, 'F-1').startsWith(path.join(tmp, 'state'))).toBe(true);
    expect(journalPath(root, 'F-1').startsWith(path.join(tmp, 'state'))).toBe(true);
  });

  it('journal append/read round-trips without creating .ai-kit in the project', async () => {
    const root = path.join(tmp, 'proj');
    await fs.mkdir(root);
    const res = await appendJournalEvent(root, {
      featureId: 'F-1',
      kind: 'workflow.started',
      actor: { kind: 'human' },
      payload: {},
    });
    expect(res.ok).toBe(true);
    const read = await readJournal(root, 'F-1');
    expect(read.ok && read.value.length).toBe(1);
    await expect(fs.stat(path.join(root, '.ai-kit'))).rejects.toThrow();
  });
});
