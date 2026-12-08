// packages/core/src/project-profile/rails-reuse-gate.test.ts
import { describe, expect, it } from 'vitest';
import type { RepositoryScan } from '@agentic-sdlc-kit/contracts';
import { generateProfile } from './generator.js';

const scanFor = (detectedStacks: string[]): RepositoryScan => ({
  root: '/repo/shop',
  detectedStacks,
  packageManagers: ['bundler'],
  entryPoints: [],
  testFrameworks: ['rspec'],
  hasMigrations: false,
  hasCi: false,
  agentInstructionFiles: [],
  git: { isRepo: true, branch: 'main', dirty: false, headSha: '0'.repeat(40) },
});

function profileFor(stacks: string[]) {
  const r = generateProfile(scanFor(stacks));
  if (!r.ok) throw new Error('profile generation failed');
  return r.value;
}

describe('Rails profiles require Reuse Decisions', () => {
  it('sets reuseDecisions.required for a Rails repository, whatever its stack order', () => {
    expect(profileFor(['ruby-rails']).reuseDecisions).toEqual({ required: true });
    expect(profileFor(['node-typescript', 'ruby-rails']).reuseDecisions).toEqual({
      required: true,
    });
  });

  it('leaves the requirement off for a repository without Rails', () => {
    expect(profileFor(['node-typescript']).reuseDecisions).toBeUndefined();
  });
});
