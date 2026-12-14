// packages/core/src/tdd/strength/run.ts
// One strength measurement under the budget.

import { Errors, type Result, type StrengthEvidence } from '@agentic-sdlc-kit/contracts';
import { buildStrengthCommand } from './command.js';
import { evidenceFromOutcome } from './evidence.js';
import { defaultStrengthExecutor } from './executor.js';
import { mutationToolForStack } from './tool-spec.js';
import type { StrengthRunRequest } from './types.js';

/**
 * Run one strength measurement under the budget. NEVER throws: every
 * failure mode (unknown stack, missing tool, timeout, unparsable
 * report) returns a Result; an incomplete run carries no score.
 */
export async function runStrengthCheck(req: StrengthRunRequest): Promise<Result<StrengthEvidence>> {
  const spec = mutationToolForStack(req.stack, { packageManager: req.packageManager });
  if (!spec) {
    return {
      ok: false,
      error: Errors.verificationFailed(
        `Test-strength is not supported for stack '${req.stack}': ` +
          `no mutation tool adapter is configured (ADR-0022 §adapters).`,
      ),
    };
  }

  const scopeFiles = req.scopeFiles ?? [];
  const command = buildStrengthCommand(spec, req.settings.scope, scopeFiles);

  const outcome = await (req.executor ?? defaultStrengthExecutor)(command, {
    cwd: req.cwd,
    timeoutMs: req.settings.budgetMs,
  });

  const evidence = evidenceFromOutcome({
    tool: spec.tool,
    outcome,
    settings: req.settings,
    scopeFiles,
    taskId: req.taskId,
  });
  return { ok: true, value: evidence };
}
