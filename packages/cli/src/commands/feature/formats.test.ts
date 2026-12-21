// packages/cli/src/commands/feature/formats.test.ts
import { describe, expect, it } from 'vitest';
import { statusText } from './formats.js';

const completed = (taskId: string) => ({
  taskId,
  phase: 'completed',
  records: [{}, {}, {}, {}],
});

describe('statusText (#401)', () => {
  it('names a completed task whose final check is stale, and points its next action at that refactor', () => {
    const out = statusText(
      'FEATURE-001',
      [completed('TASK-001'), completed('TASK-002')],
      ['TASK-001'],
    );
    expect(out).toContain('TASK-001: completed (4 record(s)) — final check stale');
    expect(out).toContain('TASK-002: completed (4 record(s))');
    expect(out).toContain('Next action: kit feature FEATURE-001 refactor TASK-001');
    expect(out).not.toContain('kit feature FEATURE-001 verify');
  });

  it('keeps the verify next action when no completed task is stale', () => {
    const out = statusText('FEATURE-001', [completed('TASK-001'), completed('TASK-002')], []);
    expect(out).toContain('All tasks complete. Next action: kit feature FEATURE-001 verify');
    expect(out).not.toContain('final check stale');
  });
});
