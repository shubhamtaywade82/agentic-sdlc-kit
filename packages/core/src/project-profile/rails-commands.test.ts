// packages/core/src/project-profile/rails-commands.test.ts
import { describe, expect, it } from 'vitest';
import type { RepositoryScan } from '@agentic-sdlc-kit/contracts';
import { generateProfile } from './generator.js';

const railsScan = (overrides: Partial<RepositoryScan> = {}): RepositoryScan => ({
  root: '/repo/shop',
  detectedStacks: ['ruby-rails'],
  packageManagers: ['bundler'],
  entryPoints: ['config/routes.rb'],
  testFrameworks: [],
  hasMigrations: true,
  hasCi: false,
  agentInstructionFiles: [],
  git: { isRepo: true, branch: 'main', dirty: false, headSha: '0'.repeat(40) },
  ...overrides,
});

function commandsFor(scan: RepositoryScan) {
  const r = generateProfile(scan);
  if (!r.ok) throw new Error('profile generation failed');
  return r.value.commands;
}

describe('Rails verification commands come from what the repository contains', () => {
  it('uses RSpec when the project has it', () => {
    expect(commandsFor(railsScan({ testFrameworks: ['rspec'] })).test).toEqual([
      ['bundle', 'exec', 'rspec'],
    ]);
  });

  it('uses bin/rails test for a Minitest project, never RSpec', () => {
    expect(commandsFor(railsScan({ testFrameworks: ['minitest'] })).test).toEqual([
      ['bin/rails', 'test'],
    ]);
  });

  it('prefers RSpec when both frameworks are present', () => {
    expect(commandsFor(railsScan({ testFrameworks: ['minitest', 'rspec'] })).test).toEqual([
      ['bundle', 'exec', 'rspec'],
    ]);
  });

  it('invents no test command when no framework is detected', () => {
    expect(commandsFor(railsScan({ testFrameworks: [] })).test).toBeUndefined();
  });

  it('adds RuboCop only when its configuration exists', () => {
    expect(
      commandsFor(railsScan({ testFrameworks: ['rspec'], lintTools: ['rubocop'] })).lint,
    ).toEqual([['bundle', 'exec', 'rubocop']]);
    expect(commandsFor(railsScan({ testFrameworks: ['rspec'] })).lint).toBeUndefined();
  });
});
