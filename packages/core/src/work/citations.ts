// packages/core/src/work/citations.ts
//
// Source references in an explanation (UEO-001). The read-only work kinds are
// verified by "evidence citations" (ADR-0052), and this is the first code that
// checks one: the file must exist inside the project and the line must exist.

import { promises as fs, type Stats } from 'node:fs';
import path from 'node:path';
import { isRepoRelativePath } from '@agentic-sdlc-kit/contracts';

export interface SourceReference {
  /** The reference as written, for example `src/auth.ts:42-50`. */
  readonly reference: string;
  readonly path: string;
  readonly line: number;
  readonly endLine: number;
}

export type InvalidReason =
  'missing-file' | 'line-out-of-range' | 'outside-repository' | 'not-a-regular-file' | 'unreadable';

export interface InvalidReference {
  readonly reference: string;
  readonly reason: InvalidReason;
}

export interface CitationReport {
  readonly checked: number;
  readonly invalid: readonly InvalidReference[];
}

// A path, a colon and a line number, with an optional second number for a range.
const REFERENCE = /([A-Za-z0-9._/-]+):([0-9]+)(?:-([0-9]+))?/g;

function isSourcePath(refPath: string): boolean {
  // Without a separator or a dot the token is more likely a clock time or a label.
  return (refPath.includes('/') || refPath.includes('.')) && isRepoRelativePath(refPath);
}

export function findSourceReferences(text: string): SourceReference[] {
  const seen = new Set<string>();
  const found: SourceReference[] = [];
  for (const match of text.matchAll(REFERENCE)) {
    const refPath = match[1] ?? '';
    if (seen.has(match[0]) || !isSourcePath(refPath)) continue;
    seen.add(match[0]);
    const line = Number(match[2]);
    found.push({
      reference: match[0],
      path: refPath,
      line,
      endLine: match[3] === undefined ? line : Number(match[3]),
    });
  }
  return found;
}

function lineCount(content: string): number {
  if (content.length === 0) return 0;
  return content.split('\n').length - (content.endsWith('\n') ? 1 : 0);
}

async function referenceProblem(
  projectRoot: string,
  ref: SourceReference,
): Promise<InvalidReason | undefined> {
  const root = path.resolve(projectRoot);
  const target = path.resolve(root, ref.path);
  if (!target.startsWith(`${root}${path.sep}`)) return 'outside-repository';
  let stat: Stats;
  try {
    stat = await fs.lstat(target);
  } catch {
    return 'missing-file';
  }
  // lstat, not stat: a symbolic link is never followed out of the project.
  if (!stat.isFile()) return 'not-a-regular-file';
  let content: string;
  try {
    content = await fs.readFile(target, 'utf8');
  } catch {
    return 'unreadable';
  }
  const lines = lineCount(content);
  if (ref.line < 1 || ref.endLine < ref.line || ref.endLine > lines) return 'line-out-of-range';
  return undefined;
}

export async function checkSourceReferences(
  projectRoot: string,
  references: readonly SourceReference[],
): Promise<CitationReport> {
  const invalid: InvalidReference[] = [];
  for (const ref of references) {
    const reason = await referenceProblem(projectRoot, ref);
    if (reason !== undefined) invalid.push({ reference: ref.reference, reason });
  }
  return { checked: references.length, invalid };
}
