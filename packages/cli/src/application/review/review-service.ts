// packages/cli/src/application/review/review-service.ts
//
// CLI orchestration layer for first-class code reviews: pins git diff/revision,
// runs deterministic scanners, attaches optional code-intelligence provenance,
// and delegates state transitions and verification to @agentic-sdlc-kit/core.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  Errors,
  type CodeIntelProvenance,
  type JournalActor,
  type ProjectProfile,
  type Result,
  type ReviewFinding,
  type ReviewReport,
  type ReviewRunState,
} from '@agentic-sdlc-kit/contracts';
import {
  finalizeReviewRun,
  loadReviewRunState,
  parseProfileFromYaml,
  recordReviewAnalysis,
  recordReviewCollection,
  resolveReviewFinding,
  runToSettlement,
  startReviewRun,
} from '@agentic-sdlc-kit/core';
import { createCodeIntelligenceProvider } from '../code-intelligence/index.js';
import { runReviewScanners, type ReviewCommandExecutor } from './scanner-runner.js';
import type { ContractPointer } from './structural-checks.js';

export interface StartReviewServiceInput {
  readonly projectRoot: string;
  readonly runId: string;
  readonly baseRef?: string;
  readonly files?: readonly string[];
  readonly specPath?: string;
  readonly actor?: JournalActor;
}

export interface CollectReviewServiceResult {
  readonly state: ReviewRunState;
  readonly contractPointers: readonly ContractPointer[];
  readonly codeIntelSummary?: unknown;
  readonly provenance?: CodeIntelProvenance;
}

async function gitCmd(root: string, args: readonly string[]): Promise<Result<string>> {
  const res = await runToSettlement('git', ['-C', root, ...args], root, 10_000, 1024 * 1024);
  if (res.spawnError !== undefined || res.exitCode !== 0) {
    return {
      ok: false,
      error: Errors.contractInvalid(`git ${args[0] ?? ''} failed: ${res.spawnError ?? res.stderr.trim()}`),
    };
  }
  return { ok: true, value: res.stdout.trim() };
}

async function resolveDiffFiles(root: string, baseRef: string): Promise<string[]> {
  const [committed, tracked, untracked] = await Promise.all([
    gitCmd(root, ['diff', '--name-only', `${baseRef}...HEAD`]),
    gitCmd(root, ['diff', '--name-only', 'HEAD']),
    gitCmd(root, ['ls-files', '--others', '--exclude-standard']),
  ]);
  const lines = (res: Result<string>): string[] =>
    res.ok ? res.value.split('\n').map((s) => s.trim()).filter(Boolean) : [];
  return [...new Set([...lines(committed), ...lines(tracked), ...lines(untracked)])].sort();
}

async function readProfile(root: string): Promise<Result<ProjectProfile | undefined>> {
  try {
    const yaml = await fs.readFile(path.join(root, '.ai-kit', 'project.yml'), 'utf8');
    return parseProfileFromYaml(yaml);
  } catch {
    return { ok: true, value: undefined };
  }
}

function degradedProvenance(
  profile: ProjectProfile,
  revision: string,
  err: unknown,
): CodeIntelProvenance {
  return {
    providerId: profile.codeIntelligence?.provider ?? 'external',
    schemaVersion: '1.0',
    revision,
    truncated: false,
    unverifiedNotes: [`Code intelligence unavailable: ${(err as Error).message}`],
  };
}

async function collectCodeIntel(
  profile: ProjectProfile | undefined,
  state: ReviewRunState,
  projectRoot: string,
): Promise<Result<{ provenance?: CodeIntelProvenance; summary?: unknown }>> {
  if (!profile) return { ok: true, value: {} };
  const created = createCodeIntelligenceProvider({
    profile,
    projectRoot,
    expectedRevision: state.revision,
    workflowId: state.runId,
  });
  if (!created) return { ok: true, value: {} };
  try {
    const repo = await created.provider.discoverProject(projectRoot);
    const impact = await created.provider.analyzeImpact(
      repo.registeredId,
      state.runId,
      [...state.files],
    );
    const provenance: CodeIntelProvenance = {
      providerId: profile.codeIntelligence?.provider ?? 'external',
      schemaVersion: '1.0',
      revision: impact.provenance.revision,
      truncated: false,
      unverifiedNotes: [...impact.unverifiedRisks],
    };
    return { ok: true, value: { provenance, summary: impact } };
  } catch (err) {
    if (created.failOpen) return { ok: true, value: { provenance: degradedProvenance(profile, state.revision, err) } };
    return { ok: false, error: Errors.verificationFailed((err as Error).message) };
  }
}

