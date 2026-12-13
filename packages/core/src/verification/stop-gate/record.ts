// packages/core/src/verification/stop-gate/record.ts
//
// The last recorded attempt (state/stop-gate.json). Corrupt = error, never
// silently treated as "no record".

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import { kitStateRoot } from '../../workflows/state-root.js';
import type { StopGateRecord } from './types.js';

export function stopGateRecordPath(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  return path.join(kitStateRoot(projectRoot, env), 'state', 'stop-gate.json');
}

function isStopGateRecord(value: unknown): value is StopGateRecord {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Partial<Record<keyof StopGateRecord, unknown>>;
  return (
    typeof r.outputDigest === 'string' &&
    typeof r.at === 'string' &&
    typeof r.attempts === 'number' &&
    typeof r.passed === 'boolean' &&
    'fingerprint' in r
  );
}

function parseRecord(text: string, file: string): Result<StopGateRecord> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (cause) {
    return {
      ok: false,
      error: Errors.contractInvalid(`stop-gate record is not valid JSON at ${file}`, undefined, cause),
    };
  }
  if (!isStopGateRecord(parsed)) {
    return {
      ok: false,
      error: Errors.contractInvalid(`stop-gate record is malformed at ${file}`),
    };
  }
  return { ok: true, value: parsed };
}

/** Read the last recorded attempt; null when none exists. Corrupt = error. */
export async function readStopGateRecord(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Result<StopGateRecord | null>> {
  const file = stopGateRecordPath(projectRoot, env);
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return { ok: true, value: null };
    return {
      ok: false,
      error: Errors.internal('cannot read the stop-gate record', { file }, cause),
    };
  }
  return parseRecord(text, file);
}

/** Atomic-enough write: temp file in the same directory, then rename. */
export async function writeStopGateRecord(
  projectRoot: string,
  record: StopGateRecord,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const file = stopGateRecordPath(projectRoot, env);
  const tmp = `${file}.tmp-${process.pid}`;
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(tmp, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
  await fs.rename(tmp, file);
}
