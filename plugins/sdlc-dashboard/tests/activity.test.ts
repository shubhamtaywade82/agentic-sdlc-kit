import { describe, expect, it } from 'vitest';
import { activitySections } from '../src/dashboard/activity';
import type { Line, Section } from '../src/dashboard/model';
import { agentRowsOf, type AgentInfoLike, type AgentsState } from '../src/services/agents';
import type { JournalEventItem, RunSnapshot } from '../src/snapshot/types';
import { RUN } from './fixtures';

const UNREAD: AgentsState = { kind: 'unread' };
const all = (sections: Section[]): Line[] => sections.flatMap((s) => s.lines);
const texts = (sections: Section[]): string[] => all(sections).map((l) => l.text);

function agents(count: number): AgentInfoLike[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `a${i}`, type: 'Explore', description: `task ${i}`, status: 'running', kind: 'local_agent', startTime: i, tokenCount: 1,
  }));
}

describe('activity: event feed', () => {
  it('shows the kit\'s events in order with identity fields only', () => {
    const feed = texts(activitySections(RUN, UNREAD)).filter((t) => t.startsWith('#'));
    expect(feed).toEqual([
      '#11  2026-12-12T09:57:30.000Z  phase.recorded  kit  TASK-004  bbbbbbbbbbbb',
      '#12  2026-12-12T10:00:00.000Z  phase.recorded  kit  TASK-004  cccccccccccc',
    ]);
  });

  it('states how many of the journal events it shows', () => {
    expect(texts(activitySections(RUN, UNREAD))).toContain('showing  2 of 12 journal events (window 20)');
  });

  it('draws a rejected phase as a failure', () => {
    const rejected: JournalEventItem = { seq: 13, ts: '2026-12-12T10:01:00.000Z', kind: 'phase.rejected', actorKind: 'kit', taskId: 'TASK-004', hash: 'd'.repeat(64) };
    const run: RunSnapshot = { ...RUN, events: { status: 'ok', items: [rejected] } };
    expect(all(activitySections(run, UNREAD)).find((l) => l.text.startsWith('#13'))?.tone).toBe('fail');
  });
});

describe('activity: governance and sources the kit lacks', () => {
  it('names policy decisions and approvals as UNAVAILABLE, never as an empty list', () => {
    const t = texts(activitySections(RUN, UNREAD));
    expect(t).toContain('policy decisions  UNAVAILABLE: not recorded in the journal or run state');
    expect(t).toContain('approvals         UNAVAILABLE: no approval queue in kit state');
  });

  it('names the Nexum assignment source as UNAVAILABLE', () => {
    expect(texts(activitySections(RUN, UNREAD))).toContain('UNAVAILABLE: no assignment source is configured for this repository');
  });
});

describe('activity: subagents', () => {
  it('an unread listing is UNKNOWN', () => {
    expect(texts(activitySections(RUN, UNREAD))).toContain('UNKNOWN: not read yet (press r)');
  });

  it('a failed listing is UNAVAILABLE with the reason, never an empty list', () => {
    const failed: AgentsState = { kind: 'error', message: 'agent list unavailable: engine refused', at: 1 };
    expect(texts(activitySections(RUN, failed))).toContain('UNAVAILABLE: agent list unavailable: engine refused');
  });

  it('a listing longer than the window says how many are not shown', () => {
    const ready: AgentsState = { kind: 'ready', reading: agentRowsOf(agents(25)), readAt: 1 };
    const t = texts(activitySections(RUN, ready));
    expect(t).toContain('listed 25');
    expect(t).toContain('… 5 more not shown');
    expect(t.filter((line) => line.includes('Explore  task'))).toHaveLength(20);
  });

  it('draws a failed or killed agent as a failure', () => {
    const ready: AgentsState = { kind: 'ready', reading: agentRowsOf([{ ...agents(1)[0]!, status: 'failed' }]), readAt: 1 };
    expect(all(activitySections(RUN, ready)).find((l) => l.text.startsWith('a0  failed'))?.tone).toBe('fail');
  });
});

describe('activity: no run selected', () => {
  it('invents no run activity: no feed or governance, only the session sections', () => {
    const sections = activitySections(null, UNREAD);
    expect(sections[0]).toEqual({ heading: 'Activity', lines: [{ text: 'no feature run selected', tone: 'dim' }] });
    expect(sections.map((s) => s.heading)).toEqual(['Activity', 'Agents (live)', 'Assignments (Nexum)']);
  });

  it('still shows this session\'s subagents, which belong to the session and not to a run', () => {
    const ready: AgentsState = { kind: 'ready', reading: agentRowsOf(agents(1)), readAt: 1 };
    expect(texts(activitySections(null, ready))).toEqual(expect.arrayContaining(['listed 1', 'a0  running  Explore  task 0']));
  });
});
