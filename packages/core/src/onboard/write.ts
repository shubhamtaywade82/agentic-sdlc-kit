// packages/core/src/onboard/write.ts
//
// `kit onboard` (write mode), ADR-0023 §7. Adds proposed rules and, when none
// exists, the baseline pinned to the current git revision.
//
// Guarantees:
//   - Additive only. Existing rule files and an existing baseline are never
//     overwritten. A human-edited rule keeps its contents and mode.
//   - Every rule is validated, and its YAML re-parsed, before any file is
//     written. A rule that would not load is an error, not a partial write.
//   - Writes use exclusive create (flag "wx"): an existing file is never
//     replaced by accident.
//   - Requires a git revision. The baseline is pinned to it.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { stringify } from 'yaml';
import {
  Errors,
  err,
  ok,
  type Baseline,
  type OnboardWriteResult,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { evaluateConstitution } from '../constitution/evaluate.js';
import type { AdapterRegistry } from '../constitution/adapters.js';
import { draftBaselineEntries } from '../constitution/baseline-draft.js';
import { loadBaseline, writeBaseline } from '../constitution/baseline.js';
import { profileStacks } from '../constitution/profile-stacks.js';
import { loadRules, parseRuleDocument, RULES_DIR_RELATIVE } from '../constitution/rule-loader.js';
import { planProposals, type PlannedRule } from './proposals.js';
import { runOnboardDryRun } from './dry-run.js';

interface WriteOutcome {
  readonly written: string[];
}

async function writeRuleFile(rulesDir: string, planned: PlannedRule): Promise<Result<string>> {
  const file = path.join(rulesDir, `${planned.rule.id}.yml`);
  const text = stringify(planned.rule);
  const reparsed = parseRuleDocument(text, path.basename(file));
  if (!reparsed.ok) return reparsed;
  try {
    await fs.writeFile(file, text, { encoding: 'utf8', flag: 'wx' });
  } catch (cause) {
    return err(Errors.internal(`cannot create proposed rule ${planned.rule.id}`, { file }, cause));
  }
  return ok(planned.rule.id);
}

async function writeRules(rulesDir: string, planned: readonly PlannedRule[]): Promise<Result<WriteOutcome>> {
  await fs.mkdir(rulesDir, { recursive: true });
  const written: string[] = [];
  for (const item of planned) {
    const res = await writeRuleFile(rulesDir, item);
    if (!res.ok) {
      return err(Errors.internal(`${res.error.message}; ${written.length} rule(s) written before the failure`, {
        written,
      }));
    }
    written.push(res.value);
  }
  return ok({ written });
}

async function baselineStatus(
  projectRoot: string,
  revision: string,
  entries: ReturnType<typeof draftBaselineEntries>,
): Promise<Result<{ status: 'written' | 'kept-existing'; entries: number }>> {
  const existing = await loadBaseline(projectRoot);
  if (!existing.ok) return existing;
  if (existing.value.present) return ok({ status: 'kept-existing', entries: existing.value.entries.length });
  const baseline: Baseline = {
    schemaVersion: 1,
    capturedAt: new Date().toISOString(),
    revision,
    entries,
  };
  const written = await writeBaseline(projectRoot, baseline);
  if (!written.ok) return written;
  return ok({ status: 'written', entries: entries.length });
}

/**
 * Adds proposed rules for the repository's declared standards and records the
 * adoption baseline. Returns an error, and writes nothing, when the repository
 * has no git revision or its existing constitution is invalid.
 */
export async function writeOnboardProposals(
  projectRoot: string,
  options: { readonly adapters?: AdapterRegistry } = {},
): Promise<Result<OnboardWriteResult>> {
  const report = await runOnboardDryRun(projectRoot);
  if (!report.ok) return report;
  const revision = report.value.revision;
  if (revision === null) {
    return err(
      Errors.contractInvalid(
        'kit onboard needs a git revision: run it inside a repository with a commit, so the baseline is pinned to HEAD',
      ),
    );
  }

  const loaded = await loadRules(projectRoot);
  if (!loaded.ok) return loaded;
  const plan = planProposals(report.value.candidates, loaded.value.rules);

  const evaluation = await evaluateConstitution({
    projectRoot,
    stacks: await profileStacks(projectRoot),
    ignoreBaseline: true,
    ...(options.adapters !== undefined ? { adapters: options.adapters } : {}),
  });
  if (!evaluation.ok) return evaluation;
  const entries = draftBaselineEntries(evaluation.value.results);

  const rulesDir = path.join(projectRoot, RULES_DIR_RELATIVE);
  const wrote = await writeRules(rulesDir, plan.toWrite);
  if (!wrote.ok) return wrote;
  const baseline = await baselineStatus(projectRoot, revision, entries);
  if (!baseline.ok) return baseline;

  return ok({
    schemaVersion: 1,
    mode: 'write',
    revision,
    rulesWritten: wrote.value.written,
    rulesAlreadyProposed: plan.alreadyProposed,
    staleProposals: plan.staleProposals,
    baseline: baseline.value,
  });
}
