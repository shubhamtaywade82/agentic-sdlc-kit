// tests/agents.test.ts — agent rows come only from what the engine lists: the
// fields it reports, bounded to the newest rows. A failed listing is an error,
// never an empty list.

import { describe, expect, it } from 'vitest';
import { AGENT_WINDOW, agentRowsOf, readAgentsState, type AgentInfoLike } from '../src/services/agents';

function info(id: string, startTime: number, extra: Partial<AgentInfoLike> = {}): AgentInfoLike {
  return { id, type: 'Explore', description: `task ${id}`, status: 'running', kind: 'local_agent', startTime, tokenCount: 10, ...extra };
}

describe('agentRowsOf', () => {
  it('maps the reported fields and nothing else, with a null parent when none is reported', () => {
    const { items, total } = agentRowsOf([info('a1', 5, { parentId: 'root' }), info('a2', 1)]);
    expect(total).toBe(2);
    expect(items[1]).toEqual({
      id: 'a2',
      type: 'Explore',
      description: 'task a2',
      status: 'running',
      kind: 'local_agent',
      startTime: 1,
      tokenCount: 10,
      parentId: null,
    });
    expect(items[0]?.parentId).toBe('root');
  });

  it('shows the newest rows first, bounds them, and keeps the true total', () => {
    const many = Array.from({ length: AGENT_WINDOW + 3 }, (_, i) => info(`a${i}`, i));
    const { items, total } = agentRowsOf(many);
    expect(total).toBe(AGENT_WINDOW + 3);
    expect(items).toHaveLength(AGENT_WINDOW);
    expect(items.map((r) => r.startTime)).toEqual([...items.map((r) => r.startTime)].sort((a, b) => b - a));
    expect(items[0]?.id).toBe(`a${AGENT_WINDOW + 2}`);
    expect(items[items.length - 1]?.id).toBe('a3');
  });
});

describe('readAgentsState', () => {
  it('ready with the reading when the listing succeeds', async () => {
    const state = await readAgentsState(async () => [info('a1', 1)], 42);
    expect(state).toMatchObject({ kind: 'ready', readAt: 42, reading: { total: 1 } });
  });

  it('an error, not an empty list, when the listing throws', async () => {
    const state = await readAgentsState(async () => {
      throw new Error('engine refused');
    }, 42);
    expect(state).toEqual({ kind: 'error', message: 'agent list unavailable: engine refused', at: 42 });
  });
});
