// packages/cli/src/commands/feature/dispatch.ts
//
// Routes one parsed invocation to its action. Phase names are checked first;
// every other action is a case in the switch, and an unknown action is a
// failure that lists the valid set.

import type { CommandResult } from '../types.js';
import { runOrchestrated } from './orchestrate.js';
import { fail } from './output.js';
import { runAuto, runRecover, runStart, runStatus } from './lifecycle.js';
import { runPhase, runStrength } from './tdd.js';
import { runVerify } from './verify.js';
import { isPhase, type FeatureCommandOptions, type Invocation } from './types.js';

export async function dispatch(inv: Invocation, opts: FeatureCommandOptions): Promise<CommandResult> {
  const { ctx, action, positional } = inv;
  if (isPhase(action)) return runPhase(inv, action, positional[2]);
  switch (action) {
    case 'start':
      return runStart(inv);
    case 'status':
      return runStatus(inv);
    case 'recover':
      return runRecover(inv);
    case 'strength':
      return runStrength(inv, positional[2]);
    case 'verify':
      return runVerify(inv, ctx.argv.includes('--dry-run'));
    case 'run':
      return runOrchestrated(inv, opts);
    case 'auto':
      return runAuto(inv);
    default:
      return fail(
        ctx,
        `unknown action '${action}' (expected start|baseline|red|green|refactor|status|recover|strength|verify|run)`,
      );
  }
}
