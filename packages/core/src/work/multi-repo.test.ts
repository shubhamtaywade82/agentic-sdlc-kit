// packages/core/src/work/multi-repo.test.ts

import { describe, expect, it } from 'vitest';
import { buildMultiRepoContext, summarizeMultiRepoContext } from './multi-repo.js';

describe('buildMultiRepoContext', () => {
  it('aggregates multiple repos into one context', () => {
    const ctx = buildMultiRepoContext({
      requestId: 'req-1',
      repositories: [
        {
          name: 'repo-a',
          path: '/tmp/repo-a',
          branch: 'main',
          headSha: 'abc123',
          dirty: false,
          activeRuns: [],
          treeFingerprint: 'abc123',
          stacks: ['node-typescript'],
          conventions: ['pnpm'],
          existingArtifacts: [],
          selectedCapabilities: [],
          limitations: [],
        },
        {
          name: 'repo-b',
          path: '/tmp/repo-b',
          branch: 'main',
          headSha: 'def456',
          dirty: true,
          activeRuns: ['run-1'],
          treeFingerprint: 'def456',
          stacks: ['ruby-rails'],
          conventions: ['rspec'],
          existingArtifacts: [],
          selectedCapabilities: [],
          limitations: [],
        },
      ],
    });

    expect(ctx.requestId).toBe('req-1');
    expect(ctx.repositories).toHaveLength(2);
    expect(ctx.repositories[0].name).toBe('repo-a');
    expect(ctx.repositories[1].name).toBe('repo-b');
  });

  it('handles single repo', () => {
    const ctx = buildMultiRepoContext({
      requestId: 'req-2',
      repositories: [
        {
          name: 'solo',
          path: '/tmp/solo',
          branch: 'main',
          headSha: 'aaa',
          dirty: false,
          activeRuns: [],
          treeFingerprint: 'aaa',
          stacks: [],
          conventions: [],
        },
      ],
    });

    expect(ctx.repositories).toHaveLength(1);
  });
});

describe('summarizeMultiRepoContext', () => {
  it('produces a summary string', () => {
    const ctx = buildMultiRepoContext({
      requestId: 'req-3',
      repositories: [
        {
          name: 'repo-a',
          path: '/tmp/repo-a',
          branch: 'main',
          headSha: 'abc',
          dirty: false,
          activeRuns: [],
          treeFingerprint: 'abc',
          stacks: ['node-typescript'],
          conventions: [],
        },
      ],
    });

    const summary = summarizeMultiRepoContext(ctx);
    expect(typeof summary).toBe('string');
    expect(summary.length).toBeGreaterThan(0);
  });
});