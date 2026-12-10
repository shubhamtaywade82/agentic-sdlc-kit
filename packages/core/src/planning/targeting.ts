// packages/core/src/planning/targeting.ts
//
// WF-02: verification-command targeting analysis.
//
// The plan's verification command is authored by the agent and was
// validated only as "non-empty string array" — `node -e
// "console.log('AssertionError'); process.exit(1)"` fabricates a
// qualifying Red and `["true"]` fabricates Green (audit WF-02). The
// honest full backstop (whole-profile verify at finalize) protects
// "suite green," not the task-scoped TDD discipline the product sells.
//
// This analysis runs at validate-plan: the cheapest place to refuse a
// self-serving command, before any evidence is recorded against it.
// It judges SHAPE, not behavior — it cannot prove the command targets
// the new behavior (that needs a parent-commit worktree re-run, a
// deliberate non-goal here), but it refuses the trivial fabrications
// and flags the shapes that experience shows are usually untargeted.

import type { ImplementationPlan, Task } from '@agentic-sdlc-kit/contracts';

export interface TargetingFinding {
  readonly taskId: string;
  readonly severity: 'error' | 'warning';
  readonly message: string;
}

/** Commands that exit with a chosen code without running any test. */
const NO_OP_COMMAND_TOKENS = new Set(['true', 'false', ':']);

/** Command shapes that fabricate output instead of running a real tool. */
const FABRICATING_FLAGS = ['-e', '-c', '--eval', '-pe', '-p'];

/**
 * Whole-suite invocation tokens: no file, no filter — everything runs.
 * Deliberately generic ('test', 'spec'): specific runner names live in
 * stack packs, not in core code (tech-neutrality guard).
 */
const WHOLE_SUITE_TOKENS = new Set(['test', 'spec']);

/**
 * One finding per task whose verification command cannot be tied to the
 * task's own likelyFiles.
 *
 * - error: the command cannot produce real test evidence (no-op tokens,
 *   eval-style fabrication) — the plan fails validation.
 * - warning: the command looks real but nothing links it to this task's
 *   files (whole-suite or package-wide runs, unmatched file references)
 *   — surfaced so a reviewer sees the discipline gap, not silently green.
 */
export function analyzeVerificationTargeting(plan: ImplementationPlan): TargetingFinding[] {
  const findings: TargetingFinding[] = [];
  for (const task of plan.tasks) {
    findings.push(...analyzeTask(task));
  }
  return findings;
}

function analyzeTask(task: Task): TargetingFinding[] {
  const command = task.verification.command;
  const findings: TargetingFinding[] = [];
  const fail = (severity: 'error' | 'warning', message: string): void => {
    findings.push({ taskId: task.id, severity, message });
  };

  // 1. No-op commands: ["true"], ["false"], [":"] fabricate a status.
  if (command.some((token) => NO_OP_COMMAND_TOKENS.has(token))) {
    fail(
      'error',
      `verification command includes a no-op token ('true'/'false'/':') — it cannot produce real test evidence`,
    );
    return findings;
  }

  // 2. Eval-style fabrication: any command that passes inline code
  //    through an eval-style flag (the audit's fabrication example).
  //    A real test runner invocation never needs inline code.
  for (let i = 0; i < command.length - 1; i++) {
    const token = command[i] ?? '';
    const next = command[i + 1] ?? '';
    if (FABRICATING_FLAGS.includes(token) || FABRICATING_FLAGS.includes(next)) {
      const isEvalPair = FABRICATING_FLAGS.includes(token);
      const executable = isEvalPair ? (command[0] ?? token) : token;
      if (isEvalPair || FABRICATING_FLAGS.includes(next)) {
        fail(
          'error',
          `verification command passes inline code to '${executable}' (${isEvalPair ? `${token} <code>` : `${executable} ${next}`}) — inline evaluation fabricates output instead of running a test file`,
        );
        return findings;
      }
    }
  }

  // 3. Basename match: does any command token reference one of the
  //    task's likelyFiles (basename or full path)? `vitest run
  //    src/x.test.ts` references likelyFiles 'packages/cli/src/x.test.ts'
  //    because the basenames agree.
  const likelyBasenames = new Set(task.likelyFiles.map((f) => basename(f)));
  const referencesLikelyFile = command.some((token) => {
    if (!token.includes('.') && !token.includes('/')) return false;
    return likelyBasenames.has(basename(token)) || task.likelyFiles.includes(token);
  });

  if (!referencesLikelyFile) {
    // 4. Whole-suite shape: a bare runner/test script token with no
    //    file reference at all (bare 'test'/'spec' invocations,
    //    including package-scoped runs with no file argument).
    const looksWholeSuite = command.some((token) => WHOLE_SUITE_TOKENS.has(token));
    const hasFileRef = command.some((token) => /\.(ts|tsx|js|jsx|rb|py|java|go|rs)\b/.test(token));
    if (looksWholeSuite && !hasFileRef) {
      fail(
        'warning',
        `verification command runs a whole suite/package (no file reference) — Red/Green evidence from it is not task-scoped; prefer targeting one of the task's likelyFiles (${task.likelyFiles.slice(0, 2).join(', ')}${task.likelyFiles.length > 2 ? ', …' : ''})`,
      );
    } else {
      fail(
        'warning',
        `verification command references none of the task's likelyFiles${task.likelyFiles.length === 0 ? ' (task declares none)' : ` (${task.likelyFiles.slice(0, 2).join(', ')}${task.likelyFiles.length > 2 ? ', …' : ''})`} — evidence cannot be tied to this task`,
      );
    }
  }

  return findings;
}

function basename(pathLike: string): string {
  const idx = pathLike.lastIndexOf('/');
  return idx === -1 ? pathLike : pathLike.slice(idx + 1);
}
