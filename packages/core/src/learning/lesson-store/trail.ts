// packages/core/src/learning/lesson-store/trail.ts
//
// The append-only decisions trail (decisions.jsonl). The trail is the proof
// for a lesson's status: a file that says 'active' without a human 'active'
// decision here is forged.

import { promises as fs } from 'node:fs';
import {
  Errors,
  LessonDecisionSchema,
  err,
  ok,
  type LessonDecision,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { decisionsPath } from './paths.js';

export async function readDecisions(
  projectRoot: string,
  env: NodeJS.ProcessEnv,
): Promise<Result<LessonDecision[]>> {
  let text: string;
  try {
    text = await fs.readFile(decisionsPath(projectRoot, env), 'utf8');
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return ok([]);
    return err(Errors.internal('cannot read the lesson decisions trail', {}, cause));
  }
  const out: LessonDecision[] = [];
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    let json: unknown;
    try {
      json = JSON.parse(line);
    } catch {
      return err(Errors.contractInvalid('the lesson decisions trail has a line that is not JSON', {}));
    }
    const parsed = LessonDecisionSchema.safeParse(json);
    if (!parsed.success) {
      return err(Errors.contractInvalid('the lesson decisions trail has an invalid line', {}));
    }
    out.push(parsed.data);
  }
  return ok(out);
}

/** The latest decision per lesson id. */
export async function latestDecisions(
  projectRoot: string,
  env: NodeJS.ProcessEnv,
): Promise<Result<Map<string, LessonDecision>>> {
  const res = await readDecisions(projectRoot, env);
  if (!res.ok) return res;
  const map = new Map<string, LessonDecision>();
  for (const d of res.value) map.set(d.id, d); // later lines win
  return ok(map);
}

/** True when the trail's latest decision for the lesson is a human 'active': the only proof a file's 'active' status honours. */
export function hasHumanActivation(trail: ReadonlyMap<string, LessonDecision>, id: string): boolean {
  const decision = trail.get(id);
  return decision !== undefined && decision.status === 'active' && decision.by === 'human';
}
