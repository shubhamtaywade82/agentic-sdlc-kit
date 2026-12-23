// packages/cli/src/commands/host-apply.ts
//
// Applies planned host-instruction targets to disk. Never overwrites a file
// the user edited (or one the kit did not write) unless --force is given.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { inspectManaged, upsertBlock, type HostTarget } from '@agentic-sdlc-kit/core';

export type ApplyAction = 'created' | 'updated' | 'unchanged' | 'refused';

export interface ApplyResult {
  readonly path: string;
  readonly action: ApplyAction;
  readonly reason?: string;
}

async function readOrNull(p: string): Promise<string | null> {
  try {
    return await fs.readFile(p, 'utf8');
  } catch {
    return null;
  }
}

interface Decision {
  readonly action: ApplyAction;
  readonly next?: string;
  readonly reason?: string;
}

function decideBlock(existing: string | null, target: HostTarget): Decision {
  const next = upsertBlock(existing, target.content);
  if (existing === null) return { action: 'created', next };
  return next === existing ? { action: 'unchanged' } : { action: 'updated', next };
}

function decideFile(existing: string | null, target: HostTarget, force: boolean): Decision {
  const state = inspectManaged(existing);
  if (state === 'absent') return { action: 'created', next: target.content };
  if (existing === target.content) return { action: 'unchanged' };
  if (state === 'unmodified' || force) return { action: 'updated', next: target.content };
  const why = state === 'modified' ? 'edited since install' : 'not written by the kit';
  return { action: 'refused', reason: `${why}; re-run with --force to replace` };
}

type JsonObject = Record<string, unknown>;

/** Parses a JSON object, or returns null when the text is not one. An absent file is an empty object. */
function parseJsonObject(text: string | null): JsonObject | null {
  if (text === null) return {};
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as JsonObject)
      : null;
  } catch {
    return null;
  }
}

/**
 * The object at `keys`. An absent or null segment reads as an empty object; a segment that is present but not an
 * object returns null, so the caller refuses rather than overwrite what the user put there.
 */
function objectAt(doc: JsonObject, keys: readonly string[]): JsonObject | null {
  let cur: JsonObject = doc;
  for (const k of keys) {
    const v = cur[k];
    if (v === undefined || v === null) return {};
    if (typeof v !== 'object' || Array.isArray(v)) return null;
    cur = v as JsonObject;
  }
  return cur;
}

/** A copy of `doc` with `value` at `keys`, creating or replacing only the objects along that path. */
function setAt(doc: JsonObject, keys: readonly string[], value: unknown): JsonObject {
  const [head, ...rest] = keys;
  if (head === undefined) return doc;
  if (rest.length === 0) return { ...doc, [head]: value };
  const child = doc[head];
  const childObj = typeof child === 'object' && child !== null && !Array.isArray(child) ? (child as JsonObject) : {};
  return { ...doc, [head]: setAt(childObj, rest, value) };
}

function withoutEnv(entry: unknown): unknown {
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return entry;
  const { env: _env, ...rest } = entry as JsonObject;
  return rest;
}

/**
 * Merges one server entry into a JSON config that may hold other servers, under the target's key path (default
 * `mcpServers`). Other entries and keys are kept. An entry the user changed is refused unless --force, the same rule
 * as an edited whole file. Env-only differences are refreshed without --force because env holds installing-shell paths.
 */
function decideMcpServer(existing: string | null, target: HostTarget, force: boolean): Decision {
  const doc = parseJsonObject(existing);
  if (doc === null)
    return { action: 'refused', reason: 'existing file is not a JSON object; fix or remove it' };
  const keys = target.keyPath ?? ['mcpServers'];
  const servers = objectAt(doc, keys);
  if (servers === null) {
    return { action: 'refused', reason: `"${keys.join('.')}" is not an object; fix the file first` };
  }
  const id = target.serverId ?? 'kit';
  const entry: unknown = JSON.parse(target.content);
  const current = servers[id];
  if (current !== undefined && isDeepStrictEqual(current, entry)) return { action: 'unchanged' };
  const envOnlyDiffers = current !== undefined && isDeepStrictEqual(withoutEnv(current), withoutEnv(entry));
  if (current !== undefined && !force && !envOnlyDiffers) {
    return {
      action: 'refused',
      reason: `${keys.join('.')}.${id} differs from the kit entry; re-run with --force to replace`,
    };
  }
  const next = `${JSON.stringify(setAt(doc, [...keys, id], entry), null, 2)}\n`;
  return { action: existing === null ? 'created' : 'updated', next };
}

function decide(existing: string | null, target: HostTarget, force: boolean): Decision {
  if (target.mode === 'block') return decideBlock(existing, target);
  if (target.mode === 'mcp-server') return decideMcpServer(existing, target, force);
  return decideFile(existing, target, force);
}

export async function applyTarget(
  root: string,
  target: HostTarget,
  opts: { force: boolean; dryRun: boolean },
): Promise<ApplyResult> {
  const abs = path.join(root, target.path);
  const existing = await readOrNull(abs);
  const d = decide(existing, target, opts.force);
  if (d.next !== undefined && !opts.dryRun) {
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, d.next, 'utf8');
  }
  return { path: abs, action: d.action, ...(d.reason ? { reason: d.reason } : {}) };
}
