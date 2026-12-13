// plugins/sdlc-dashboard/src/dashboard/activity.ts
//
// Activity: the run's journal feed (bounded, ordered, identity only), the
// governance events, this session's subagents as the engine lists them, and the
// sources the kit does not have. An absent source is named as UNAVAILABLE and
// never filled from a guess.

import { RUN_EVENT_WINDOW, type JournalEventItem, type RunSnapshot } from '../snapshot/types';
import type { AgentRow, AgentsState } from '../services/agents';
import { countText, line, reasonLine, statusLabel, statusTone, type Line, type Section, type Tone } from './model';

/**
 * Subagents and the assignment source belong to the session, not to a run, so they
 * stay visible with no run selected. The feed and governance need a run to read.
 */
export function activitySections(run: RunSnapshot | null, agents: AgentsState): Section[] {
  const session = [agentsSection(agents), assignmentsSection()];
  if (run === null) return [{ heading: 'Activity', lines: [line('no feature run selected', 'dim')] }, ...session];
  return [feedSection(run), governanceSection(run), ...session];
}

function assignmentsSection(): Section {
  return {
    heading: 'Assignments (Nexum)',
    lines: [line('UNAVAILABLE: no assignment source is configured for this repository', 'warn')],
  };
}

function feedSection(run: RunSnapshot): Section {
  const events = run.events;
  const count = run.journal.eventCount;
  return {
    heading: `Event feed · ${run.featureId}`,
    lines: [
      line(`status   ${statusLabel(events.status)}`, statusTone(events.status)),
      line(`showing  ${events.items.length} of ${countText(count)} journal events (window ${RUN_EVENT_WINDOW})`),
      ...reasonLine(events.reason),
      ...events.items.map(eventLine),
    ],
  };
}

function governanceSection(run: RunSnapshot): Section {
  const governance = run.governance;
  return {
    heading: 'Governance',
    lines: [
      line(`status   ${statusLabel(governance.status)}`, statusTone(governance.status)),
      ...reasonLine(governance.reason),
      ...governance.items.map(eventLine),
      line('policy decisions  UNAVAILABLE: not recorded in the journal or run state', 'warn'),
      line('approvals         UNAVAILABLE: no approval queue in kit state', 'warn'),
    ],
  };
}

function eventLine(e: JournalEventItem): Line {
  const task = e.taskId === null ? '' : `  ${e.taskId}`;
  return line(`#${e.seq}  ${e.ts}  ${e.kind}  ${e.actorKind}${task}  ${e.hash.slice(0, 12)}`, eventTone(e));
}

function eventTone(e: JournalEventItem): Tone {
  return e.kind.startsWith('phase.rejected') || e.kind.startsWith('phase.failed') ? 'fail' : 'plain';
}

function agentsSection(agents: AgentsState): Section {
  if (agents.kind === 'unread') return { heading: 'Agents (live)', lines: [line('UNKNOWN: not read yet (press r)', 'dim')] };
  if (agents.kind === 'error') return { heading: 'Agents (live)', lines: [line(`UNAVAILABLE: ${agents.message}`, 'fail')] };
  const { items, total } = agents.reading;
  const more = total > items.length ? [line(`… ${total - items.length} more not shown`, 'dim')] : [];
  return {
    heading: 'Agents (live)',
    lines: [line(`listed ${total}`), ...items.map(agentLine), ...more],
  };
}

function agentLine(a: AgentRow): Line {
  const tone: Tone = a.status === 'failed' || a.status === 'killed' ? 'fail' : 'plain';
  return line(`${a.id}  ${a.status}  ${a.type}  ${a.description}`, tone);
}
