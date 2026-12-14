// packages/cli/src/application/agent/gateway/accept-event.ts
//
// Accept-or-reject one provider event against the frozen policy chain:
// schema validity, execution correlation, policyHash echo (fail closed),
// eventId idempotency, and sequence monotonicity. Rejected events are
// audited, never silently dropped.

import { AgentExecutionEventSchema } from '@agentic-sdlc-kit/contracts';
import type { EventAuditNote, StoredAgentExecution } from '../execution-store.js';
import type { GatewayContext } from './context.js';
import { withAudit } from './helpers.js';

type StoredEvent = StoredAgentExecution['events'][number];

export interface EventOutcome {
  readonly execution: StoredAgentExecution;
  readonly lastAcceptedSequence: number;
  readonly toolCall: boolean;
}

type Parsed = { ok: true; event: StoredEvent } | { ok: false; note: EventAuditNote };

export function acceptEvent(
  ctx: GatewayContext,
  execution: StoredAgentExecution,
  rawEvent: unknown,
  lastAcceptedSequence: number,
): EventOutcome {
  const at = ctx.now().toISOString();
  const screened = screenEvent(execution, rawEvent, at);
  if (!screened.ok) return rejected(execution, lastAcceptedSequence, screened.note);
  const event = screened.event;

  // Idempotent persistence: a repeated eventId is a no-op, not a duplicate row.
  if (execution.events.some((e) => e.eventId === event.eventId)) {
    return rejected(execution, lastAcceptedSequence, {
      kind: 'duplicate-event-id',
      at,
      detail: `eventId ${event.eventId} already persisted — skipped`,
    });
  }
  return persistAccepted(ctx, execution, { event, lastAcceptedSequence, at });
}

interface Accepted {
  readonly event: StoredEvent;
  readonly lastAcceptedSequence: number;
  readonly at: string;
}

/** Records an accepted event, then persists it best-effort. The terminal persist is authoritative. */
function persistAccepted(ctx: GatewayContext, execution: StoredAgentExecution, accepted: Accepted): EventOutcome {
  const { event, lastAcceptedSequence, at } = accepted;
  const updated: StoredAgentExecution = {
    ...execution,
    events: [...execution.events, event],
    eventAudit: [...execution.eventAudit, ...sequenceNotes(event.sequence, lastAcceptedSequence, at)],
    updatedAt: at,
  };
  void ctx.persist(updated);
  return {
    execution: updated,
    lastAcceptedSequence: Math.max(lastAcceptedSequence, event.sequence),
    toolCall: event.type === 'tool.requested',
  };
}

function rejected(
  execution: StoredAgentExecution,
  lastAcceptedSequence: number,
  note: EventAuditNote,
): EventOutcome {
  return { execution: withAudit(execution, note), lastAcceptedSequence, toolCall: false };
}

/** Schema, then execution correlation, then policyHash echo. */
function screenEvent(
  execution: StoredAgentExecution,
  rawEvent: unknown,
  at: string,
): { ok: true; event: StoredEvent } | { ok: false; note: EventAuditNote } {
  const parsed = parseEvent(rawEvent, at);
  if (!parsed.ok) return parsed;
  return correlate(execution, parsed.event, at);
}

function parseEvent(rawEvent: unknown, at: string): Parsed {
  const parsed = AgentExecutionEventSchema.safeParse(rawEvent);
  if (parsed.success) return { ok: true, event: parsed.data };
  return {
    ok: false,
    note: {
      kind: 'invalid-event',
      at,
      detail: `event failed schema validation: ${JSON.stringify(rawEvent).slice(0, 160)}`,
    },
  };
}

function correlate(
  execution: StoredAgentExecution,
  event: StoredEvent,
  at: string,
): { ok: true; event: StoredEvent } | { ok: false; note: EventAuditNote } {
  if (event.executionId !== execution.executionId) {
    return {
      ok: false,
      note: {
        kind: 'wrong-execution-id',
        at,
        detail: `event for '${event.executionId}' arrived on '${execution.executionId}'`,
      },
    };
  }
  // Policy traceability (rev D): the echo must match the frozen hash.
  if (event.policyHash !== execution.policyHash) {
    return {
      ok: false,
      note: {
        kind: 'policy-hash-mismatch',
        at,
        detail:
          `event ${event.eventId} echoed policyHash '${event.policyHash}' but the ` +
          `execution runs under '${execution.policyHash}' — rejected (fail closed)`,
      },
    };
  }
  return { ok: true, event };
}

function sequenceNotes(sequence: number, lastAcceptedSequence: number, at: string): EventAuditNote[] {
  if (sequence <= lastAcceptedSequence) {
    return [
      {
        kind: 'sequence-anomaly',
        at,
        detail: `sequence ${sequence} is not greater than the last accepted ${lastAcceptedSequence}`,
      },
    ];
  }
  if (sequence > lastAcceptedSequence + 1) {
    return [
      {
        kind: 'sequence-anomaly',
        at,
        detail: `sequence jumps from ${lastAcceptedSequence} to ${sequence} — events were skipped or lost`,
      },
    ];
  }
  return [];
}
