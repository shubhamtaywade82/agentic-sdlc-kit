// packages/cli/src/application/review/scanner-runner.ts
//
// Bounded deterministic scanner runner for code review collection.
// Executes configured/preset tools with shell: false, parses JSON outputs,
// evaluates constitution rules, and merges structural diff findings.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type {
  ReviewFinding,
  ScannerRunSummary,
} from '@agentic-sdlc-kit/contracts';
import { evaluateConstitution, runToSettlement } from '@agentic-sdlc-kit/core';
import { constitutionAdapters } from '../rule-adapters/index.js';
import { loadReviewPresets, type ScannerPreset } from './preset-loader.js';
import { makeFinding, nextId } from './scanner-finding-helpers.js';
import { parseScannerJson } from './scanner-parsers.js';
import { runStructuralChecks, type ContractPointer } from './structural-checks.js';

const DEFAULT_TIMEOUT_MS = 120_000;
const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;

export type ReviewCommandExecutor = (
  argv: readonly string[],
  opts: { cwd: string; timeoutMs: number; maxOutputBytes: number },
) => Promise<{
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  truncated: boolean;
  durationMs: number;
  spawnError?: string;
}>;

export interface ScannerCollectionOptions {
  readonly projectRoot: string;
  readonly changedFiles: readonly string[];
  readonly stacks: readonly string[];
  readonly scanners?: readonly string[];
  readonly executor?: ReviewCommandExecutor;
}

export interface ScannerCollectionResult {
  readonly scannerRuns: ScannerRunSummary[];
  readonly findings: ReviewFinding[];
  readonly contractPointers: ContractPointer[];
}

export const defaultExecutor: ReviewCommandExecutor = async (argv, opts) => {
  const [cmd, ...args] = argv;
  if (!cmd) {
    return {
      exitCode: null,
      stdout: '',
      stderr: 'Scanner preset has empty argv',
      timedOut: false,
      truncated: false,
      durationMs: 0,
      spawnError: 'empty argv',
    };
  }
  return runToSettlement(cmd, args, opts.cwd, opts.timeoutMs, opts.maxOutputBytes);
};

async function anyExists(root: string, files: readonly string[]): Promise<boolean> {
  for (const rel of files) {
    const ok = await fs.access(path.join(root, rel)).then(
      () => true,
      () => false,
    );
    if (ok) return true;
  }
  return false;
}

function targetFilesFor(preset: ScannerPreset, changedFiles: readonly string[]): string[] {
  if (preset.files) {
    return changedFiles.filter((f) => preset.files!.includes(f));
  }
  if (preset.extensions) {
    return changedFiles.filter((f) => preset.extensions!.some((ext) => f.endsWith(ext)));
  }
  return [...changedFiles];
}

export async function isScannerApplicable(
  preset: ScannerPreset,
  opts: ScannerCollectionOptions,
  matchingFiles: readonly string[],
): Promise<boolean> {
  if (opts.scanners && !opts.scanners.includes(preset.id)) return false;
  if (!Array.isArray(preset.stacks) || !preset.stacks.some((s) => opts.stacks.includes(s))) {
    return false;
  }
  if (matchingFiles.length === 0) return false;
  if (preset.requiresAny && !(await anyExists(opts.projectRoot, preset.requiresAny))) {
    return false;
  }
  return true;
}

interface ScannerExecParams {
  readonly preset: ScannerPreset;
  readonly realRoot: string;
  readonly targets: readonly string[];
  readonly executor: ReviewCommandExecutor;
  readonly offset: number;
}

