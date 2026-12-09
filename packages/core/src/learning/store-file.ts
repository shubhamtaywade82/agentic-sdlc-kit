// packages/core/src/learning/store-file.ts
//
// The one read path for the JSON store files (SMP-001 D2). A missing file is an empty store.
// Anything present must read, parse and validate, or the caller gets an error that names the
// file. Callers must never turn an error into an empty store: a later save would then overwrite
// data the kit could not read.

import { promises as fs } from 'node:fs';
import { Errors, err, ok, type Result } from '@agentic-sdlc-kit/contracts';

export type StoreParse<T> = (json: unknown) => { ok: true; value: T } | { ok: false; reason: string };

/**
 * A state-root setting that cannot be resolved (a relative KIT_STATE_DIR, an unreadable or invalid global config)
 * fails the read as a Result. It must not escape as a throw, or the caller's Result handling is bypassed.
 */
export function locationFailure(label: string, cause: unknown): Result<never> {
  const reason = cause instanceof Error ? cause.message : String(cause);
  return err(Errors.contractInvalid(`cannot locate the ${label}: ${reason}`, {}, cause));
}

export async function readStoreFile<T>(file: string, parse: StoreParse<T>): Promise<Result<T | null>> {
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return ok(null);
    return err(Errors.internal(`cannot read ${file}`, { file }, cause));
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (cause) {
    return err(Errors.contractInvalid(`${file} is not valid JSON`, { file }, cause));
  }
  // A throwing callback is a validation failure, not an escape: the caller's Result handling must see it.
  let parsed: ReturnType<StoreParse<T>>;
  try {
    parsed = parse(json);
  } catch (cause) {
    return err(Errors.contractInvalid(`${file} failed validation: the parser threw`, { file }, cause));
  }
  if (!parsed.ok) return err(Errors.contractInvalid(`${file} failed validation: ${parsed.reason}`, { file }));
  return ok(parsed.value);
}

/** Names the first schema issue by field path. A structural type keeps zod out of core. */
export function describeFirstIssue(error: {
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>;
}): string {
  const issue = error.issues[0];
  if (issue === undefined) return 'unknown validation failure';
  const where = issue.path.map(String).join('.') || '(root)';
  return `${where}: ${issue.message}`;
}
