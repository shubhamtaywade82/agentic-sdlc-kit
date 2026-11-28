// packages/core/src/learning/engineering-store.ts
//
// The canonical engineering memory file (ADR-0025): EngineeringMemoryEntry records under the
// gitignored state directory. Each record is validated on read; a corrupt file is an error.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  EngineeringMemoryEntrySchema,
  Errors,
  err,
  ok,
  type EngineeringMemoryEntry,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { kitStateRoot } from '../workflows/state-root.js';

export function engineeringMemoryPath(projectRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(kitStateRoot(projectRoot, env), 'state', 'engineering-memory.json');
}

export async function readEngineeringMemory(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Result<EngineeringMemoryEntry[]>> {
  const file = engineeringMemoryPath(projectRoot, env);
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return ok([]);
    return err(Errors.internal('cannot read engineering memory', { file }, cause));
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (cause) {
    return err(Errors.contractInvalid('engineering memory is not valid JSON', { file }, cause));
  }
  const list = Array.isArray(json) ? json : null;
  if (list === null) return err(Errors.contractInvalid('engineering memory must be a JSON array', { file }));
  const entries: EngineeringMemoryEntry[] = [];
  for (const item of list) {
    const parsed = EngineeringMemoryEntrySchema.safeParse(item);
    if (!parsed.success) return err(Errors.contractInvalid('an engineering memory entry failed validation', { file }));
    entries.push(parsed.data);
  }
  return ok(entries);
}

/** Writes the whole file atomically after validating every entry. */
export async function writeEngineeringMemory(
  projectRoot: string,
  entries: readonly EngineeringMemoryEntry[],
  env: NodeJS.ProcessEnv = process.env,
): Promise<Result<string>> {
  for (const entry of entries) {
    const parsed = EngineeringMemoryEntrySchema.safeParse(entry);
    if (!parsed.success) return err(Errors.contractInvalid('refusing to write an invalid memory entry', { id: entry.id }));
  }
  const file = engineeringMemoryPath(projectRoot, env);
  const tmp = `${file}.tmp-${process.pid}`;
  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(tmp, `${JSON.stringify(entries, null, 2)}\n`, 'utf8');
    await fs.rename(tmp, file);
  } catch (cause) {
    await fs.rm(tmp, { force: true }).catch(() => undefined);
    return err(Errors.internal('cannot write engineering memory', { file }, cause));
  }
  return ok(file);
}
