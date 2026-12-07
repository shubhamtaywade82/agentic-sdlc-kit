// packages/core/src/project-profile/rails-mixed-stack.test.ts
import { describe, expect, it } from 'vitest';
import type { RepositoryScan } from '@agentic-sdlc-kit/contracts';
import { generateProfile } from './generator.js';

// The stack detector lists the Node stack first when a package.json exists, then appends ruby-rails.
const mixedScan = (overrides: Partial<RepositoryScan> = {}): RepositoryScan => ({
  root: '/repo/shop',
  detectedStacks: ['node-typescript', 'ruby-rails'],
  packageManagers: ['npm', 'bundler'],
  entryPoints: ['config/routes.rb'],
  testFrameworks: ['rspec'],
  hasMigrations: true,
  hasCi: false,
  agentInstructionFiles: [],
  git: { isRepo: true, branch: 'main', dirty: false, headSha: '0'.repeat(40) },
  ...overrides,
});

function profileFor(scan: RepositoryScan) {
  const r = generateProfile(scan);
  if (!r.ok) throw new Error('profile generation failed');
  return r.value;
}

describe('a Rails repository with a Node frontend keeps Rails code intelligence and Rails verification', () => {
  it('keeps Rails code intelligence when ruby-rails is not the first stack', () => {
    expect(profileFor(mixedScan()).codeIntelligence?.provider).toBe('rails-flow-explorer');
  });

  it('runs the Rails tests, then the frontend tests, with npm', () => {
    expect(profileFor(mixedScan()).commands.test).toEqual([
      ['bundle', 'exec', 'rspec'],
      ['npm', 'test'],
    ]);
  });

  it('uses the pnpm frontend commands when pnpm is the frontend package manager', () => {
    expect(profileFor(mixedScan({ packageManagers: ['pnpm', 'bundler'] })).commands.test).toEqual([
      ['bundle', 'exec', 'rspec'],
      ['pnpm', 'test'],
    ]);
  });

  it('keeps the frontend build alongside the Rails tests', () => {
    expect(profileFor(mixedScan()).commands.build).toEqual([['npm', 'run', 'build']]);
  });

  it('runs RuboCop and the frontend lint, in order, when both are configured', () => {
    const lint = profileFor(mixedScan({ lintTools: ['rubocop'] })).commands.lint;
    expect(lint).toEqual([
      ['bundle', 'exec', 'rubocop'],
      ['npm', 'run', 'lint'],
    ]);
  });

  it('is unchanged for a Rails-only repository', () => {
    const commands = profileFor(
      mixedScan({ detectedStacks: ['ruby-rails'], packageManagers: ['bundler'] }),
    ).commands;
    expect(commands.test).toEqual([['bundle', 'exec', 'rspec']]);
    expect(commands.build).toBeUndefined();
  });
});
