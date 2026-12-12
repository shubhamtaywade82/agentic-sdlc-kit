import { describe, expect, it } from 'vitest';
import { choosePane, chooseRun, refreshPane, type PaneContext } from '../src/pane/controller';
import { INITIAL_PANE, type PaneState } from '../src/pane/state';
import type { ProcessOutput } from '../src/services/kit-client';
import type { AgentInfoLike } from '../src/services/agents';
import { RUN, snapshotFixture } from './fixtures';

function harness(reply: () => Promise<ProcessOutput>, agents: () => Promise<readonly AgentInfoLike[]> = async () => []) {
  let state: PaneState = INITIAL_PANE;
  let redraws = 0;
  const ctx: PaneContext = {
    store: {
      read: async () => state,
      write: async (change) => {
        state = change(state);
        return state;
      },
    },
    run: async () => reply(),
    agents,
    now: async () => 1_000,
    redraw: () => {
      redraws += 1;
    },
  };
  return { ctx, get state() { return state; }, get redraws() { return redraws; } };
}

const good: () => Promise<ProcessOutput> = async () => ({
  exitCode: 0,
  stdout: JSON.stringify(snapshotFixture()),
  stderr: '',
});

describe('pane controller', () => {
  it('refresh stores the read and redraws once', async () => {
    const h = harness(good);
    await refreshPane(h.ctx);
    expect(h.state.load.kind).toBe('ready');
    expect(h.redraws).toBe(1);
  });

  it('refresh after a kit failure shows the error and no snapshot', async () => {
    const h = harness(async () => ({ exitCode: 1, stdout: '', stderr: 'boom' }));
    await refreshPane(h.ctx);
    expect(h.state.load).toEqual({ kind: 'error', message: 'kit dashboard snapshot exited 1: boom', at: 1_000 });
  });

  it('a slow read that finishes after a newer refresh cannot overwrite it', async () => {
    let release!: () => void;
    const slow = new Promise<ProcessOutput>((resolve) => {
      release = () => resolve({ exitCode: 1, stdout: '', stderr: 'stale failure' });
    });
    let calls = 0;
    const h = harness(() => (++calls === 1 ? slow : good()));
    const first = refreshPane(h.ctx);
    const second = refreshPane(h.ctx);
    await second;
    release();
    await first;
    expect(h.state.load.kind).toBe('ready');
  });

  it('an agent listing that throws is an error beside a good kit snapshot, not an empty list', async () => {
    const h = harness(good, async () => {
      throw new Error('engine refused');
    });
    await refreshPane(h.ctx);
    expect(h.state.load.kind).toBe('ready');
    expect(h.state.agents).toEqual({ kind: 'error', message: 'agent list unavailable: engine refused', at: 1_000 });
  });

  it('tab and run selection change state and redraw', async () => {
    const h = harness(good);
    await refreshPane(h.ctx);
    await choosePane(h.ctx, 'tasks');
    await chooseRun(h.ctx, RUN.featureId);
    expect(h.state.tab).toBe('tasks');
    expect(h.state.selectedRun).toBe(RUN.featureId);
    expect(h.redraws).toBe(3);
  });
});
