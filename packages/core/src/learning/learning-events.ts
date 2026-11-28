// packages/core/src/learning/learning-events.ts
//
// Append-only store for LearningEvent records (platform roadmap Phase 6). One JSON object per
// line under the gitignored state directory. Every line is re-validated on read: a corrupt line is
// an error, never silently skipped, because a skipped failure would bias what the kit learns.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  Errors,
  LearningEventSchema,
  err,
  ok,
  type LearningEvent,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { kitStateRoot } from '../workflows/state-root.js';

export function learningEventsPath(projectRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(kitStateRoot(projectRoot, env), 'state', 'learning', 'events.jsonl');
}

/** Validates and appends one event. Refuses an event the schema does not accept. */
export async function appendLearningEvent(
  projectRoot: string,
  input: unknown,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Result<LearningEvent>> {
  const parsed = LearningEventSchema.safeParse(input);
  if (!parsed.success) {
    return err(
      Errors.contractInvalid('learning event failed validation', {
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      }),
    );
  }
  const file = learningEventsPath(projectRoot, env);
  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.appendFile(file, `${JSON.stringify(parsed.data)}\n`, 'utf8');
  } catch (cause) {
    return err(Errors.internal('cannot append the learning event', { file }, cause));
  }
  return ok(parsed.data);
}

/** Every recorded event, in order. Empty when nothing has been recorded. A bad line is an error. */
export async function readLearningEvents(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Result<LearningEvent[]>> {
  const file = learningEventsPath(projectRoot, env);
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return ok([]);
    return err(Errors.internal('cannot read the learning events', { file }, cause));
  }
  const events: LearningEvent[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (line.trim() === '') continue;
    let json: unknown;
    try {
      json = JSON.parse(line);
    } catch (cause) {
      return err(Errors.contractInvalid(`learning events line ${i + 1} is not JSON`, { file }, cause));
    }
    const parsed = LearningEventSchema.safeParse(json);
    if (!parsed.success) {
      return err(Errors.contractInvalid(`learning events line ${i + 1} failed validation`, { file }));
    }
    events.push(parsed.data);
  }
  return ok(events);
}
