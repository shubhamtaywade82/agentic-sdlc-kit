// packages/core/src/project-profile/profiles.test.ts
import { describe, expect, it } from 'vitest';
import type { RepositoryScan } from '@agentic-sdlc-kit/contracts';
import {
  PROFILE_CATALOG,
  PROFILES_BY_ID,
  PROFILE_IDS,
  getProfile,
  proposeProfileForScan,
} from './profiles.js';

function scanWith(stacks: string[]): RepositoryScan {
  return {
    root: '/tmp/example',
    detectedStacks: stacks,
    packageManagers: [],
    entryPoints: [],
    testFrameworks: [],
    hasMigrations: false,
    hasCi: false,
    agentInstructionFiles: [],
    git: { isRepo: true, branch: 'main', dirty: false, headSha: '' },
  };
}

describe('PROFILE_CATALOG', () => {
  it('contains exactly the plan D2 initial profiles', () => {
    expect([...PROFILE_IDS]).toEqual([
      'node-typescript-sdk',
      'ruby-gem',
      'rails-app',
      'rails-api',
      'nextjs-workbench',
      'trading-app-node',
      'trading-app-ruby',
      'agent-runtime-ts',
      'agent-runtime-ruby',
      'monorepo',
      'generic',
    ]);
  });

  it('has unique ids, a definition for every id, and non-empty summaries', () => {
    expect(PROFILE_CATALOG.length).toBe(PROFILE_IDS.length);
    for (const id of PROFILE_IDS) {
      const def = PROFILES_BY_ID.get(id);
      expect(def, `missing definition for ${id}`).toBeDefined();
      expect(def?.summary.length ?? 0).toBeGreaterThan(0);
      expect(def?.concerns.length ?? 0).toBeGreaterThan(0);
    }
  });

  it('marks profiles with verified consumer onboarding as supported (plan D2)', () => {
    const supported = PROFILE_CATALOG.filter((p) => p.status === 'supported').map((p) => p.id);
    expect(supported).toEqual([
      'node-typescript-sdk',
      'ruby-gem',
      'nextjs-workbench',
      'agent-runtime-ts',
      'agent-runtime-ruby',
      'monorepo',
      'generic',
    ]);
  });

  it('keeps every definition consistent with the profile schema kinds', () => {
    for (const def of PROFILE_CATALOG) {
      // kind must be a valid ProjectKind by construction; check kebab-case ids
      expect(def.id).toMatch(/^[a-z][a-z0-9-]*$/);
      expect(def.stacks.every((s) => /^[a-z][a-z0-9-]*$/.test(s) || s === '')).toBe(true);
    }
  });

  it('getProfile throws on an unknown id', () => {
    expect(() => getProfile('does-not-exist' as never)).toThrow();
  });
});

describe('proposeProfileForScan', () => {
  it('proposes rails-app for a Rails stack', () => {
    expect(proposeProfileForScan(scanWith(['ruby-rails']))).toBe('rails-app');
  });

  it('proposes ruby-gem for plain Ruby', () => {
    expect(proposeProfileForScan(scanWith(['ruby']))).toBe('ruby-gem');
  });

  it('proposes nextjs-workbench for React and Next.js stacks', () => {
    expect(proposeProfileForScan(scanWith(['nextjs']))).toBe('nextjs-workbench');
    expect(proposeProfileForScan(scanWith(['react', 'node-typescript']))).toBe('nextjs-workbench');
  });

  it('proposes nextjs-workbench for the react-typescript stack the detector emits for a React repo', () => {
    // The detector emits react-typescript, not react. A React-only repo must not fall through to
    // the node-typescript-sdk library profile (ADR-0053).
    expect(proposeProfileForScan(scanWith(['react-typescript']))).toBe('nextjs-workbench');
  });

  it('proposes node-typescript-sdk for a plain TypeScript project', () => {
    expect(proposeProfileForScan(scanWith(['node-typescript']))).toBe('node-typescript-sdk');
  });

  it('falls back to generic, which requires explicit confirmation', () => {
    expect(proposeProfileForScan(scanWith(['python']))).toBe('generic');
    expect(proposeProfileForScan(scanWith([]))).toBe('generic');
  });
});
