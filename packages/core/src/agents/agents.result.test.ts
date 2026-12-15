import { describe, expect, it } from 'vitest';
import { ingestAgentResult } from './results.js';

const COMPLETED = {
  agent_id: 'agent-1',
  task_node: 'TASK-001',
  status: 'completed',
  evidence_refs: ['ev-1'],
  files_touched: ['src/a.ts'],
  blockers: [],
};

describe('agents.result (T3.4)', () => {
  it('accepts a completed claim without marking the node done', () => {
    const r = ingestAgentResult(COMPLETED);
    expect(r.accepted).toBe(true);
    if (!r.accepted) return;
    expect(r.nodeDone).toBe(false);
    expect(r.needsVerification).toBe(true);
    expect(r.result.agent_id).toBe('agent-1');
  });

  it('accepts a blocked result and preserves blockers', () => {
    const r = ingestAgentResult({ ...COMPLETED, status: 'blocked', blockers: ['waiting on API'] });
    expect(r.accepted).toBe(true);
    if (!r.accepted) return;
    expect(r.needsVerification).toBe(false);
    expect(r.result.blockers).toEqual(['waiting on API']);
  });

  it('rejects a payload missing a required field', () => {
    const { evidence_refs: _dropped, ...incomplete } = COMPLETED;
    const r = ingestAgentResult(incomplete);
    expect(r.accepted).toBe(false);
  });

  it('rejects an unknown status', () => {
    const r = ingestAgentResult({ ...COMPLETED, status: 'done-ish' });
    expect(r.accepted).toBe(false);
  });

  it('rejects a non-object payload', () => {
    expect(ingestAgentResult('nope').accepted).toBe(false);
    expect(ingestAgentResult(null).accepted).toBe(false);
  });

  it('labels root-level validation failures with (root)', () => {
    const r = ingestAgentResult(null);
    expect(r.accepted).toBe(false);
    if (r.accepted) return;
    expect(r.reason.startsWith('(root):')).toBe(true);
  });
});
