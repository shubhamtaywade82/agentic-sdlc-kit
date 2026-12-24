// packages/cli/src/commands/feature/verify.ts
//
// `kit feature <id> verify`: audit the evidence chain and run final
// verification, then report the code-intelligence snapshot when one exists.

import path from 'node:path';
import { compareVerificationToBaseline, finalizeFeatureRun } from '@agentic-sdlc-kit/core';
import { collectFeatureImpactForRun } from '../../application/code-intelligence/index.js';
import { readBaselineChecks } from '../../application/work/readonly.js';
import { escapeControls } from '../../output/index.js';
import type { CommandResult } from '../types.js';
import { formatSummary } from './formats.js';
import { fail } from './output.js';
import type { Invocation } from './types.js';

/** One status line for the run's code-intelligence snapshot; null when the profile has none. */
export async function impactLine(root: string, featureId: string): Promise<string | null> {
  const impact = await collectFeatureImpactForRun(root, featureId);
  if (!impact) return null;
  return impact.status === 'collected'
    ? `Code intelligence: impact snapshot ${escapeControls(path.relative(root, impact.impactPath))}\n`
    : `Code intelligence: degraded (${escapeControls(impact.reason)})\n`;
}

export async function runVerify(inv: Invocation, dryRun: boolean): Promise<CommandResult> {
  const { ctx, root, featureId, isJson, actor } = inv;
  const res = await finalizeFeatureRun({ featureId, projectRoot: root, dryRun, actor });
  if (!res.ok) return fail(ctx, res.error.message);
  const baselineComparison = compareVerificationToBaseline(
    res.value.verification,
    await readBaselineChecks(root),
  );
  const report = { ...res.value, baselineComparison };
  if (isJson) {
    ctx.stdout(JSON.stringify(report, null, 2) + '\n');
  } else {
    ctx.stdout(formatSummary(report));
  }
  let impact: string | null;
  try {
    impact = dryRun ? null : await impactLine(root, featureId);
  } catch (err) {
    return fail(ctx, `code intelligence: ${err instanceof Error ? err.message : String(err)}`);
  }
  // JSON mode keeps stdout parseable.
  if (impact) (isJson ? ctx.stderr : ctx.stdout)(impact);
  return { exitCode: res.value.status === 'passed' ? 0 : 1 };
}