export async function startReview(input: StartReviewServiceInput): Promise<Result<ReviewRunState>> {
  const baseRef = input.baseRef ?? 'HEAD';
  const rev = await gitCmd(input.projectRoot, ['rev-parse', 'HEAD']);
  const revision = rev.ok ? rev.value : 'NO_GIT_HEAD';
  const files = input.files
    ? [...input.files]
    : rev.ok
      ? await resolveDiffFiles(input.projectRoot, baseRef)
      : [];
  return startReviewRun({
    projectRoot: input.projectRoot,
    runId: input.runId,
    baseRef,
    headRef: 'HEAD',
    revision,
    files,
    ...(input.specPath !== undefined ? { specPath: input.specPath } : {}),
    ...(input.actor !== undefined ? { actor: input.actor } : {}),
  });
}

export interface CollectReviewServiceOptions {
  readonly projectRoot: string;
  readonly runId: string;
  readonly actor?: JournalActor;
  readonly scanners?: readonly string[];
  readonly executor?: ReviewCommandExecutor;
}

function normalizeCollectOpts(
  projectRootOrOpts: string | CollectReviewServiceOptions,
  runIdArg?: string,
  actorArg?: JournalActor,
  executorArg?: ReviewCommandExecutor,
): CollectReviewServiceOptions {
  if (typeof projectRootOrOpts !== 'string') return projectRootOrOpts;
  return {
    projectRoot: projectRootOrOpts,
    runId: runIdArg ?? '',
    ...(actorArg ? { actor: actorArg } : {}),
    ...(executorArg ? { executor: executorArg } : {}),
  };
}

export async function collectReview(
  projectRootOrOpts: string | CollectReviewServiceOptions,
  runIdArg?: string,
  actorArg?: JournalActor,
  executorArg?: ReviewCommandExecutor,
): Promise<Result<CollectReviewServiceResult>> {
  const opts = normalizeCollectOpts(projectRootOrOpts, runIdArg, actorArg, executorArg);
  if (!opts.runId.trim()) {
    return { ok: false, error: Errors.contractInvalid('runId is required for collectReview') };
  }
  const loaded = await loadReviewRunState(opts.projectRoot, opts.runId);
  if (!loaded.ok) return loaded;
  const profileRes = await readProfile(opts.projectRoot);
  if (!profileRes.ok) return profileRes;
  const profile = profileRes.value;
  const scanners = opts.scanners ?? profile?.review?.scanners;
  const scanned = await runReviewScanners({
    projectRoot: opts.projectRoot,
    changedFiles: loaded.value.files,
    stacks: profile?.stack ?? [],
    ...(scanners ? { scanners } : {}),
    ...(opts.executor ? { executor: opts.executor } : {}),
  });
  const intelRes = await collectCodeIntel(profile, loaded.value, opts.projectRoot);
  if (!intelRes.ok) return intelRes;
  const saved = await recordReviewCollection({
    projectRoot: opts.projectRoot,
    runId: opts.runId,
    scannerRuns: scanned.scannerRuns,
    findings: scanned.findings,
    ...(intelRes.value.provenance ? { codeIntelProvenance: intelRes.value.provenance } : {}),
    ...(opts.actor ? { actor: opts.actor } : {}),
  });
  if (!saved.ok) return saved;
  return {
    ok: true,
    value: {
      state: saved.value,
      contractPointers: scanned.contractPointers,
      ...(intelRes.value.summary !== undefined ? { codeIntelSummary: intelRes.value.summary } : {}),
      ...(intelRes.value.provenance ? { provenance: intelRes.value.provenance } : {}),
    },
  };
}

export async function analyzeReview(opts: {
  readonly projectRoot: string;
  readonly runId: string;
  readonly standardsAssessment: string;
  readonly specificationAssessment: string;
  readonly findings: readonly ReviewFinding[];
  readonly actor?: JournalActor;
}): Promise<Result<ReviewRunState>> {
  return recordReviewAnalysis(opts);
}

export async function resolveReview(opts: {
  readonly projectRoot: string;
  readonly runId: string;
  readonly findingId: string;
  readonly disposition: 'fixed' | 'waived';
  readonly waiverReason?: string;
  readonly actor?: JournalActor;
}): Promise<Result<ReviewRunState>> {
  return resolveReviewFinding(opts);
}

export async function verifyReview(
  projectRoot: string,
  runId: string,
  actor?: JournalActor,
): Promise<Result<ReviewReport>> {
  const rev = await gitCmd(projectRoot, ['rev-parse', 'HEAD']);
  const currentRevision = rev.ok ? rev.value : 'NO_GIT_HEAD';
  return finalizeReviewRun({
    projectRoot,
    runId,
    currentRevision,
    ...(actor ? { actor } : {}),
  });
}
