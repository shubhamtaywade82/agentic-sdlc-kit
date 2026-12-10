// packages/core/src/verification/quick-check.ts
//
// PORT-3 (from the cursor-kit synthesis): per-edit quick checks.
// Every edited file is matched against the profile's `quickChecks` globs
// and the first matching rule's command runs with `{file}` substituted
// by the repo-relative path. Output is capped so the result can be fed
// back as context, and the check NEVER gates anything — it surfaces
// errors at edit time, while the phase gates own enforcement.
//
// The command runs through the same argv-array runner as phase
// verification (shell: false, bounded time, bounded output): the
// substitution is an argv token, not shell text, so a filename cannot
// become an injection vector.

import path from 'node:path';
import type { ProjectProfile, QuickCheckRule } from '@agentic-sdlc-kit/contracts';
import { globToRegExp } from '../constitution/path-glob.js';
import { ProcessVerificationRunner } from './process-runner.js';

/** Feedback budget: enough context to fix the error, never a firehose. */
export const QUICK_CHECK_OUTPUT_CAP = 1800;

/** First rule whose pattern matches the repo-relative file path wins. */
export function matchQuickCheckRule(
  rules: readonly QuickCheckRule[] | undefined,
  filePath: string,
): QuickCheckRule | null {
  if (!rules || rules.length === 0) return null;
  const rel = filePath.replace(/\\/g, '/').replace(/^(\.\/)+/, '');
  for (const rule of rules) {
    if (globToRegExp(rule.pattern).test(rel)) return rule;
  }
  return null;
}

export interface QuickCheckResult {
  /** False when no rule matches (or none are configured): nothing to run. */
  readonly matched: boolean;
  /** False when the command itself could not be executed. */
  readonly ran: boolean;
  readonly exitCode: number | null;
  /** Command output (combined), capped at QUICK_CHECK_OUTPUT_CAP chars. */
  readonly output: string;
  /** The argv actually attempted, `{file}` already substituted. */
  readonly command: readonly string[] | null;
}

const NOTHING: QuickCheckResult = {
  matched: false,
  ran: false,
  exitCode: null,
  output: '',
  command: null,
};

function cap(text: string): string {
  return text.length <= QUICK_CHECK_OUTPUT_CAP ? text : `${text.slice(0, QUICK_CHECK_OUTPUT_CAP)}…`;
}

/**
 * Run the first matching quick-check rule for `filePath`. Advisory by
 * contract: a failing check is DATA (exitCode + capped output), never a
 * thrown error and never a gate. No rule matches → matched:false.
 */
export async function runQuickCheck(
  profile: ProjectProfile,
  projectRoot: string,
  filePath: string,
): Promise<QuickCheckResult> {
  const rules = profile.verification?.quickChecks;
  const rule = matchQuickCheckRule(rules, filePath);
  if (!rule) return NOTHING;

  // {file} → the repo-relative path, substituted as a plain argv token.
  // The runner is argv-array with shell:false, so no quoting is needed —
  // quoting would DOUBLE-escape and break paths with spaces.
  const rel = filePath.replace(/\\/g, '/').replace(/^(\.\/)+/, '');
  const command = rule.command.map((token) => token.replaceAll('{file}', rel));

  const runner = new ProcessVerificationRunner();
  const res = await runner.runCommand(command, { cwd: projectRoot });
  if (!res.ok) {
    // Spawn-level failure (missing binary, timeout): advisory — report,
    // never throw, never gate.
    return { matched: true, ran: false, exitCode: null, output: cap(res.error.message), command };
  }
  // The runner maps spawn failures into a result with spawnError set
  // (status failed, no real process ran) — that is "did not run", not
  // "ran and failed": advisory data either way.
  if (res.value.spawnError) {
    return { matched: true, ran: false, exitCode: null, output: cap(res.value.spawnError), command };
  }
  return {
    matched: true,
    ran: true,
    exitCode: res.value.exitCode,
    output: cap(res.value.output),
    command,
  };
}

/** Human-readable one-line verdict for CLI/context feedback. */
export function formatQuickCheck(file: string, result: QuickCheckResult): string {
  if (!result.matched) return `kit quick-check: no quick-check rule matches ${file}`;
  const head = result.ran
    ? `kit quick-check ${file}: exit ${result.exitCode} (${result.command?.join(' ')})`
    : `kit quick-check ${file}: command failed to run (${result.command?.join(' ')})`;
  return result.output ? `${head}\n${result.output}` : head;
}

/** Repo-relative display for messages (never leaks absolute tmp roots). */
export function repoRelative(root: string, filePath: string): string {
  return path.relative(root, filePath).split(path.sep).join('/');
}
