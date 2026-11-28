// packages/core/src/constitution/evaluate.ts
//
// Evaluates the project's engineering constitution against a set of files
// (ADR-0023). Orchestration only: loading, resolution, the adapter and the
// ratchet each live in their own module.
//
// Fail-closed rules:
//   - An invalid rule file, an unreadable baseline, or an unsafe path fails
//     the whole evaluation (Result error). Nothing is silently skipped.
//   - A rule whose checker is missing or cannot read its inputs yields a
//     non-passing outcome, never `passed`.

import {
  ok,
  rollupRuleGate,
  type BaselineEntry,
  type EngineeringRule,
  type GateStatus,
  type Result,
  type RuleOutcome,
  type RuleResult,
} from '@agentic-sdlc-kit/contracts';
import { applyRatchet } from './ratchet.js';
import {
  builtinAdapters,
  DEFAULT_ADAPTER_MAX_OUTPUT_BYTES,
  DEFAULT_ADAPTER_TIMEOUT_MS,
  type AdapterRegistry,
  type AdapterRequest,
} from './adapters.js';
import { loadBaseline } from './baseline.js';
import { loadRules } from './rule-loader.js';
import { listRepoFiles } from './repo-files.js';
import { resolveRules } from './rule-resolver.js';

export interface EvaluateConstitutionInput {
  readonly projectRoot: string;
  readonly stacks: readonly string[];
  /** Repository-relative files to evaluate. Defaults to every repository file. */
  readonly files?: readonly string[];
  /** Treat every current violation as new. Used to draft a baseline. */
  readonly ignoreBaseline?: boolean;
  /** Check-kind adapters. Defaults to the built-in import-boundary adapter only. */
  readonly adapters?: AdapterRegistry;
  readonly adapterTimeoutMs?: number;
  readonly adapterMaxOutputBytes?: number;
}

export interface ConstitutionEvaluation {
  readonly rulesDirPresent: boolean;
  readonly results: readonly RuleResult[];
  readonly gate: GateStatus;
}

function unevaluated(rule: EngineeringRule, outcome: RuleOutcome, detail: string): RuleResult {
  return { ruleId: rule.id, mode: rule.mode, outcome, violations: [], baselined: 0, detail };
}

function ratchetResult(
  rule: EngineeringRule,
  found: Parameters<typeof applyRatchet>[0],
  baseline: readonly BaselineEntry[],
): RuleResult {
  const ratchet = applyRatchet(found, baseline);
  const outcome: RuleOutcome = ratchet.newViolations.length > 0 ? 'violations' : 'passed';
  const detail =
    ratchet.staleBaselineCount > 0
      ? `${ratchet.staleBaselineCount} baselined occurrence(s) no longer present; run kit rules baseline --accept to ratchet down`
      : undefined;
  return {
    ruleId: rule.id,
    mode: rule.mode,
    outcome,
    violations: [...ratchet.newViolations],
    baselined: ratchet.baselined,
    ...(detail !== undefined ? { detail } : {}),
  };
}

async function evaluateRule(
  input: EvaluateConstitutionInput,
  rule: EngineeringRule,
  matchedFiles: readonly string[],
  baseline: readonly BaselineEntry[],
): Promise<RuleResult> {
  if (rule.check.kind === 'guidance-only') {
    return unevaluated(rule, 'not-evaluated', 'guidance-only rules have no deterministic check');
  }
  const adapter = (input.adapters ?? builtinAdapters()).get(rule.check.kind);
  if (adapter === undefined) {
    return unevaluated(
      rule,
      'adapter-unavailable',
      `no adapter for check kind "${rule.check.kind}" is registered in this kit`,
    );
  }
  const request: AdapterRequest = {
    projectRoot: input.projectRoot,
    rule,
    files: matchedFiles,
    timeoutMs: input.adapterTimeoutMs ?? DEFAULT_ADAPTER_TIMEOUT_MS,
    maxOutputBytes: input.adapterMaxOutputBytes ?? DEFAULT_ADAPTER_MAX_OUTPUT_BYTES,
  };
  const output = await adapter.run(request);
  if (!output.ok) return unevaluated(rule, output.outcome, output.detail);
  return ratchetResult(rule, output.violations, baseline);
}

async function filesFor(input: EvaluateConstitutionInput): Promise<Result<readonly string[]>> {
  if (input.files !== undefined) return ok(input.files);
  return listRepoFiles(input.projectRoot);
}

/**
 * Evaluates every applicable rule. Returns `rulesDirPresent: false` with an
 * empty result when the project has no constitution: a valid, explicit state.
 */
export async function evaluateConstitution(
  input: EvaluateConstitutionInput,
): Promise<Result<ConstitutionEvaluation>> {
  const loaded = await loadRules(input.projectRoot);
  if (!loaded.ok) return loaded;
  if (!loaded.value.rulesDirPresent) return ok({ rulesDirPresent: false, results: [], gate: 'passed' });

  const baseline = input.ignoreBaseline
    ? ok({ present: false, entries: [] as readonly BaselineEntry[] })
    : await loadBaseline(input.projectRoot);
  if (!baseline.ok) return baseline;

  const files = await filesFor(input);
  if (!files.ok) return files;

  const resolved = resolveRules(
    loaded.value.rules.map((l) => l.rule),
    { files: files.value, stacks: input.stacks },
  );
  if (!resolved.ok) return resolved;

  const results: RuleResult[] = [];
  for (const entry of resolved.value) {
    results.push(
      await evaluateRule(input, entry.rule, entry.matchedFiles, baseline.value.entries),
    );
  }
  return ok({ rulesDirPresent: true, results, gate: rollupRuleGate(results) });
}
