// packages/cli/src/application/review/structural-checks.ts
//
// Deterministic diff-level structural checks (lockfile sync, schema dump sync,
// test presence) and data-driven contract pointers to domain skills.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { ReviewFinding, ScannerRunSummary } from '@agentic-sdlc-kit/contracts';
import { loadReviewPresets, type ReviewPresets } from './preset-loader.js';
import { makeFinding, nextId } from './scanner-finding-helpers.js';

export interface ContractPointer {
  readonly skill: string;
  readonly paths: string[];
}

export interface StructuralCheckResult {
  readonly runs: ScannerRunSummary[];
  readonly findings: ReviewFinding[];
  readonly contractPointers: ContractPointer[];
}

async function fileExists(projectRoot: string, rel: string): Promise<boolean> {
  return fs.access(path.join(projectRoot, rel)).then(
    () => true,
    () => false,
  );
}

function deriveContractPointers(
  changedFiles: readonly string[],
  presets: ReviewPresets,
): ContractPointer[] {
  const bySkill = new Map<string, string[]>();
  for (const file of changedFiles) {
    for (const entry of presets.contractPointers) {
      if (!new RegExp(entry.pattern).test(file)) continue;
      const list = bySkill.get(entry.skill) ?? [];
      list.push(file);
      bySkill.set(entry.skill, list);
    }
  }
  return [...bySkill.entries()]
    .map(([skill, paths]) => ({ skill, paths: [...new Set(paths)].sort() }))
    .sort((a, b) => a.skill.localeCompare(b.skill));
}

interface StructuralCtx {
  readonly root: string;
  readonly changedFiles: readonly string[];
  readonly changed: ReadonlySet<string>;
  readonly presets: ReviewPresets;
  readonly findings: ReviewFinding[];
  readonly offset: number;
}

async function checkLocks(ctx: StructuralCtx): Promise<ScannerRunSummary> {
  let checked = 0;
  let failed = 0;
  for (const pair of ctx.presets.structuralRules.lockPairs) {
    if (!ctx.changed.has(pair.manifest)) continue;
    if (!(await fileExists(ctx.root, pair.lockfile))) continue;
    checked += 1;
    if (ctx.changed.has(pair.lockfile)) continue;
    failed += 1;
    ctx.findings.push(
      makeFinding({
        id: nextId(ctx.offset, ctx.findings.length),
        severity: 'P1',
        classification: 'dependency',
        adjudication: 'confirmed',
        tool: 'structural',
        ruleId: 'dependency-lock-sync',
        path: pair.manifest,
        line: 1,
        title: `${pair.manifest} changed without ${pair.lockfile}`,
        scenario: `Dependency manifest ${pair.manifest} was modified without updating ${pair.lockfile}.`,
        impact: 'Lockfile drift causes non-reproducible installs or CI failures.',
        evidence: `${pair.manifest} is in diff; ${pair.lockfile} is absent.`,
        action: pair.hint,
      }),
    );
  }
  return {
    scannerId: 'dependency_lock_sync',
    status: checked === 0 ? 'not_applicable' : failed > 0 ? 'failed' : 'passed',
    findingCount: failed,
  };
}

async function checkMigrations(ctx: StructuralCtx): Promise<ScannerRunSummary> {
  const migRegex = new RegExp(ctx.presets.structuralRules.migrationPattern);
  const migrations = ctx.changedFiles.filter((f) => migRegex.test(f));
  if (migrations.length === 0) {
    return { scannerId: 'migration_integrity', status: 'not_applicable', findingCount: 0 };
  }
  const trackedSchemas: string[] = [];
  for (const s of ctx.presets.structuralRules.schemaFiles) {
    if (await fileExists(ctx.root, s)) trackedSchemas.push(s);
  }
  if (trackedSchemas.length > 0 && !trackedSchemas.some((s) => ctx.changed.has(s))) {
    ctx.findings.push(
      makeFinding({
        id: nextId(ctx.offset, ctx.findings.length),
        severity: 'P1',
        classification: 'migration',
        adjudication: 'confirmed',
        tool: 'structural',
        ruleId: 'migration-schema-sync',
        path: migrations[0]!,
        line: 1,
        title: `Migration changed without updating ${trackedSchemas.join(' or ')}`,
        scenario: 'Database migration changed without corresponding schema dump update.',
        impact: 'Schema dump drifts from migrations.',
        evidence: `Changed migration(s): ${migrations.join(', ')}.`,
        action: `Run migrations locally and include ${trackedSchemas.join(' / ')} in the diff.`,
      }),
    );
    return { scannerId: 'migration_integrity', status: 'failed', findingCount: 1 };
  }
  return { scannerId: 'migration_integrity', status: 'passed', findingCount: 0 };
}

function checkTestPresence(
  changedFiles: readonly string[],
  presets: ReviewPresets,
  findings: ReviewFinding[],
  offset: number,
): ScannerRunSummary {
  const srcRe = new RegExp(presets.structuralRules.sourcePattern);
  const testRe = new RegExp(presets.structuralRules.testPattern);
  const sources = changedFiles.filter((f) => srcRe.test(f) && !testRe.test(f));
  if (sources.length === 0) {
    return { scannerId: 'test_presence', status: 'not_applicable', findingCount: 0 };
  }
  if (changedFiles.some((f) => testRe.test(f))) {
    return { scannerId: 'test_presence', status: 'passed', findingCount: 0 };
  }
  findings.push(
    makeFinding({
      id: nextId(offset, findings.length),
      severity: 'P3',
      classification: 'testing',
      adjudication: 'hypothesis',
      tool: 'structural',
      ruleId: 'test-presence',
      path: sources[0]!,
      line: 1,
      title: `${sources.length} source file(s) changed without test changes`,
      scenario: 'Production source changed without accompanying test updates.',
      impact: 'New behavior or regressions may lack test coverage.',
      evidence: `Changed source files: ${sources.slice(0, 5).join(', ')}.`,
      action: 'Confirm existing specs cover this change or add targeted regression tests.',
    }),
  );
  return { scannerId: 'test_presence', status: 'warn', findingCount: 1 };
}

export async function runStructuralChecks(
  projectRoot: string,
  changedFiles: readonly string[],
  idOffset = 1,
): Promise<StructuralCheckResult> {
  const presets = await loadReviewPresets();
  const findings: ReviewFinding[] = [];
  const ctx: StructuralCtx = {
    root: projectRoot,
    changedFiles,
    changed: new Set(changedFiles),
    presets,
    findings,
    offset: idOffset,
  };
  const runs = [
    await checkLocks(ctx),
    await checkMigrations(ctx),
    checkTestPresence(changedFiles, presets, findings, idOffset),
  ];
  return { runs, findings, contractPointers: deriveContractPointers(changedFiles, presets) };
}
