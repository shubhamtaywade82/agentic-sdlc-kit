// packages/core/src/tdd/strength/evidence.ts
// Turning one executor outcome into a StrengthEvidence record. Every failure mode is recorded as
// `incomplete` with zero counts; only a parsed report yields a score.

import {
  STRENGTH_EVIDENCE_SCHEMA_VERSION,
  resolveStrengthStatus,
  type MutationTool,
  type StrengthEvidence,
  type StrengthSettings,
} from '@agentic-sdlc-kit/contracts';
import { parseMutationScore } from './parsers.js';
import type { MutationScoreParse, StrengthOutcome } from './types.js';

interface EvidenceArgs {
  readonly tool: MutationTool;
  readonly outcome: StrengthOutcome;
  readonly settings: StrengthSettings;
  readonly scopeFiles: readonly string[];
  readonly taskId?: string;
}

function baseEvidence(args: EvidenceArgs) {
  const { tool, outcome, settings, scopeFiles } = args;
  return {
    schemaVersion: STRENGTH_EVIDENCE_SCHEMA_VERSION,
    tool,
    threshold: settings.threshold,
    scope: settings.scope,
    scopeFiles: [...scopeFiles],
    durationMs: outcome.durationMs,
    budgetMs: settings.budgetMs,
    ...(args.taskId !== undefined ? { taskId: args.taskId } : {}),
  };
}

type EvidenceBase = ReturnType<typeof baseEvidence>;

function incomplete(base: EvidenceBase, summary: string): StrengthEvidence {
  return {
    ...base,
    status: 'incomplete' as const,
    mutantsGenerated: 0,
    mutantsKilled: 0,
    mutantsSurvived: 0,
    summary,
  };
}

function scored(
  base: EvidenceBase,
  parsed: MutationScoreParse,
  settings: StrengthSettings,
): StrengthEvidence {
  const status = resolveStrengthStatus(parsed.score, settings.threshold);
  return {
    ...base,
    status,
    score: parsed.score,
    mutantsGenerated: parsed.generated,
    mutantsKilled: parsed.killed,
    mutantsSurvived: parsed.generated - parsed.killed,
    summary: `${parsed.killed}/${parsed.generated} mutants killed (${parsed.score}% vs threshold ${settings.threshold}%) — ${status}`,
  };
}

function unscoredSummary(outcome: StrengthOutcome): string {
  return outcome.spawnError !== undefined
    ? `mutation tool unavailable: ${outcome.spawnError.slice(0, 120)}`
    : 'mutation report could not be parsed — recorded incomplete (no fabricated score)';
}

export function evidenceFromOutcome(args: EvidenceArgs): StrengthEvidence {
  const { tool, outcome, settings } = args;
  const base = baseEvidence(args);
  if (outcome.timedOut) {
    return incomplete(
      base,
      `mutation run exceeded budgetMs=${settings.budgetMs} — recorded incomplete, never a guessed score`,
    );
  }
  const parsed = parseMutationScore(tool, outcome.output);
  if (outcome.spawnError !== undefined || parsed === null) {
    return incomplete(base, unscoredSummary(outcome));
  }
  return scored(base, parsed, settings);
}
