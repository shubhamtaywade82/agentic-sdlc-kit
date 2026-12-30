// plugins/sdlc-guard/tests/write-guard.test.ts
//
// Control-plane write rule (kit trust P0, approved design): agent writes to kit-owned state are
// governed. Interactive: ask. Non-interactive: deny. Plan and spec writes are free until the
// feature's criteria lock exists, and governed after it.
import { describe, expect, it } from 'vitest';
import {
  decideControlPlaneWrite,
  featureOfPath,
  normalizeRelative,
  repoRelative,
} from '../policies/write-guard';

const INTERACTIVE = { interactive: true };
const HEADLESS = { interactive: false };

describe('control-plane write: Claude settings', () => {
  it('asks before an agent writes the project settings file when interactive', () => {
    expect(decideControlPlaneWrite('.claude/settings.json', INTERACTIVE, false).kind).toBe('ask');
  });

  it('denies a write to the local settings file when headless', () => {
    expect(decideControlPlaneWrite('.claude/settings.local.json', HEADLESS, false).kind).toBe('deny');
  });

  it('governs the user settings file outside the repository', () => {
    expect(decideControlPlaneWrite('/home/u/.claude/settings.json', HEADLESS, false, true).kind).toBe('deny');
  });

  it('resolves .. before matching, so a settings file reached through a parent segment is still governed', () => {
    expect(decideControlPlaneWrite('/home/u/x/../.claude/settings.json', HEADLESS, false, true).kind).toBe('deny');
  });

  it('names KIT_STATE_DIR in the reason, so the person sees what the write can do', () => {
    const decision = decideControlPlaneWrite('.claude/settings.json', INTERACTIVE, false);
    expect(decision.kind).toBe('ask');
    if (decision.kind === 'ask') expect(decision.reason).toContain('KIT_STATE_DIR');
  });

  it('leaves other files under .claude alone', () => {
    expect(decideControlPlaneWrite('.claude/commands/review.md', HEADLESS, false).kind).toBe('allow');
  });
});

describe('control-plane write: global config location', () => {
  it('does not treat a repository file named agentic-sdlc-kit/config.yml as the global config', () => {
    expect(decideControlPlaneWrite('packages/x/agentic-sdlc-kit/config.yml', HEADLESS, false, false).kind).toBe('allow');
  });

  it('still denies the global config when the write lands outside the repository', () => {
    expect(decideControlPlaneWrite('/home/u/.config/agentic-sdlc-kit/config.yml', HEADLESS, false, true).kind).toBe('deny');
  });
});

describe('control-plane write: kit-owned state', () => {
  it('asks before an agent writes under .ai-kit/ when interactive', () => {
    expect(decideControlPlaneWrite('.ai-kit/state/review-runs/R1.json', INTERACTIVE, false).kind).toBe('ask');
  });

  it('denies the same write when non-interactive (fail closed)', () => {
    const decision = decideControlPlaneWrite('.ai-kit/state/review-runs/R1.json', HEADLESS, false);
    expect(decision.kind).toBe('deny');
    if (decision.kind === 'deny') expect(decision.reason).toMatch(/sdlc-guard/);
  });

  it('does not treat a sibling directory with the same prefix as control-plane state', () => {
    expect(decideControlPlaneWrite('.ai-kitty/notes.md', INTERACTIVE, false).kind).toBe('allow');
  });

  it('governs a criteria lock file wherever it is, even before any lock exists', () => {
    expect(decideControlPlaneWrite('docs/plans/F-1/criteria-lock.json', INTERACTIVE, false).kind).toBe('ask');
    expect(decideControlPlaneWrite('docs/plans/F-1/criteria-lock.json', HEADLESS, false).kind).toBe('deny');
  });
});

describe('control-plane write: kit-owned state outside the session directory', () => {
  it('governs a .ai-kit directory reached through a climb out of the session directory', () => {
    expect(decideControlPlaneWrite('../../../.ai-kit/state/x.json', HEADLESS, false, true).kind).toBe('deny');
  });

  it('asks about an absolute .ai-kit path outside the session directory', () => {
    expect(decideControlPlaneWrite('/work/repo/.ai-kit/state/x.json', INTERACTIVE, false, true).kind).toBe('ask');
  });

  it('leaves other outside paths alone, including a sibling with the same prefix', () => {
    expect(decideControlPlaneWrite('/work/repo/notes.md', HEADLESS, false, true).kind).toBe('allow');
    expect(decideControlPlaneWrite('/work/repo/.ai-kitty/x', HEADLESS, false, true).kind).toBe('allow');
  });
});

describe('control-plane write: plans and specs are free until the criteria lock', () => {
  it('allows a plan write before the feature is locked', () => {
    expect(decideControlPlaneWrite('docs/plans/F-1/plan.json', INTERACTIVE, false).kind).toBe('allow');
  });

  it('asks for a plan write after the feature is locked, and denies it headless', () => {
    expect(decideControlPlaneWrite('docs/plans/F-1/plan.json', INTERACTIVE, true).kind).toBe('ask');
    expect(decideControlPlaneWrite('docs/plans/F-1/plan.json', HEADLESS, true).kind).toBe('deny');
  });

  it('allows a spec write before the lock and governs it after', () => {
    const spec = 'docs/specifications/features/F-1/spec.json';
    expect(decideControlPlaneWrite(spec, INTERACTIVE, false).kind).toBe('allow');
    expect(decideControlPlaneWrite(spec, INTERACTIVE, true).kind).toBe('ask');
  });
});

describe('control-plane write: unrelated paths', () => {
  it('allows ordinary source files whatever the lock state', () => {
    expect(decideControlPlaneWrite('app/models/user.rb', INTERACTIVE, true).kind).toBe('allow');
  });
});

describe('path normalization', () => {
  it('collapses .. so a traversal cannot reach .ai-kit/ under another name', () => {
    expect(normalizeRelative('docs/../.ai-kit/state.json')).toBe('.ai-kit/state.json');
    expect(decideControlPlaneWrite(normalizeRelative('docs/../.ai-kit/x') ?? '', INTERACTIVE, false).kind).toBe('ask');
  });

  it('returns undefined for a path that escapes the repository', () => {
    expect(normalizeRelative('../outside.txt')).toBeUndefined();
    expect(normalizeRelative('a/../../outside.txt')).toBeUndefined();
  });

  it('makes an absolute path under the repository root relative, and leaves outside paths unresolved', () => {
    expect(repoRelative('/home/u/proj', '/home/u/proj/.ai-kit/x')).toBe('.ai-kit/x');
    expect(repoRelative('/home/u/proj/', '/home/u/proj/.ai-kit/x')).toBe('.ai-kit/x');
    expect(repoRelative('/home/u/proj', '/elsewhere/.ai-kit/x')).toBeUndefined();
    expect(repoRelative('/home/u/proj', 'app/x.rb')).toBe('app/x.rb');
    // Resolves inside the repo, so it must still be governed (a plain prefix check would miss it).
    expect(repoRelative('/home/u/proj', '/home/u/proj/../proj/.ai-kit/x')).toBe('.ai-kit/x');
    expect(repoRelative('/home/u/proj', '/home/u/proj/../other/.ai-kit/x')).toBeUndefined();
  });

  it('reads the feature id from a plan or spec path only', () => {
    expect(featureOfPath('docs/plans/F-1/plan.json')).toBe('F-1');
    expect(featureOfPath('docs/specifications/features/F-1/spec.json')).toBe('F-1');
    expect(featureOfPath('docs/other/F-1/x.md')).toBeUndefined();
    expect(featureOfPath('app/models/user.rb')).toBeUndefined();
  });
});
