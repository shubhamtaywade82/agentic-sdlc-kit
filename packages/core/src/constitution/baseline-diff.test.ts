import { describe, expect, it } from 'vitest';
import type { BaselineEntry } from '@agentic-sdlc-kit/contracts';
import { diffBaseline } from './baseline-diff.js';

const FP = (c: string): string => c.repeat(64);
const e = (path: string, count: number, fp = 'a'): BaselineEntry => ({
  ruleId: 'ARCH-CORE-001',
  path,
  fingerprint: FP(fp),
  count,
});

describe('diffBaseline', () => {
  it('is empty when the baseline already matches', () => {
    const d = diffBaseline([e('a.ts', 1)], [e('a.ts', 1)]);
    expect(d).toEqual({ added: [], removed: [], changed: [] });
  });

  it('reports new entries as added (loosening)', () => {
    expect(diffBaseline([], [e('a.ts', 2)]).added).toEqual([e('a.ts', 2)]);
  });

  it('reports vanished entries as removed (tightening)', () => {
    expect(diffBaseline([e('a.ts', 1)], []).removed).toEqual([e('a.ts', 1)]);
  });

  it('reports a count change as changed, with both sides', () => {
    const d = diffBaseline([e('a.ts', 1)], [e('a.ts', 3)]);
    expect(d.changed).toEqual([{ before: e('a.ts', 1), after: e('a.ts', 3) }]);
    expect(d.added).toEqual([]);
    expect(d.removed).toEqual([]);
  });

  it('treats a different fingerprint at the same path as one removal and one addition', () => {
    const d = diffBaseline([e('a.ts', 1, 'a')], [e('a.ts', 1, 'b')]);
    expect(d.added).toHaveLength(1);
    expect(d.removed).toHaveLength(1);
  });

  it('sorts its output deterministically', () => {
    const forward = diffBaseline([], [e('b.ts', 1), e('a.ts', 1)]);
    const reverse = diffBaseline([], [e('a.ts', 1), e('b.ts', 1)]);
    expect(forward.added).toEqual(reverse.added);
  });
});
