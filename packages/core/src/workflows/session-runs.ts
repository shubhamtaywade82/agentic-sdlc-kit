// packages/core/src/workflows/session-runs.ts
//
// Which feature runs one host session has worked on (ADR-0066). The host passes
// the same session id to every hook, so a tool call that starts or advances a run
// ties that run to the session. Reading a run does not.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { sha256 } from '../verification/stop-gate/digest.js';
import { kitStateRoot } from './state-root.js';
import { loadFeatureRunState, validateFeatureId } from './tdd-run-store.js';

/** `kit feature|fix|refactor <ID> <step>` for a step that works on the run. */
const KIT_COMMAND =
  /\bkit\s+(?:feature|fix|refactor)\s+([A-Za-z0-9._-]+)\s+(?:start|red|green|refactor|baseline|verify|run)\b/g;

/** The kit tools that work on a run; `status` only reads it. */
const KIT_TOOL = /^mcp__.*kit_(workflow|phase)$/;

/** Ids of the runs a tool call works on. Unrecognised calls name none. */
export function runIdsInToolCall(toolName: string, toolInput: unknown): string[] {
  if (typeof toolInput !== 'object' || toolInput === null) return [];
  const input = toolInput as { command?: unknown; featureId?: unknown; operation?: unknown };
  if (toolName === 'Bash') {
    if (typeof input.command !== 'string') return [];
    return [...input.command.matchAll(KIT_COMMAND)].map((match) => match[1]!);
  }
  if (!KIT_TOOL.test(toolName) || input.operation === 'status') return [];
  return typeof input.featureId === 'string' ? [input.featureId] : [];
}

function sessionFile(projectRoot: string, sessionId: string, env: NodeJS.ProcessEnv): string {
  const name = `${sha256(sessionId)}.json`;
  return path.join(kitStateRoot(projectRoot, env), 'state', 'stop-gate-sessions', name);
}

/** The runs this session has worked on, the latest last. */
export async function readSessionRuns(
  projectRoot: string,
  sessionId: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string[]> {
  try {
    const text = await fs.readFile(sessionFile(projectRoot, sessionId, env), 'utf8');
    const saved = JSON.parse(text) as { runs?: unknown };
    return Array.isArray(saved.runs) ? saved.runs.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Remember that this session worked on the named runs. Only runs that exist are
 * kept, so nothing is written in a project the call did not touch.
 */
export async function recordSessionRuns(
  projectRoot: string,
  sessionId: string,
  runIds: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const known: string[] = [];
  for (const id of runIds) {
    if (validateFeatureId(id).ok && (await loadFeatureRunState(projectRoot, id)).ok) known.push(id);
  }
  if (known.length === 0) return;
  const before = await readSessionRuns(projectRoot, sessionId, env);
  const runs = [...new Set([...before.filter((id) => !known.includes(id)), ...known])];
  const file = sessionFile(projectRoot, sessionId, env);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `${JSON.stringify({ runs })}\n`, 'utf8');
}
