// packages/core/src/planning/likely-file-overlap.test.ts
import { describe, expect, it } from 'vitest';
import { findLikelyFileOverlaps } from './likely-file-overlap.js';

const task = (id: string, likelyFiles: string[]) => ({ id, likelyFiles });

describe('findLikelyFileOverlaps (#402)', () => {
  it('reports a later task that lists files an earlier task also lists (the #402 plan shape)', () => {
    const tasks = [
      task('TASK-001', ['a.ts', 'b.ts', 'c.ts']),
      task('TASK-002', ['b.ts', 'c.ts', 'd.ts']),
    ];
    expect(findLikelyFileOverlaps(tasks, ['TASK-001', 'TASK-002'])).toEqual([
      { earlier: 'TASK-001', later: 'TASK-002', files: ['b.ts', 'c.ts'] },
    ]);
  });

  it('orders the pair by execution order, not by the array order of the tasks', () => {
    const tasks = [task('TASK-001', ['shared.ts']), task('TASK-002', ['shared.ts'])];
    expect(findLikelyFileOverlaps(tasks, ['TASK-002', 'TASK-001'])).toEqual([
      { earlier: 'TASK-002', later: 'TASK-001', files: ['shared.ts'] },
    ]);
  });

  it('reports nothing when the likely files are disjoint', () => {
    const tasks = [task('TASK-001', ['a.ts']), task('TASK-002', ['b.ts'])];
    expect(findLikelyFileOverlaps(tasks, ['TASK-001', 'TASK-002'])).toEqual([]);
  });

  it('reports nothing for tasks that list no files', () => {
    const tasks = [task('TASK-001', []), task('TASK-002', [])];
    expect(findLikelyFileOverlaps(tasks, ['TASK-001', 'TASK-002'])).toEqual([]);
  });

  it('reports every earlier-later pair that shares a file, including across three tasks', () => {
    const tasks = [
      task('TASK-001', ['shared.ts']),
      task('TASK-002', ['shared.ts', 'two.ts']),
      task('TASK-003', ['two.ts']),
    ];
    // TASK-001 and TASK-003 share nothing, so that pair is not reported.
    expect(findLikelyFileOverlaps(tasks, ['TASK-001', 'TASK-002', 'TASK-003'])).toEqual([
      { earlier: 'TASK-001', later: 'TASK-002', files: ['shared.ts'] },
      { earlier: 'TASK-002', later: 'TASK-003', files: ['two.ts'] },
    ]);
  });

  it('sorts the shared files, so the output does not depend on list order', () => {
    const tasks = [task('TASK-001', ['z.ts', 'a.ts']), task('TASK-002', ['a.ts', 'z.ts'])];
    expect(findLikelyFileOverlaps(tasks, ['TASK-001', 'TASK-002'])[0]?.files).toEqual([
      'a.ts',
      'z.ts',
    ]);
  });
});