async function runOneScanner(
  params: ScannerExecParams,
): Promise<{ run: ScannerRunSummary; findings: ReviewFinding[] }> {
  const { preset, realRoot, targets, executor, offset } = params;
  const argv = preset.passFiles ? [...preset.argv, ...targets] : [...preset.argv];
  const res = await executor(argv, {
    cwd: realRoot,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    maxOutputBytes: DEFAULT_MAX_BYTES,
  });
  if (res.spawnError !== undefined) {
    return {
      run: { scannerId: preset.id, status: 'skipped', findingCount: 0, command: argv, required: preset.optional !== true, durationMs: res.durationMs, reason: res.spawnError },
      findings: [],
    };
  }
  if (res.timedOut || res.truncated) {
    const reason = res.timedOut ? 'timed out' : 'output truncated';
    return { run: { scannerId: preset.id, status: 'failed', findingCount: 0, command: argv, required: preset.optional !== true, durationMs: res.durationMs, reason }, findings: [] };
  }
  const parsed = parseScannerJson(preset.id, res.stdout, realRoot, offset);
  if (parsed === null) {
    return {
      run: { scannerId: preset.id, status: 'failed', findingCount: 0, command: argv, required: preset.optional !== true, durationMs: res.durationMs, reason: 'malformed scanner JSON output' },
      findings: [],
    };
  }
  const status = parsed.findings.length > 0 ? 'failed' : res.exitCode === 0 ? 'passed' : 'failed';
  return {
    run: { scannerId: preset.id, status, findingCount: parsed.findings.length, command: argv, required: preset.optional !== true, durationMs: res.durationMs },
    findings: parsed.findings,
  };
}

async function collectConstitutionFindings(
  opts: ScannerCollectionOptions,
  offset: number,
): Promise<{ run: ScannerRunSummary; findings: ReviewFinding[] }> {
  const evalRes = await evaluateConstitution({
    projectRoot: opts.projectRoot,
    stacks: opts.stacks,
    files: opts.changedFiles,
    adapters: constitutionAdapters(),
  });
  if (!evalRes.ok) {
    return { run: { scannerId: 'constitution', status: 'failed', findingCount: 0, required: true, reason: evalRes.error.message }, findings: [] };
  }
  const findings: ReviewFinding[] = [];
  for (const r of evalRes.value.results) {
    if (r.outcome !== 'violations') continue;
    for (const v of r.violations) {
      findings.push(
        makeFinding({
          id: nextId(offset, findings.length),
          severity: r.mode === 'blocking' ? 'P1' : 'P2',
          classification: 'architecture',
          adjudication: r.mode === 'blocking' ? 'confirmed' : 'hypothesis',
          tool: 'constitution',
          ruleId: v.ruleId,
          path: v.path,
          line: v.line ?? 1,
          title: `${v.ruleId}: ${v.message}`,
          scenario: `Constitution rule ${v.ruleId} flagged ${v.path}.`,
          impact: 'Violates project engineering constitution rule.',
          evidence: v.message,
          action: `Resolve ${v.ruleId} violation at ${v.path}:${v.line ?? 1}.`,
        }),
      );
    }
  }
  const status = evalRes.value.gate === 'passed' ? 'passed' : 'failed';
  // Constitution is never optional: a rule violation or an unevaluable constitution must block.
  return { run: { scannerId: 'constitution', status, findingCount: findings.length, required: true }, findings };
}

export async function runReviewScanners(
  opts: ScannerCollectionOptions,
): Promise<ScannerCollectionResult> {
  const realRoot = await fs.realpath(opts.projectRoot);
  const presets = await loadReviewPresets();
  const executor = opts.executor ?? defaultExecutor;
  const structural = await runStructuralChecks(realRoot, opts.changedFiles, 1);
  const scannerRuns: ScannerRunSummary[] = [...structural.runs];
  const findings: ReviewFinding[] = [...structural.findings];

  for (const preset of presets.scanners) {
    const targets = targetFilesFor(preset, opts.changedFiles);
    if (!(await isScannerApplicable(preset, opts, targets))) continue;
    const outcome = await runOneScanner({
      preset,
      realRoot,
      targets,
      executor,
      offset: findings.length + 1,
    });
    scannerRuns.push(outcome.run);
    findings.push(...outcome.findings);
  }
  const constitution = await collectConstitutionFindings(opts, findings.length + 1);
  scannerRuns.push(constitution.run);
  findings.push(...constitution.findings);
  return { scannerRuns, findings, contractPointers: structural.contractPointers };
}
