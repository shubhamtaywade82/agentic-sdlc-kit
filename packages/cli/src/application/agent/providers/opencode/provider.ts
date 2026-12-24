// OpenCodeProvider — a governed execution provider backed by the OpenCode CLI.
//
// Honest limits: OpenCode's own permission system is the runtime authority
// for tool calls; Kit cannot enforce writablePaths or capability grants
// through `opencode run`. The provider therefore declares every capability
// as available but marks budget enforcement `best-effort` except duration,
// which the gateway owns. Proposed artifacts are always empty (ADR-0018).

import { spawn } from 'node:child_process';
import type {
  AgentExecutionHandle,
  AgentExecutionRequest,
  AgentExecutionResult,
  AgentHealth,
  AgentProvider,
  AgentProviderCapabilities,
  AgentProviderId,
} from '@agentic-sdlc-kit/contracts';
import { AGENT_CAPABILITIES } from '@agentic-sdlc-kit/contracts';
import type { OpenCodeProviderOptions } from './types.js';
import { DEFAULT_CLI, DEFAULT_HEALTH_TIMEOUT_MS, DEFAULT_KILL_GRACE_MS, DEFAULT_MAX_OUTPUT_BYTES, PROVIDER_ID } from './types.js';

interface RunningExecution {
  readonly child: ReturnType<typeof spawn>;
  readonly controller: AbortController;
  timer: NodeJS.Timeout | undefined;
}

export class OpenCodeProvider implements AgentProvider {
  readonly id = PROVIDER_ID as AgentProviderId;

  private readonly opts: {
    projectRoot: string;
    cliPath: string;
    healthTimeoutMs: number;
    maxOutputBytes: number;
    killGraceMs: number;
    env: Readonly<Record<string, string>>;
  };

  private readonly inFlight = new Map<string, RunningExecution>();

  constructor(opts: OpenCodeProviderOptions) {
    this.opts = {
      projectRoot: opts.projectRoot,
      cliPath: opts.cliPath ?? DEFAULT_CLI,
      healthTimeoutMs: opts.healthTimeoutMs ?? DEFAULT_HEALTH_TIMEOUT_MS,
      maxOutputBytes: opts.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES,
      killGraceMs: opts.killGraceMs ?? DEFAULT_KILL_GRACE_MS,
      env: opts.env ?? {},
    };
  }

  async capabilities(): Promise<AgentProviderCapabilities> {
    return {
      capabilities: [...AGENT_CAPABILITIES],
      budgetEnforcement: {
        maxDurationMs: 'gateway-enforced',
        maxToolCalls: 'best-effort',
        maxInputTokens: 'best-effort',
        maxOutputTokens: 'best-effort',
        maxTotalTokens: 'best-effort',
        maxEstimatedCost: 'best-effort',
      },
    };
  }

  async healthCheck(): Promise<AgentHealth> {
    return new Promise((resolve) => {
      const child = spawn(this.opts.cliPath, ['--version'], {
        cwd: this.opts.projectRoot,
        env: { ...process.env, ...this.opts.env },
        shell: false,
      });
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        resolve({ available: false, message: 'health check timed out' });
      }, this.opts.healthTimeoutMs);
      let output = '';
      child.stdout?.on('data', (chunk: Buffer) => {
        output += chunk.toString('utf8');
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        resolve({ available: false, message: err.message });
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve(code === 0 ? { available: true, message: output.trim() } : { available: false, message: `exit ${code}` });
      });
    });
  }

  async start(request: AgentExecutionRequest, signal: AbortSignal): Promise<AgentExecutionHandle> {
    if (signal.aborted) {
      return this.completedHandle(request, 'cancelled', 'Execution was cancelled before it started.');
    }

    const controller = new AbortController();
    if (signal.aborted) controller.abort();
    signal.addEventListener('abort', () => controller.abort(), { once: true });

    const args = ['run', '--format', 'json', '--auto', '--archived', request.instructions];
    const child = spawn(this.opts.cliPath, args, {
      cwd: request.workspace.rootPath,
      env: { ...process.env, ...this.opts.env },
      shell: false,
    });
    const running: RunningExecution = { child, controller, timer: undefined };
    this.inFlight.set(request.executionId, running);

    const resultPromise = new Promise<AgentExecutionResult>((resolve) => {
      let stdout = '';
      let stderr = '';
      let sessionId: string | undefined;
      let text = '';

      const budgetMs = request.budget.maxDurationMs;
      running.timer = setTimeout(() => {
        child.kill('SIGTERM');
        resolve(this.result(request, 'timed_out', text || 'Execution timed out.', sessionId));
      }, budgetMs);

      child.stdout?.on('data', (chunk: Buffer) => {
        const piece = chunk.toString('utf8');
        stdout += piece;
        if (stdout.length > this.opts.maxOutputBytes) {
          child.kill('SIGTERM');
        }
        for (const line of piece.split(/\r?\n/)) {
          if (line.trim() === '') continue;
          try {
            const parsed = JSON.parse(line) as { type?: string; sessionID?: string; part?: { type?: string; text?: string } };
            if (typeof parsed.sessionID === 'string') sessionId = parsed.sessionID;
            if (parsed.type === 'text' && typeof parsed.part?.text === 'string') text += parsed.part.text;
          } catch {
            // OpenCode may emit non-JSON diagnostics; ignore them.
          }
        }
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });
      child.on('error', (err) => {
        if (running.timer) clearTimeout(running.timer);
        this.inFlight.delete(request.executionId);
        resolve(this.result(request, 'failed', err.message || 'OpenCode failed to start.', sessionId));
      });
      child.on('close', (code) => {
        if (running.timer) clearTimeout(running.timer);
        this.inFlight.delete(request.executionId);
        if (controller.signal.aborted) {
          resolve(this.result(request, 'cancelled', text || 'Execution was cancelled.', sessionId));
          return;
        }
        if (code === 0) {
          resolve(this.result(request, 'completed', text || 'OpenCode completed.', sessionId));
        } else {
          resolve(this.result(request, 'failed', stderr || text || `OpenCode exited with status ${code}.`, sessionId));
        }
      });
    });

    return {
      executionId: request.executionId,
      result: () => resultPromise,
      events: () => () => undefined,
    };
  }

  async resume(executionId: string, _resumeToken: string): Promise<AgentExecutionHandle> {
    // OpenCode resume is not mapped to a Kit resume token; report honestly.
    return this.completedHandle(
      { executionId, workflowRunId: executionId, taskId: executionId } as unknown as AgentExecutionRequest,
      'failed',
      'OpenCode provider does not support cross-process resume.',
    );
  }

  async cancel(executionId: string): Promise<void> {
    this.inFlight.get(executionId)?.child.kill('SIGTERM');
  }

  private result(
    request: AgentExecutionRequest,
    status: AgentExecutionResult['status'],
    summary: string,
    sessionId?: string,
  ): AgentExecutionResult {
    return {
      schemaVersion: 2,
      executionId: request.executionId,
      workflowRunId: request.workflowRunId,
      taskId: request.taskId,
      providerId: this.id,
      status,
      session: sessionId ? { sessionId } : undefined,
      summary,
      proposedArtifacts: [],
      requestedApprovals: [],
      errors: status === 'completed' ? [] : [{ code: 'PROVIDER_INTERNAL', message: summary, retryable: false }],
    };
  }

  private completedHandle(
    request: AgentExecutionRequest,
    status: AgentExecutionResult['status'],
    summary: string,
  ): AgentExecutionHandle {
    const result = this.result(request, status, summary);
    return {
      executionId: request.executionId,
      result: async () => result,
      events: () => () => undefined,
    };
  }
}