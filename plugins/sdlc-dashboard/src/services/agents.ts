// plugins/sdlc-dashboard/src/services/agents.ts
//
// Subagents of this session, as the engine's agent list reports them. These
// are live engine facts, not kit records, so they are read beside the kit
// snapshot and shown as their own section.

/** The fields of an engine agent listing this pane shows; the engine's record carries more. */
export interface AgentInfoLike {
  readonly id: string;
  readonly type: string;
  readonly description: string;
  readonly status: string;
  readonly kind: string;
  readonly startTime: number;
  readonly tokenCount: number;
  readonly parentId?: string | undefined;
}

export interface AgentRow {
  readonly id: string;
  readonly type: string;
  readonly description: string;
  readonly status: string;
  readonly kind: string;
  readonly startTime: number;
  readonly tokenCount: number;
  readonly parentId: string | null;
}

export interface AgentReading {
  readonly items: readonly AgentRow[];
  /** The listing's true size; `items` is bounded by AGENT_WINDOW. */
  readonly total: number;
}

export const AGENT_WINDOW = 20;

/** The engine's agent list as the pane last read it; an error is never shown as an empty list. */
export type AgentsState =
  | { readonly kind: 'unread' }
  | { readonly kind: 'ready'; readonly reading: AgentReading; readonly readAt: number }
  | { readonly kind: 'error'; readonly message: string; readonly at: number };

export function agentRowsOf(infos: readonly AgentInfoLike[]): AgentReading {
  const rows = infos
    .map(toRow)
    // Newest first: when the listing outruns the window, the recent agents are the
    // ones being watched, so the window must drop the oldest.
    .sort((a, b) => b.startTime - a.startTime || a.id.localeCompare(b.id));
  return { items: rows.slice(0, AGENT_WINDOW), total: rows.length };
}

export async function readAgentsState(
  list: () => Promise<readonly AgentInfoLike[]>,
  at: number,
): Promise<AgentsState> {
  try {
    return { kind: 'ready', reading: agentRowsOf(await list()), readAt: at };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return { kind: 'error', message: `agent list unavailable: ${detail}`, at };
  }
}

function toRow(info: AgentInfoLike): AgentRow {
  return {
    id: info.id,
    type: info.type,
    description: info.description,
    status: info.status,
    kind: info.kind,
    startTime: info.startTime,
    tokenCount: info.tokenCount,
    parentId: info.parentId ?? null,
  };
}
