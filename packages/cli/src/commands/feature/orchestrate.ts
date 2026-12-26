// packages/cli/src/commands/feature/orchestrate.ts
//
// Mode 1 (ADR-0019): orchestrate the whole feature through a configured agent
// provider. A registered provider whose runtime is unavailable is a blocked
// run (exit 3), never a spawn that flakes into a silent manual fallback
// (ADR-0020 §4). SIGINT aborts the in-flight orchestration; the listener is
// removed when the run settles either way.

import {
  AgentGateway,
  ClaudeCodeProvider,
  OpenCodeProvider,
  runFeatureOrchestration,
  type OrchestrationReport,
} from '../../application/agent/index.js';
import type { AgentProvider } from '@agentic-sdlc-kit/contracts';
import { providerNotice } from '../../application/notices.js';
import type { CommandContext, CommandResult } from '../types.js';
import { formatOrchestrationReport } from './formats.js';
import { blocked, fail, printable } from './output.js';
import type { FeatureCommandOptions, Invocation, OrchestrationPlan } from './types.js';

type OrchestrationOutcome = Awaited<ReturnType<typeof runFeatureOrchestration>>;
type OrchestrationRequest = Parameters<typeof runFeatureOrchestration>[0];

function parseFlagValue(argv: ReadonlyArray<string>, flag: string): string | undefined {
  const i = argv.indexOf(flag);
  if (i === -1) return undefined;
  const value = argv[i + 1];
  if (!value || value.startsWith('-')) return undefined;
  return value;
}

/** The health gate: a registered provider whose runtime is unavailable refuses the run, with its detail. */
async function providerRefusal(
  ctx: CommandContext,
  gateway: AgentGateway,
  providers: ReadonlyArray<AgentProvider>,
  providerId: string,
): Promise<CommandResult | undefined> {
  if (!gateway.hasProvider(providerId)) return undefined;
  const provider = providers.find((p) => p.id === providerId);
  const health = await provider?.healthCheck();
  if (provider && health && !health.available) {
    return blocked(
      ctx,
      `AGENT_PROVIDER_UNAVAILABLE: provider '${providerId}' is registered but its ` +
        `runtime is unavailable: ${health.message ?? 'no detail'}. Mode 1 execution will ` +
        `not fall back to pretending a manual workflow completed — install the ` +
        `provider runtime or drive the phases yourself with red/green/refactor.`,
    );
  }
  return undefined;
}

function orchestrationRequest(inv: Invocation, plan: OrchestrationPlan, signal: AbortSignal): OrchestrationRequest {
  const { ctx, root, featureId, isJson } = inv;
  const duration = plan.maxDurationMs;
  return {
    projectRoot: root,
    featureId,
    gateway: plan.gateway,
    providerId: plan.providerId,
    ...(duration !== undefined && Number.isFinite(Number(duration))
      ? { maxDurationMs: Math.max(1, Math.floor(Number(duration))) }
      : {}),
    signal,
    ...(isJson ? {} : { onProgress: (line: string) => ctx.stdout(printable(line)) }),
  };
}

/** Maps the orchestration outcome to output and an exit code. */
function finishOrchestration(ctx: CommandContext, res: OrchestrationOutcome, isJson: boolean): CommandResult {
  if (!res.ok) {
    if (res.error.code === 'AGENT_PROVIDER_NOT_CONFIGURED') return blocked(ctx, res.error.message);
    return fail(ctx, res.error.message);
  }
  const report: OrchestrationReport = res.value;
  if (isJson) {
    ctx.stdout(JSON.stringify(report, null, 2) + '\n');
  } else {
    ctx.stdout(formatOrchestrationReport(report));
  }
  if (report.status === 'completed') return { exitCode: 0 };
  if (report.status === 'needs_approval') return blocked(ctx, report.message);
  return { exitCode: 1, message: printable(report.message) };
}

/** Runs the orchestration with a SIGINT listener that aborts it, and removes the listener however it settles. */
async function executeWithInterrupt(inv: Invocation, plan: OrchestrationPlan): Promise<CommandResult> {
  const controller = new AbortController();
  const onSigint = (): void => controller.abort();
  process.once('SIGINT', onSigint);
  try {
    const res = await runFeatureOrchestration(orchestrationRequest(inv, plan, controller.signal));
    return finishOrchestration(inv.ctx, res, inv.isJson);
  } finally {
    process.removeListener('SIGINT', onSigint);
  }
}

export async function runOrchestrated(inv: Invocation, opts: FeatureCommandOptions): Promise<CommandResult> {
  const { ctx, root } = inv;
  const chosen = parseFlagValue(ctx.argv, '--provider');
  const providerId = chosen ?? 'claude-code';
  const maxDurationMs = parseFlagValue(ctx.argv, '--max-duration-ms');
  // PR4: the shipped CLI registers the requested provider against the resolved root.
  // Explicitly injected providers override the default entirely.
  const providers: ReadonlyArray<AgentProvider> =
    opts.agentProviders ??
    (providerId === 'opencode'
      ? [new OpenCodeProvider({ projectRoot: root })]
      : [new ClaudeCodeProvider({ projectRoot: root })]);
  const gateway = new AgentGateway({ providers, projectRoot: root });
  const refusal = await providerRefusal(ctx, gateway, providers, providerId);
  if (refusal !== undefined) return refusal;
  if (chosen !== undefined && gateway.hasProvider(chosen)) ctx.stderr(`${providerNotice(inv.featureId, chosen)}\n`);
  return executeWithInterrupt(inv, { gateway, providerId, maxDurationMs });
}
