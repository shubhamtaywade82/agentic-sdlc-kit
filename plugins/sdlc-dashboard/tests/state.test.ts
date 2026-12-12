import { describe, expect, it } from 'vitest';
import { applyReadResult, INITIAL_PANE, selectedRunOf, withSelectedRun, withTab } from '../src/pane/state';
import { RUN, snapshotFixture } from './fixtures';

describe('pane state transitions', () => {
  it('a successful read stores the snapshot and selects its first run', () => {
    const next = applyReadResult(INITIAL_PANE, { ok: true, snapshot: snapshotFixture() }, 10);
    expect(next.load).toEqual({ kind: 'ready', snapshot: snapshotFixture(), loadedAt: 10 });
    expect(selectedRunOf(next)?.featureId).toBe(RUN.featureId);
  });

  it('a failed read drops the previous snapshot instead of showing it as current', () => {
    const ready = applyReadResult(INITIAL_PANE, { ok: true, snapshot: snapshotFixture() }, 10);
    const failed = applyReadResult(ready, { ok: false, message: 'kit is not runnable: ENOENT' }, 20);
    expect(failed.load).toEqual({ kind: 'error', message: 'kit is not runnable: ENOENT', at: 20 });
    expect(selectedRunOf(failed)).toBeNull();
  });

  it('keeps the selected run across a refresh when it is still present', () => {
    const second = { ...RUN, featureId: 'FEATURE-020' };
    const snap = snapshotFixture({ runs: { status: 'ok', items: [RUN, second] } });
    const first = applyReadResult(INITIAL_PANE, { ok: true, snapshot: snap }, 1);
    const picked = withSelectedRun(first, 'FEATURE-020');
    const refreshed = applyReadResult(picked, { ok: true, snapshot: snap }, 2);
    expect(refreshed.selectedRun).toBe('FEATURE-020');
  });

  it('falls back to the first run when the selected one disappears', () => {
    const snap = snapshotFixture({ runs: { status: 'ok', items: [RUN] } });
    const stale = { ...INITIAL_PANE, selectedRun: 'GONE-1' };
    expect(applyReadResult(stale, { ok: true, snapshot: snap }, 1).selectedRun).toBe(RUN.featureId);
  });

  it('ignores selection of a run the snapshot does not contain', () => {
    const ready = applyReadResult(INITIAL_PANE, { ok: true, snapshot: snapshotFixture() }, 1);
    expect(withSelectedRun(ready, 'NOPE')).toBe(ready);
    expect(withSelectedRun(INITIAL_PANE, RUN.featureId)).toBe(INITIAL_PANE);
  });

  it('changes only the tab on a tab switch', () => {
    expect(withTab(INITIAL_PANE, 'evidence')).toEqual({ ...INITIAL_PANE, tab: 'evidence' });
  });
});
