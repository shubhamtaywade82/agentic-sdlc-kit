// packages/core/src/measured-routing/store.ts
//
// The routing observation store: one JSON line per observed run, under the gitignored state directory
// (issue #48). Appends only; an observation is never edited or deleted.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { MeasuredRoutingObservationSchema, type MeasuredRoutingObservation } from '@agentic-sdlc-kit/contracts';
import { kitStateRoot } from '../workflows/state-root.js';

export function routingObservationsFile(projectRoot: string): string {
  return path.join(kitStateRoot(projectRoot), 'state', 'routing', 'observations.jsonl');
}

export async function appendObservations(
  projectRoot: string,
  observations: readonly MeasuredRoutingObservation[],
): Promise<void> {
  if (observations.length === 0) return;
  const file = routingObservationsFile(projectRoot);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.appendFile(file, observations.map((o) => `${JSON.stringify(o)}\n`).join(''), 'utf8');
}

export type RoutingObservationsResult =
  | { readonly ok: true; readonly value: MeasuredRoutingObservation[] }
  | { readonly ok: false; readonly error: string };

/**
 * Reads every recorded observation. A missing store is an empty one. A line that does not validate fails the
 * read: a corrupt store must not be reported as an empty or partial table.
 */
export async function readRoutingObservations(projectRoot: string): Promise<RoutingObservationsResult> {
  let text: string;
  try {
    text = await fs.readFile(routingObservationsFile(projectRoot), 'utf8');
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return { ok: true, value: [] };
    return { ok: false, error: `cannot read the routing observations: ${(cause as Error).message}` };
  }
  const value: MeasuredRoutingObservation[] = [];
  for (const [index, line] of text.split('\n').entries()) {
    if (line.trim() === '') continue;
    const parsed = parseObservationLine(line);
    if (parsed === null) return { ok: false, error: `observations line ${index + 1} does not validate` };
    value.push(parsed);
  }
  return { ok: true, value };
}

function parseObservationLine(line: string): MeasuredRoutingObservation | null {
  let json: unknown;
  try {
    json = JSON.parse(line);
  } catch {
    return null;
  }
  const parsed = MeasuredRoutingObservationSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}
