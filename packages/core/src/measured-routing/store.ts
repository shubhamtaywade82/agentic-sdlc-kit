// packages/core/src/measured-routing/store.ts
//
// The routing observation store: one JSON line per observed run, under the gitignored state directory
// (issue #48). Appends only; an observation is never edited or deleted.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { MeasuredRoutingObservation } from '@agentic-sdlc-kit/contracts';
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
