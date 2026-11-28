// packages/core/src/context/project-context.ts
//
// Builds the task-scoped project context (platform roadmap Phase 3): the rules
// that apply to the given files, the constitution gate for those files, patterns,
// decision titles and the last recorded verification. Read-only.
//
// Fail closed: an invalid profile, rule, pattern or verification record is an
// error. Missing optional inputs are reported in `notes`, never silently empty.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { err, ok, type ProjectContext, type Result } from '@agentic-sdlc-kit/contracts';
import { parseProfileYaml } from '../project-profile/index.js';
import type { ProjectProfile } from '@agentic-sdlc-kit/contracts';
import { evaluateConstitution } from '../constitution/evaluate.js';
import type { AdapterRegistry } from '../constitution/adapters.js';
import { loadPatterns } from '../constitution/pattern-loader.js';
import { readLastVerify } from '../constitution/last-verify.js';
import { loadRules } from '../constitution/rule-loader.js';
import { resolveRules } from '../constitution/rule-resolver.js';
import { listDecisionRecords } from '../onboard/decisions.js';

export const MAX_CONTEXT_PATTERNS = 25;
export const MAX_CONTEXT_DECISIONS = 50;

type ContextPattern = ProjectContext['patterns'][number];

export interface ProjectContextInput {
  readonly files?: readonly string[];
  readonly stacks?: readonly string[];
  // Check-kind adapters for the gate. Absent means core's built-in adapters only.
  readonly adapters?: AdapterRegistry;
}

async function readProfile(projectRoot: string): Promise<Result<ProjectProfile | null>> {
  let text: string;
  try {
    text = await fs.readFile(path.join(projectRoot, '.ai-kit', 'project.yml'), 'utf8');
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return ok(null);
    return err({ code: 'INTERNAL', message: 'cannot read .ai-kit/project.yml', cause });
  }
  const parsed = parseProfileYaml(text);
  return parsed.ok ? ok(parsed.value) : parsed;
}

function patternApplies(stacks: readonly string[], examples: ReadonlyArray<{ stack: string }>): boolean {
  return examples.length === 0 || examples.some((e) => stacks.includes(e.stack));
}

async function verificationSummary(
  projectRoot: string,
): Promise<Result<ProjectContext['verification']>> {
  const last = await readLastVerify(projectRoot);
  if (!last.ok) return last;
  if (last.value === null) return ok(null);
  const file = path.join(projectRoot, '.ai-kit', 'state', 'last-verify.json');
  const stat = await fs.stat(file).catch(() => null);
  return ok({
    runId: last.value.runId,
    status: last.value.status,
    recordedAt: stat ? stat.mtime.toISOString() : new Date(0).toISOString(),
    checks: last.value.checks.map((c) => ({ id: c.id, status: c.status })),
  });
}

async function patternsFor(projectRoot: string, stacks: readonly string[]): Promise<Result<ContextPattern[]>> {
  const loaded = await loadPatterns(projectRoot);
  if (!loaded.ok) return loaded;
  return ok(
    loaded.value
      .filter((p) => patternApplies(stacks, p.examples))
      .slice(0, MAX_CONTEXT_PATTERNS)
      .map((p) => ({ id: p.id, name: p.name, problem: p.problem })),
  );
}

async function taskScope(
  projectRoot: string,
  files: readonly string[],
  stacks: readonly string[],
  adapters: AdapterRegistry | undefined,
): Promise<Result<{ rules: ProjectContext['rules']; gate: ProjectContext['constitution']['gate']; present: boolean }>> {
  const loaded = await loadRules(projectRoot);
  if (!loaded.ok) return loaded;
  const present = loaded.value.rulesDirPresent;
  if (files.length === 0) return ok({ rules: [], gate: null, present });
  const resolved = resolveRules(loaded.value.rules.map((l) => l.rule), { files, stacks });
  if (!resolved.ok) return resolved;
  const rules = resolved.value.map((r) => ({
    id: r.rule.id,
    title: r.rule.title,
    statement: r.rule.statement,
    status: r.rule.status,
    mode: r.rule.mode,
    matchedFiles: [...r.matchedFiles],
  }));
  if (!present) return ok({ rules, gate: null, present });
  const evaluation = await evaluateConstitution({
    projectRoot,
    stacks,
    files,
    ...(adapters !== undefined ? { adapters } : {}),
  });
  if (!evaluation.ok) return evaluation;
  return ok({ rules, gate: evaluation.value.gate, present });
}

/** Task-scoped context for the given repository-relative files. */
export async function projectContext(
  projectRoot: string,
  input: ProjectContextInput = {},
): Promise<Result<ProjectContext>> {
  const profile = await readProfile(projectRoot);
  if (!profile.ok) return profile;
  const stacks = [...(input.stacks ?? profile.value?.stack ?? [])];
  const files = [...new Set(input.files ?? [])].sort();
  const scope = await taskScope(projectRoot, files, stacks, input.adapters);
  if (!scope.ok) return scope;
  const patterns = await patternsFor(projectRoot, stacks);
  if (!patterns.ok) return patterns;
  const decisions = (await listDecisionRecords(projectRoot)).slice(0, MAX_CONTEXT_DECISIONS);
  const verification = await verificationSummary(projectRoot);
  if (!verification.ok) return verification;

  const notes: string[] = [];
  if (profile.value === null) notes.push('no .ai-kit/project.yml; stacks and policy are unknown');
  if (files.length === 0) notes.push('no files given: task-scoped rules and the constitution gate were not evaluated');
  if (!scope.value.present) notes.push('no constitution (.ai-kit/constitution/rules); nothing to enforce');

  return ok({
    schemaVersion: 1,
    project: { name: profile.value?.name ?? path.basename(path.resolve(projectRoot)), stacks },
    constitution: {
      present: scope.value.present,
      required: profile.value?.constitution?.required ?? false,
      ruleCount: scope.value.rules.length,
      gate: scope.value.gate,
    },
    files,
    rules: scope.value.rules,
    patterns: patterns.value,
    decisions: decisions.map((d) => ({ id: d.id, title: d.title, path: d.path })),
    verification: verification.value,
    notes,
  });
}
