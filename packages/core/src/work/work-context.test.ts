// packages/core/src/work/work-context.test.ts

import { describe, expect, it } from 'vitest';
import { buildWorkContext } from './work-context.js';

describe('buildWorkContext', () => {
  it('builds a context from repository state', () => {
    const ctx = buildWorkContext({
      requestId: 'req-001',
      repositoryName: 'my-app',
      repositoryPath: '/path/to/app',
      branch: 'main',
      headSha: 'abc123',
      dirty: false,
      activeRuns: [],
      treeFingerprint: 'fp-123',
      stacks: ['node-typescript'],
      conventions: ['eslint', 'prettier'],
    });

    expect(ctx.requestId).toBe('req-001');
    expect(ctx.repositories[0].name).toBe('my-app');
    expect(ctx.repositories[0].dirty).toBe(false);
    expect(ctx.repositories[0].stacks).toContain('node-typescript');
    expect(ctx.currentProgress.status).toBe('ready');
    expect(ctx.limitations).toHaveLength(0);
  });

  it('marks active when runs are in progress', () => {
    const ctx = buildWorkContext({
      requestId: 'req-002',
      repositoryName: 'my-app',
      repositoryPath: '/path/to/app',
      branch: 'feature/x',
      headSha: 'def456',
      dirty: true,
      activeRuns: ['run-001'],
      treeFingerprint: 'fp-456',
      stacks: ['node-typescript'],
      conventions: [],
    });

    expect(ctx.currentProgress.status).toBe('active');
    expect(ctx.repositories[0].dirty).toBe(true);
    expect(ctx.repositories[0].activeRuns).toContain('run-001');
  });

  it('includes artifacts, standards, and limitations', () => {
    const ctx = buildWorkContext({
      requestId: 'req-003',
      repositoryName: 'my-app',
      repositoryPath: '/path/to/app',
      branch: 'main',
      headSha: 'abc123',
      dirty: false,
      activeRuns: [],
      treeFingerprint: 'fp-789',
      stacks: [],
      conventions: [],
      existingArtifacts: [{ id: 'spec-1', type: 'spec', path: 'docs/spec.md', repository: 'my-app' }],
      projectStandards: [{ id: 'lint', name: 'ESLint', type: 'lint', source: '.eslintrc', enforced: true }],
      limitations: [{ id: 'lim-1', type: 'missing-pack', description: 'No Ruby pack', impact: 'minor', degradable: true }],
    });

    expect(ctx.existingArtifacts).toHaveLength(1);
    expect(ctx.projectStandards).toHaveLength(1);
    expect(ctx.limitations).toHaveLength(1);
  });
});
