import { describe, expect, it } from 'vitest';
import { deriveKind, generateProfile } from './generator.js';
import type { RepositoryScan } from '@agentic-sdlc-kit/contracts';

const baseScan = (overrides: Partial<RepositoryScan> = {}): RepositoryScan => ({
  root: '/repo/fixture-node-fullstack',
  detectedStacks: ['node-typescript'],
  packageManagers: ['pnpm'],
  entryPoints: ['src/index.ts'],
  testFrameworks: ['vitest'],
  hasMigrations: false,
  hasCi: true,
  agentInstructionFiles: [],
  git: { isRepo: true, branch: 'main', dirty: false, headSha: '0'.repeat(40) },
  ...overrides,
});

describe('generateProfile', () => {
  it('generates a valid profile for a node-typescript scan', () => {
    const r = generateProfile(baseScan());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.name).toBe('fixture-node-fullstack');
      expect(r.value.stack).toEqual(['node-typescript']);
      expect(r.value.commands.test).toEqual([['pnpm', 'test']]);
      expect(r.value.commands.build).toEqual([['pnpm', 'build']]);
      expect(r.value.schemaVersion).toBe(1);
    }
  });

  it('omits Node commands whose script the package.json does not declare', () => {
    const r = generateProfile(
      baseScan({ packageManagers: ['npm'], packageScripts: ['test', 'build'] }),
    );
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.commands.build).toEqual([['npm', 'run', 'build']]);
    expect(r.value.commands.lint).toBeUndefined();
    expect(r.value.commands.typecheck).toBeUndefined();
  });

  it('keeps every Node command when the scan has no script list', () => {
    const r = generateProfile(baseScan({ packageManagers: ['npm'] }));
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.commands.typecheck).toEqual([['npm', 'run', 'typecheck']]);
  });

  it('sets the conservative project kind (ADR-ECO-006)', () => {
    const r = generateProfile(baseScan());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.kind).toBe('generic');
  });

  it('sets kind application for a Rails scan', () => {
    const r = generateProfile(
      baseScan({ root: '/repo/fixture-rails-api', detectedStacks: ['ruby-rails'] }),
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.kind).toBe('application');
  });

  it('selects Rails Flow Explorer code intelligence for a Rails scan only', () => {
    const rails = generateProfile(baseScan({ detectedStacks: ['ruby-rails'] }));
    expect(rails.ok && rails.value.codeIntelligence?.provider).toBe('rails-flow-explorer');
    expect(rails.ok && rails.value.codeIntelligence?.failOpen).toBe(true);
    const plain = generateProfile(baseScan({ detectedStacks: ['ruby'] }));
    expect(plain.ok && plain.value.codeIntelligence).toBeUndefined();
  });

  it('returns DISCOVERY_FAILED when no stacks are detected', () => {
    const r = generateProfile(baseScan({ detectedStacks: [] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('DISCOVERY_FAILED');
  });

  it('derives the project name from the root path', () => {
    const r = generateProfile(baseScan({ root: '/home/user/My-Cool_App/' }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.name).toBe('my-cool-app');
  });

  it('generates node:test command when node:test is detected', () => {
    const r = generateProfile(baseScan({ testFrameworks: ['node:test'] }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.commands.test).toEqual([['node', '--test']]);
    }
  });

  it('handles unknown primary stack by producing an empty commands map (still valid)', () => {
    const r = generateProfile(baseScan({ detectedStacks: ['unknown-stack'] }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.commands).toEqual({});
  });

  it('derives only the test command for a plain ruby scan (rubocop not confirmed)', () => {
    const r = generateProfile(
      baseScan({
        root: '/repo/fixture-ruby-rspec',
        detectedStacks: ['ruby'],
        packageManagers: ['bundler'],
        testFrameworks: ['rspec'],
      }),
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.commands.test).toEqual([['bundle', 'exec', 'rspec']]);
      expect(r.value.commands.lint).toBeUndefined();
    }
  });

  it('derives only the test command for a ruby-rails scan (rubocop not confirmed)', () => {
    const r = generateProfile(
      baseScan({
        root: '/repo/fixture-rails-api',
        detectedStacks: ['ruby-rails'],
        packageManagers: ['bundler'],
        testFrameworks: ['rspec'],
        hasMigrations: true,
      }),
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.commands.test).toEqual([['bundle', 'exec', 'rspec']]);
      expect(r.value.commands.lint).toBeUndefined();
    }
  });

  it('never throws on malformed input shape (scan is well-formed but weird)', () => {
    const weird = baseScan({ root: '/' });
    const r = generateProfile(weird);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.name).toBe('unnamed-project');
  });
});

describe('deriveKind', () => {
  it('maps a Rails stack to application', () => {
    expect(deriveKind(baseScan({ detectedStacks: ['ruby-rails'] }))).toBe('application');
  });

  it('stays generic for stacks it cannot classify (node, ruby, react)', () => {
    expect(deriveKind(baseScan({ detectedStacks: ['node-typescript'] }))).toBe('generic');
    expect(deriveKind(baseScan({ detectedStacks: ['ruby'] }))).toBe('generic');
    expect(deriveKind(baseScan({ detectedStacks: ['react'] }))).toBe('generic');
  });
});
