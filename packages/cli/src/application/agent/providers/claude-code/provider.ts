// packages/cli/src/application/agent/providers/claude-code/provider.ts
//
// ClaudeCodeProvider — the secure Claude Code provider for Mode 1
// (kit-orchestrated) execution. ADR-0019 PR4 (security-critical).
//
// What this provider guarantees (and where each guarantee is tested):
//   - HEADLESS: `claude -p --output-format stream-json` with an ARGV ARRAY,
//     shell:false, cwd = the run's isolated workspace (worktree) — never
//     the developer's tree. (provider.test.ts: argv assertions)
//   - POLICY-DERIVED PERMISSIONS: the session's permission configuration is
//     GENERATED from the canonical snapshot (permission-config.ts); no
//     hand-maintained second policy (ADR-0020 §2). `bypassPermissions` and
//     `--dangerously-skip-permissions` are never emitted (asserted at
//     build time in claude-argv.ts and pinned by tests).
//   - MODS PARITY: the kit's runtime Mods are linked into the workspace
//     before the agent starts; the outcome is reported honestly
//     (mod-parity.ts).
//   - HONEST BUDGETS: duration + tool calls are gateway-enforced (the
//     provider wires abort -> kill and streams tool.requested events LIVE
//     so the gateway's counters actually fire mid-run); tokens and cost
//     are reported best-effort from Claude's own usage telemetry — declared
//     best-effort, never provider-enforced (revision C).
//   - HONEST STATUSES: cancellation/crash/turn-limit are VALUES on the
//     result (cancelled/interrupted/failed), never `completed`
//     (provider.test.ts: cancel, crash, max-turns, error, no-result).
//   - CROSS-PROCESS RESUME: the session id + resume token persist ONLY in
//     the AES-256-GCM store (resume-store.ts); the token never appears in
//     events, logs, or plaintext on disk. (resume-store.test.ts,
//     provider.test.ts: resume round-trip with a fresh provider instance)
//   - NO FABRICATED EVIDENCE: proposedArtifacts is always empty — the
//     agent's claims are not evidence; Kit derives truth from git
//     (ADR-0018).
//
// Approval policy: when the canonical policy does not allow autonomous
// execution for a capability that requires approval, the provider blocks
// with `needs_approval` BEFORE spawning anything — CI runs are autonomous
// but never silent.
//
// Module layout: this file is the class and its public surface. The
// behaviour lives in ./provider/ — types (options, constants), event-stream
// (replayable event buffer), results (honest result values), health (version
// probe), lifecycle (approval and resume gates), spawn-run (the process run).

import type {
  AgentExecutionHandle,
  AgentExecutionRequest,
  AgentHealth,
  AgentProvider,
  AgentProviderCapabilities,
} from '@agentic-sdlc-kit/contracts';
import { buildClaudeArgv, buildClaudeResumeArgv } from './claude-argv.js';
import { CLAUDE_CODE_SUPPORTED_CAPABILITIES } from './permission-config.js';
import { ensureRuntimeModsActive } from './mod-parity.js';
import { ExecutionEventStream } from './provider/event-stream.js';
import { probeVersion } from './provider/health.js';
import {
  abortedBeforeStart,
  approvalBlocked,
  refusedResume,
  requiresApproval,
  resumeGate,
} from './provider/lifecycle.js';
import { spawnAndSettle, type ProcessDeps } from './provider/spawn-run.js';
import {
  CLAUDE_CODE_BUDGET_ENFORCEMENT,
  DEFAULT_CLI,
  DEFAULT_HEALTH_TIMEOUT_MS,
  DEFAULT_KILL_GRACE_MS,
  DEFAULT_MAX_OUTPUT_BYTES,
  DEFAULT_RESUME_DURATION_MS,
  PROVIDER_ID,
  type ClaudeCodeProviderOptions,
  type RunningExecution,
  type SpawnContext,
} from './provider/types.js';

export type { ClaudeCodeProviderOptions } from './provider/types.js';

export class ClaudeCodeProvider implements AgentProvider {
  readonly id = PROVIDER_ID;

  private readonly opts: {
    projectRoot: string;
    cliPath: string;
    cliArgvPrefix: readonly string[];
    healthTimeoutMs: number;
    maxOutputBytes: number;
    killGraceMs: number;
    env: Readonly<Record<string, string>>;
  };

