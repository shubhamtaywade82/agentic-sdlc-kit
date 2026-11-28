// packages/core/src/constitution/rule-resolver.ts
//
// Resolves which engineering rules apply to a set of changed files (ADR-0023).
//
// Pure: no filesystem access. The caller supplies parsed rules (from
// loadRules) and the changed files, relative to the repository root.
//
// Semantics:
//   - A rule applies when at least one changed file matches scope.paths and
//     no changed file that matches is also matched by scope.exclude.
//     Exclude takes precedence over paths.
//   - A rule with scope.stacks applies only when one of its stacks is in
//     the supplied stack set. An empty stack set makes stack-restricted
//     rules inapplicable: the caller must say what the repository is.
//   - Rules with mode `off` are never returned.
//   - Malformed paths or globs are errors, never silently skipped.

import {
  Errors,
  err,
  ok,
  type EngineeringRule,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { globToRegExp, normalizeRepoPath } from './path-glob.js';

export interface RuleResolutionInput {
  readonly files: readonly string[];
  readonly stacks: readonly string[];
}

export interface ResolvedRule {
  readonly rule: EngineeringRule;
  readonly matchedFiles: readonly string[];
}

interface CompiledScope {
  readonly paths: readonly RegExp[];
  readonly exclude: readonly RegExp[];
}

function compilePatterns(rule: EngineeringRule, patterns: readonly string[]): Result<RegExp[]> {
  const compiled: RegExp[] = [];
  for (const pattern of patterns) {
    if (normalizeRepoPath(pattern.replace(/[*?]/g, 'x')) === null) {
      return err(
        Errors.contractInvalid(`rule ${rule.id}: unsafe scope pattern "${pattern}"`, {
          id: rule.id,
          pattern,
        }),
      );
    }
    compiled.push(globToRegExp(pattern.replace(/\\/g, '/').replace(/^(\.\/)+/, '')));
  }
  return ok(compiled);
}

function compileScope(rule: EngineeringRule): Result<CompiledScope> {
  const paths = compilePatterns(rule, rule.scope.paths);
  if (!paths.ok) return paths;
  const exclude = compilePatterns(rule, rule.scope.exclude);
  if (!exclude.ok) return exclude;
  return ok({ paths: paths.value, exclude: exclude.value });
}

function isInScope(file: string, scope: CompiledScope): boolean {
  if (scope.exclude.some((re) => re.test(file))) return false;
  return scope.paths.some((re) => re.test(file));
}

function stackApplies(rule: EngineeringRule, stacks: ReadonlySet<string>): boolean {
  if (rule.scope.stacks.length === 0) return true;
  return rule.scope.stacks.some((stack) => stacks.has(stack));
}

function normalizeFiles(files: readonly string[]): Result<string[]> {
  const out: string[] = [];
  for (const file of files) {
    const normalized = normalizeRepoPath(file);
    if (normalized === null) {
      return err(Errors.contractInvalid(`unsafe changed-file path "${file}"`, { file }));
    }
    out.push(normalized);
  }
  return ok([...new Set(out)].sort());
}

function resolveOne(
  rule: EngineeringRule,
  files: readonly string[],
  stacks: ReadonlySet<string>,
): Result<ResolvedRule | null> {
  if (rule.mode === 'off' || !stackApplies(rule, stacks)) return ok(null);
  const scope = compileScope(rule);
  if (!scope.ok) return scope;
  const matchedFiles = files.filter((file) => isInScope(file, scope.value));
  return ok(matchedFiles.length > 0 ? { rule, matchedFiles } : null);
}

/**
 * Returns the rules applicable to the changed files, sorted by rule id.
 * Fails if any input path or rule scope pattern is unsafe.
 */
export function resolveRules(
  rules: readonly EngineeringRule[],
  input: RuleResolutionInput,
): Result<ResolvedRule[]> {
  const files = normalizeFiles(input.files);
  if (!files.ok) return files;
  const stacks = new Set(input.stacks);
  const resolved: ResolvedRule[] = [];
  for (const rule of [...rules].sort((a, b) => a.id.localeCompare(b.id))) {
    const one = resolveOne(rule, files.value, stacks);
    if (!one.ok) return one;
    if (one.value !== null) resolved.push(one.value);
  }
  return ok(resolved);
}
