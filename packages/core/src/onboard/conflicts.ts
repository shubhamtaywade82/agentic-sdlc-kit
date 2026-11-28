// packages/core/src/onboard/conflicts.ts
//
// Declaration conflicts and missing tools for `kit onboard --dry-run`
// (platform roadmap Phase 2). Deliberately narrow and deterministic:
//   - two config files for one tool (for example .eslintrc.json and
//     eslint.config.js): the tool may read one of them, or both;
//   - the same instruction statement in two sources.
// Value comparisons across tsconfig files are not reported: `extends` makes an
// overriding value the intended behaviour, not a conflict.

import { promises as fs, constants as fsConstants } from 'node:fs';
import path from 'node:path';
import type { CandidateStandard, DeclarationConflict, MissingTool } from '@agentic-sdlc-kit/contracts';

/** The shape the orchestrator passes in; kept structural to avoid a cycle. */
export interface HarvestedLike {
  readonly spec: { readonly rel: string; readonly tool?: string; readonly multipleIsConflict?: boolean };
  readonly present: boolean;
}

// Tool name to the executable it installs.
export const TOOL_BINARY: Readonly<Record<string, string>> = {
  eslint: 'eslint',
  prettier: 'prettier',
  rubocop: 'rubocop',
  'golangci-lint': 'golangci-lint',
};

function normalizeStatement(statement: string): string {
  return statement.toLowerCase().replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();
}

function multipleConfigConflicts(harvested: readonly HarvestedLike[]): DeclarationConflict[] {
  const byTool = new Map<string, string[]>();
  for (const h of harvested) {
    if (!h.present || h.spec.tool === undefined || h.spec.multipleIsConflict !== true) continue;
    byTool.set(h.spec.tool, [...(byTool.get(h.spec.tool) ?? []), h.spec.rel]);
  }
  return [...byTool]
    .filter(([, paths]) => paths.length >= 2)
    .map(([tool, paths]) => ({
      kind: 'multiple-config-files' as const,
      subject: tool,
      paths,
      detail: `${paths.join(' and ')} both configure ${tool}; keep one so the effective configuration is unambiguous`,
    }));
}

function duplicateStatementConflicts(candidates: readonly CandidateStandard[]): DeclarationConflict[] {
  const groups = new Map<string, Set<string>>();
  for (const c of candidates) {
    const key = normalizeStatement(c.statement);
    groups.set(key, (groups.get(key) ?? new Set()).add(c.source.path));
  }
  return [...groups]
    .filter(([, paths]) => paths.size >= 2)
    .map(([, paths]) => ({
      kind: 'duplicate-statement' as const,
      subject: 'declared-standards',
      paths: [...paths].sort(),
      detail: `the same instruction appears in ${paths.size} sources; the copies can drift apart`,
    }));
}

/** Pure: conflicts from the harvested sources and candidates. */
export function findConflicts(
  harvested: readonly HarvestedLike[],
  candidates: readonly CandidateStandard[],
): DeclarationConflict[] {
  return [...multipleConfigConflicts(harvested), ...duplicateStatementConflicts(candidates)];
}

async function onPath(bin: string, env: NodeJS.ProcessEnv): Promise<boolean> {
  const dirs = (env['PATH'] ?? '').split(path.delimiter).filter((d) => d.length > 0);
  for (const dir of dirs) {
    try {
      await fs.access(path.join(dir, bin), fsConstants.X_OK);
      return true;
    } catch {
      // not in this directory
    }
  }
  return false;
}

async function installedLocally(projectRoot: string, bin: string): Promise<boolean> {
  try {
    await fs.access(path.join(projectRoot, 'node_modules', '.bin', bin), fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Tools named by present configuration files that are not installed, looked
 * up on PATH and in node_modules/.bin. Machine-dependent by design: the report
 * states that. Read-only; nothing is executed.
 */
export async function toolsMissing(
  projectRoot: string,
  harvested: readonly HarvestedLike[],
  env: NodeJS.ProcessEnv = process.env,
): Promise<MissingTool[]> {
  const seen = new Set<string>();
  const missing: MissingTool[] = [];
  for (const h of harvested) {
    const tool = h.spec.tool;
    if (!h.present || tool === undefined || seen.has(tool)) continue;
    const bin = TOOL_BINARY[tool];
    if (bin === undefined) continue;
    seen.add(tool);
    const found = (await installedLocally(projectRoot, bin)) || (await onPath(bin, env));
    if (!found) missing.push({ tool, declaredIn: h.spec.rel });
  }
  return missing;
}
