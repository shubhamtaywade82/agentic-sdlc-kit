// packages/cli/src/application/agent/providers/claude-code/provider/event-stream.ts
//
// Live, replayable event stream for one execution (same contract as the mock):
// every emitted event is buffered, so a late subscriber replays from the start.

import {
  AGENT_EVENT_SCHEMA_VERSION,
  type AgentEventSink,
  type AgentExecutionEvent,
} from '@agentic-sdlc-kit/contracts';

export class ExecutionEventStream {
  private sequence = 0;
  private readonly buffer: AgentExecutionEvent[] = [];
  private readonly listeners = new Set<AgentEventSink>();

  constructor(
    private readonly executionId: string,
    private readonly policyHash: string,
  ) {}

  emit(payload: Record<string, unknown>): void {
    this.sequence += 1;
    const event = {
      schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
      eventId: `evt-${this.executionId}-${this.sequence}`,
      executionId: this.executionId,
      sequence: this.sequence,
      policyHash: this.policyHash,
      occurredAt: new Date().toISOString(),
      ...payload,
    } as AgentExecutionEvent;
    this.buffer.push(event);
    for (const sink of this.listeners) sink(event);
  }

  subscribe(sink: AgentEventSink): () => void {
    for (const buffered of this.buffer) sink(buffered);
    this.listeners.add(sink);
    return () => {
      this.listeners.delete(sink);
    };
  }
}
