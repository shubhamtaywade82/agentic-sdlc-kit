import { describe, expect, it } from 'vitest';

import type { ComponentTask } from '@agentic-sdlc-kit/contracts';

import { isStalePrecondition, planComponentTasks, preconditionDigest } from './component-task.js';

const REV = { head: 'a'.repeat(40), fp: 'sha256:' + 'b'.repeat(64) };

function task(id: string, deps: string[] = []): ComponentTask {
  return {
    id,
    workstreamId: 'ws',
    componentId: 'c',
    repositoryId: 'r',
    kind: 'read',
    preconditionDigest: preconditionDigest(REV.head, REV.fp),
    attemptId: `attempt-${id}`,
    dependencies: deps,
    status: 'pending',
    artifacts: [],
    limitations: [],
  };
}

describe('planComponentTasks', () => {
  it('orders dependencies first', () => {
    const r = planComponentTasks([task('b', ['a']), task('a')]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.tasks.map((t) => t.id)).toEqual(['a', 'b']);
  });

  it('detects cycles', () => {
    const r = planComponentTasks([task('a', ['b']), task('b', ['a'])]);
    expect(r.ok).toBe(false);
  });

  it('handles empty input', () => {
    const r = planComponentTasks([]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.tasks).toEqual([]);
  });
});

describe('isStalePrecondition', () => {
  it('not stale when digest matches', () => {
    const t = task('x');
    const stale = isStalePrecondition({
      task: t,
      currentHeadSha: REV.head,
      currentTreeFingerprint: REV.fp,
    });
    expect(stale).toBe(false);
  });

  it('stale when head differs', () => {
    const t = task('x');
    const stale = isStalePrecondition({
      task: t,
      currentHeadSha: 'c'.repeat(40),
      currentTreeFingerprint: REV.fp,
    });
    expect(stale).toBe(true);
  });
});
