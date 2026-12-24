// Repository and path scope enforcement (D3-POL-02).
//
// Pure string checks plus an optional realpath check. A path is in scope only
// when it stays inside the repository root, contains no traversal segment, and
// is covered by one of the allowed prefixes. Protected paths are refused even
// when an allowed prefix would cover them.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

export interface PathScopeDenial {
  readonly path: string;
  readonly reason: string;
}

export interface PathScopeReport {
  readonly ok: boolean;
  readonly allowed: readonly string[];
  readonly denied: readonly PathScopeDenial[];
}

const DEFAULT_PROTECTED: readonly string[] = [
  '.git',
  '.ai-kit/state',
  '.ai-kit/journal',
  '.ai-kit/reports',
  '.ai-kit/worktrees',
];

function normalize(input: string): string | null {
  if (typeof input !== 'string' || input.length === 0 || input.includes('\0')) return null;
  const converted = input.replace(/\\/g, '/');
  if (path.posix.isAbsolute(converted)) return null;
  const segments: string[] = [];
  for (const segment of converted.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') return null;
    segments.push(segment);
  }
  return segments.join('/');
}

function isPrefixOrEqual(candidate: string, prefix: string): boolean {
  const normalizedPrefix = normalize(prefix);
  if (normalizedPrefix === null) return false;
  if (normalizedPrefix === '') return true;
  return candidate === normalizedPrefix || candidate.startsWith(`${normalizedPrefix}/`);
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export function normalizeScopedPath(value: string): string | null {
  return normalize(value);
}

export function checkPathScope(options: {
  readonly root?: string;
  readonly paths: readonly string[];
  readonly allowedPaths?: readonly string[];
  readonly protectedPaths?: readonly string[];
}): PathScopeReport {
  const protectedPaths = options.protectedPaths ?? DEFAULT_PROTECTED;
  const allowedPaths = options.allowedPaths ?? [];
  const allowed: string[] = [];
  const denied: PathScopeDenial[] = [];

  for (const candidate of options.paths) {
    const normalized = normalize(candidate);
    if (normalized === null) {
      denied.push({ path: candidate, reason: 'path is absolute, empty, or contains traversal' });
      continue;
    }
    if (protectedPaths.some((protectedPath) => isPrefixOrEqual(normalized, protectedPath))) {
      denied.push({ path: candidate, reason: 'path is protected' });
      continue;
    }
    if (allowedPaths.length > 0 && !allowedPaths.some((allowedPath) => isPrefixOrEqual(normalized, allowedPath))) {
      denied.push({ path: candidate, reason: 'path is outside the allowed scope' });
      continue;
    }
    allowed.push(normalized);
  }

  return { ok: denied.length === 0, allowed, denied };
}

export async function canonicalizeWithinRoot(root: string, candidate: string): Promise<Result<string>> {
  const normalized = normalize(candidate);
  if (normalized === null) {
    return { ok: false, error: Errors.contractInvalid(`path is absolute, empty, or contains traversal: ${candidate}`) };
  }
  const resolvedRoot = path.resolve(root);
  const resolvedCandidate = path.resolve(root, normalized || '.');
  if (!isInside(resolvedRoot, resolvedCandidate)) {
    return { ok: false, error: Errors.contractInvalid(`path escapes repository root: ${candidate}`) };
  }
  try {
    const realRoot = await fs.realpath(root);
    const parent = path.dirname(resolvedCandidate);
    const realParent = await fs.realpath(parent).catch(() => parent);
    if (!isInside(realRoot, realParent)) {
      return { ok: false, error: Errors.contractInvalid(`path escapes repository root through a link: ${candidate}`) };
    }
    const realCandidate = await fs.realpath(resolvedCandidate).catch(() => resolvedCandidate);
    if (!isInside(realRoot, realCandidate)) {
      return { ok: false, error: Errors.contractInvalid(`path escapes repository root through a link: ${candidate}`) };
    }
  } catch (err) {
    return { ok: false, error: Errors.contractInvalid(`cannot resolve path ${candidate}: ${(err as Error).message}`) };
  }
  return { ok: true, value: normalized };
}

export const DEFAULT_PROTECTED_PATHS = DEFAULT_PROTECTED;