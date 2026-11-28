// packages/core/src/constitution/last-verify.ts
//
// Records the most recent `kit verify` report under the gitignored state
// directory (.ai-kit/state/), so context and status tools can report it without
// re-running verification. A record is evidence of the last run, not a policy.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  Errors,
  VerificationReportSchema,
  err,
  ok,
  type Result,
  type VerificationReport,
} from '@agentic-sdlc-kit/contracts';
import { kitStateRoot } from '../workflows/state-root.js';

export function lastVerifyPath(projectRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(kitStateRoot(projectRoot, env), 'state', 'last-verify.json');
}

export async function recordLastVerify(
  projectRoot: string,
  report: VerificationReport,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Result<string>> {
  const file = lastVerifyPath(projectRoot, env);
  const tmp = `${file}.tmp-${process.pid}`;
  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(tmp, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    await fs.rename(tmp, file);
  } catch (cause) {
    await fs.rm(tmp, { force: true }).catch(() => undefined);
    return err(Errors.internal('cannot record the last verification report', { file }, cause));
  }
  return ok(file);
}

/** Null when no verification has been recorded. A corrupt record is an error. */
export async function readLastVerify(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Result<VerificationReport | null>> {
  const file = lastVerifyPath(projectRoot, env);
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return ok(null);
    return err(Errors.internal('cannot read the last verification report', { file }, cause));
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (cause) {
    return err(Errors.contractInvalid('last verification report is not valid JSON', { file }, cause));
  }
  const parsed = VerificationReportSchema.safeParse(json);
  if (!parsed.success) return err(Errors.contractInvalid('last verification report failed validation', { file }));
  return ok(parsed.data);
}
