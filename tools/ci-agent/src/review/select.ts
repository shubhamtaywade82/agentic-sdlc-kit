// tools/ci-agent/src/review/select.ts
//
// Which changed files a capped review reads. The diff lists files by path, so taking the first N
// read docs and config ahead of code on any large PR. Files are ranked instead: by class, in an
// order that suits the review kind, then by size of change, then by path. Lockfiles, build output
// and binary files are always last: the model can't review them usefully.

import type { DiffFile } from '../diff-parser.js';
import type { ReviewKind } from './request.js';

export type FileClass = 'source' | 'test' | 'config' | 'docs' | 'generated';

const GENERATED = [
  /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock|[^/]*\.lock)$/,
  /(^|\/)(dist|build|coverage)\//,
  /\.min\.[cm]?js$/,
  /\.snap$/,
];
const TEST = [/(^|\/)(test|tests|__tests__|fixtures)\//, /\.(test|spec)\.[cm]?[jt]sx?$/];
const DOCS = [/\.(md|mdx|rst|txt|adoc)$/i, /(^|\/)docs\//];
const CONFIG = [
  /(^|\/)\.[^/]+\//,
  /\.(json|ya?ml|toml|ini)$/,
  /(^|\/)\.[^/]+$/,
  /\.config\.[cm]?[jt]s$/,
  /(^|\/)Dockerfile[^/]*$/,
];

export function classifyPath(path: string): FileClass {
  if (GENERATED.some((re) => re.test(path))) return 'generated';
  if (TEST.some((re) => re.test(path))) return 'test';
  if (DOCS.some((re) => re.test(path))) return 'docs';
  if (CONFIG.some((re) => re.test(path))) return 'config';
  return 'source';
}

const DEFAULT_ORDER: ReadonlyArray<FileClass> = ['source', 'test', 'config', 'docs'];
const ORDER: Partial<Record<ReviewKind, ReadonlyArray<FileClass>>> = {
  testing: ['test', 'source', 'config', 'docs'],
  documentation: ['docs', 'source', 'config', 'test'],
  // Permissions, workflows and dependency manifests are part of the attack surface.
  security: ['source', 'config', 'test', 'docs'],
};

export interface Selection {
  readonly files: DiffFile[];
  readonly skipped: {
    readonly total: number;
    readonly byClass: Partial<Record<FileClass, number>>;
  };
}

// Code-point order, not localeCompare: the same on every runner, whatever its locale.
const byCodePoint = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function rank(f: DiffFile, order: ReadonlyArray<FileClass>): number {
  const cls = classifyPath(f.path);
  if (f.isBinary) return order.length + 1;
  return cls === 'generated' ? order.length : order.indexOf(cls);
}

/** The `cap` most useful files for this kind of review, and what was left out, by class. */
export function selectFiles(files: readonly DiffFile[], kind: ReviewKind, cap: number): Selection {
  const order = ORDER[kind] ?? DEFAULT_ORDER;
  const ranked = [...files].sort(
    (a, b) =>
      rank(a, order) - rank(b, order) ||
      b.additions + b.deletions - (a.additions + a.deletions) ||
      byCodePoint(a.path, b.path),
  );
  const byClass: Partial<Record<FileClass, number>> = {};
  for (const f of ranked.slice(cap)) {
    const cls = classifyPath(f.path);
    byClass[cls] = (byClass[cls] ?? 0) + 1;
  }
  return {
    files: ranked.slice(0, cap),
    skipped: { total: Math.max(0, files.length - cap), byClass },
  };
}

/** "3 docs, 1 config" — for the review summary. */
export function describeSkipped(byClass: Partial<Record<FileClass, number>>): string {
  return Object.entries(byClass)
    .map(([cls, n]) => `${n} ${cls}`)
    .join(', ');
}