  private readonly inFlight = new Map<string, RunningExecution>();
  private readonly deps: ProcessDeps;

  constructor(opts: ClaudeCodeProviderOptions) {
    this.opts = {
      projectRoot: opts.projectRoot,
      cliPath: opts.cliPath ?? DEFAULT_CLI,
      cliArgvPrefix: opts.cliArgvPrefix ?? [],
      healthTimeoutMs: opts.healthTimeoutMs ?? DEFAULT_HEALTH_TIMEOUT_MS,
      maxOutputBytes: opts.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES,
      killGraceMs: opts.killGraceMs ?? DEFAULT_KILL_GRACE_MS,
      env: opts.env ?? {},
    };
    this.deps = {
      cliPath: this.opts.cliPath,
      cliArgvPrefix: this.opts.cliArgvPrefix,
      killGraceMs: this.opts.killGraceMs,
      maxOutputBytes: this.opts.maxOutputBytes,
      projectRoot: this.opts.projectRoot,
      env: this.opts.env,
      inFlight: this.inFlight,
    };
  }

  async capabilities(): Promise<AgentProviderCapabilities> {
    return {
      capabilities: [...CLAUDE_CODE_SUPPORTED_CAPABILITIES],
      budgetEnforcement: { ...CLAUDE_CODE_BUDGET_ENFORCEMENT },
    };
  }

  async healthCheck(): Promise<AgentHealth> {
    return probeVersion({
      cliPath: this.opts.cliPath,
      cliArgvPrefix: this.opts.cliArgvPrefix,
      healthTimeoutMs: this.opts.healthTimeoutMs,
      env: this.opts.env,
    });
  }

  async start(request: AgentExecutionRequest, signal: AbortSignal): Promise<AgentExecutionHandle> {
    const stream = new ExecutionEventStream(request.executionId, request.policyHash);

    // 1. Already-aborted: a cancelled VALUE, never a spawn.
    if (signal.aborted) return abortedBeforeStart(request, stream);

    // 2. Approval policy: block BEFORE spawning anything.
    if (requiresApproval(request)) return approvalBlocked(request, stream);

    // 3. Runtime Mods parity: link the kit's Mods into the workspace before
    //    the agent can run (honest note either way).
    const mods = await ensureRuntimeModsActive(request.workspace.rootPath);

    // 4. Headless invocation, derived entirely from the canonical policy.
    const { args } = buildClaudeArgv(request);

    return this.spawnRun({
      executionId: request.executionId,
      workflowRunId: request.workflowRunId,
      taskId: request.taskId,
      policyHash: request.policyHash,
      args,
      cwd: request.workspace.rootPath,
      stream,
      modsNote: mods.note,
      signal,
    });
  }

  async resume(executionId: string, resumeToken: string): Promise<AgentExecutionHandle> {
    // The gateway owns the original request (revision A); the provider
    // re-reads its own persisted execution record for the ids/policy it
    // must echo, and the ENCRYPTED session record for the provider session.
    const gate = await resumeGate(this.opts.projectRoot, executionId, resumeToken);
    if (!gate.ok) return refusedResume(executionId, gate);

    const { execution, record } = gate;
    const { args } = buildClaudeResumeArgv(executionId, record.sessionId);
    const stream = new ExecutionEventStream(executionId, execution.policyHash);
    const budgetMs = execution.request.budget.maxDurationMs;
    return this.spawnRun({
      executionId,
      workflowRunId: execution.workflowRunId,
      taskId: execution.taskId,
      policyHash: execution.policyHash,
      args,
      cwd: execution.request.workspace.rootPath,
      stream,
      modsNote: undefined,
      signal: AbortSignal.timeout(budgetMs > 0 ? budgetMs : DEFAULT_RESUME_DURATION_MS),
    });
  }

  async cancel(executionId: string): Promise<void> {
    // Unknown id: the execution is already stopped — a no-op by contract.
    this.inFlight.get(executionId)?.kill();
  }

  private spawnRun(ctx: SpawnContext): Promise<AgentExecutionHandle> {
    return spawnAndSettle(this.deps, ctx);
  }
}
