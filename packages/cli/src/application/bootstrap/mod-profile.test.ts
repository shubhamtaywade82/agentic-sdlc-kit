import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ModProfileError,
  applyModProfile,
  availablePresets,
  loadPreset,
  presetForStacks,
  presetsDir,
  type ClaudeRunner,
} from './mod-profile.js';

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

/** A marketplace folder whose presets/ holds the given preset files. */
function marketplace(presets: Record<string, unknown>): string {
  const root = mkdtempSync(path.join(tmpdir(), 'kit-mods-'));
  dirs.push(root);
  mkdirSync(path.join(root, 'presets'));
  for (const [name, body] of Object.entries(presets)) {
    writeFileSync(path.join(root, 'presets', `${name}.json`), JSON.stringify(body));
  }
  return root;
}

/** A `claude` stand-in: answers list commands from fixtures and records every call. */
function fakeClaude(lists: { marketplaces?: unknown; plugins?: unknown }): {
  run: ClaudeRunner;
  calls: string[];
} {
  const calls: string[] = [];
  const run: ClaudeRunner = (args) => {
    calls.push(args.join(' '));
    if (args.join(' ') === 'plugin marketplace list --json')
      return JSON.stringify(lists.marketplaces ?? []);
    if (args.join(' ') === 'plugin list --json') return JSON.stringify(lists.plugins ?? []);
    return '';
  };
  return { run, calls };
}

describe('presetsDir', () => {
  it('finds the presets folder of the installed agentic-mods marketplace', () => {
    const { run } = fakeClaude({
      marketplaces: [{ name: 'other' }, { name: 'agentic-mods', installLocation: '/m' }],
    });
    expect(presetsDir(run)).toBe(path.join('/m', 'presets'));
  });

  it('refuses when the marketplace is not added', () => {
    const { run } = fakeClaude({ marketplaces: [{ name: 'other', installLocation: '/o' }] });
    expect(() => presetsDir(run)).toThrow(/marketplace add shubhamtaywade82\/agentic-mods/);
  });

  it('refuses a marketplace location that is not absolute', () => {
    const { run } = fakeClaude({
      marketplaces: [{ name: 'agentic-mods', installLocation: 'relative/mods' }],
    });
    expect(() => presetsDir(run)).toThrow(ModProfileError);
    expect(() => presetsDir(run)).toThrow(/not absolute/);
  });

  it('refuses an empty marketplace location', () => {
    const { run } = fakeClaude({ marketplaces: [{ name: 'agentic-mods', installLocation: '' }] });
    expect(() => presetsDir(run)).toThrow(/not absolute/);
  });

  it('refuses output that is not a JSON list', () => {
    expect(() => presetsDir(() => 'not json')).toThrow(ModProfileError);
    expect(() => presetsDir(() => '{}')).toThrow(/JSON list/);
  });
});

describe('loadPreset', () => {
  it('reads the mods a preset lists', () => {
    const dir = path.join(
      marketplace({ essential: { id: 'essential', mods: ['evidence-gate', 'sdlc-guard'] } }),
      'presets',
    );
    expect(loadPreset(dir, 'essential')).toEqual(['evidence-gate', 'sdlc-guard']);
  });

  it('names the offered presets when the preset is unknown', () => {
    const dir = path.join(marketplace({ essential: { mods: [] }, go: { mods: [] } }), 'presets');
    expect(() => loadPreset(dir, 'nope')).toThrow(
      "unknown preset 'nope'; agentic-mods offers: essential, go",
    );
  });

  it('refuses a preset name with path parts', () => {
    const root = marketplace({});
    writeFileSync(path.join(root, 'outside.json'), JSON.stringify({ mods: ['x'] }));
    expect(() => loadPreset(path.join(root, 'presets'), '../outside')).toThrow(/unknown preset/);
  });

  it('refuses a mods list that is not plain mod names', () => {
    const dir = path.join(
      marketplace({ bad: { mods: ['--scope', 'project'] }, none: {} }),
      'presets',
    );
    expect(() => loadPreset(dir, 'bad')).toThrow(/no valid "mods" list/);
    expect(() => loadPreset(dir, 'none')).toThrow(/no valid "mods" list/);
  });
});

describe('presetForStacks', () => {
  const offered = availablePresets(
    path.join(marketplace({ essential: {}, 'node-typescript': {}, rails: {}, go: {} }), 'presets'),
  );

  it('picks the preset named after a stack or its framework part', () => {
    expect(presetForStacks(['node-typescript'], offered)).toBe('node-typescript');
    expect(presetForStacks(['ruby-rails'], offered)).toBe('rails');
  });

  it('lets a later stack win over the Node stack the scanner lists first', () => {
    expect(presetForStacks(['node-typescript', 'ruby-rails'], offered)).toBe('rails');
    expect(presetForStacks(['node', 'go'], offered)).toBe('go');
  });

  it('falls back to essential when no preset fits', () => {
    expect(presetForStacks(['react-typescript'], offered)).toBe('essential');
    expect(presetForStacks([], offered)).toBe('essential');
  });
});

describe('applyModProfile', () => {
  const dir = (): string =>
    path.join(
      marketplace({ essential: { mods: ['evidence-gate', 'sdlc-guard', 'secret-guard'] } }),
      'presets',
    );
  const plugins = [
    { id: 'sdlc-guard@agentic-mods', enabled: false },
    { id: 'secret-guard@agentic-mods', enabled: true },
    { id: 'turn-replay@agentic-mods', enabled: true },
  ];

  it('installs missing mods, enables disabled ones and turns nothing off', () => {
    const { run, calls } = fakeClaude({ plugins });
    expect(applyModProfile(dir(), 'essential', { dryRun: false, run })).toEqual({
      installed: ['evidence-gate@agentic-mods'],
      enabled: ['sdlc-guard@agentic-mods'],
      unchanged: ['secret-guard@agentic-mods'],
    });
    expect(calls).toEqual([
      'plugin list --json',
      'plugin install evidence-gate@agentic-mods',
      'plugin enable sdlc-guard@agentic-mods',
    ]);
  });

  it('changes nothing on a dry run', () => {
    const { run, calls } = fakeClaude({ plugins });
    expect(applyModProfile(dir(), 'essential', { dryRun: true, run }).installed).toEqual([
      'evidence-gate@agentic-mods',
    ]);
    expect(calls).toEqual(['plugin list --json']);
  });
});

/** The message a call throws, or '' when it does not throw. */
function messageOf(call: () => unknown): string {
  try {
    call();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return '';
}

describe('loadPreset error text from marketplace files', () => {
  it('escapes control characters in a preset parse error', () => {
    const dir = path.join(marketplace({}), 'presets');
    writeFileSync(path.join(dir, 'bad.json'), '\u001b{');
    const message = messageOf(() => loadPreset(dir, 'bad'));
    expect(message).toMatch(/^cannot read preset/);
    expect(message).not.toContain('\u001b');
    expect(message).toContain('\\u001b');
  });

  it('escapes control characters in the names it offers', () => {
    const dir = path.join(marketplace({ 'a\u001bb': { mods: [] } }), 'presets');
    const message = messageOf(() => loadPreset(dir, 'nope'));
    expect(message).toMatch(/offers: /);
    expect(message).not.toContain('\u001b');
    expect(message).toContain('\\u001b');
  });
});
