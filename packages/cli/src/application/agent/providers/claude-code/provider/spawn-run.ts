// packages/cli/src/application/agent/providers/claude-code/provider/spawn-run.ts
//
// Spawns one headless claude run and settles it into an AgentExecutionResult.
// The run's mutable state lives on ProcessRun; the wiring order (registration
// in inFlight, abort listener, stdio, exit) is the order the provider has
// always used, so cancellation and finalisation observe the same sequence.

import { spawn, type ChildProcess } from 'node:child_process';
import {
  type AgentEventSink,
  type AgentExecutionHandle,
  type AgentExecutionResult,
} from '@agentic-sdlc-kit/contracts';
import { saveSessionRecord } from '../resume-store.js';
import {
  capabilityOfToolUse,
  ClaudeStreamParser,
  type ClaudeFinalResult,
  type StreamObservation,
} from '../stream-parser.js';
import { buildExecutionResult, type BuildInput } from './results.js';
import {
  childEnv,
  PROVIDER_ID,
  type ExitInfo,
  type RunningExecution,
  type SpawnContext,
} from './types.js';

const STDERR_TAIL_BYTES = 8_192;

type ToolUseObservation = Extract<StreamObservation, { kind: 'tool-use' }>;

export interface ProcessDeps {
  readonly cliPath: string;
  readonly cliArgvPrefix: readonly string[];
  readonly killGraceMs: number;
  readonly maxOutputBytes: number;
  readonly projectRoot: string;
  readonly env: Readonly<Record<string, string>>;
  readonly inFlight: Map<string, RunningExecution>;
}

/** Persist the session record for cross-process resume (encrypted at rest). */
export async function persistSessionRecord(
  projectRoot: string,
  result: AgentExecutionResult,
): Promise<void> {
  if (!result.session?.sessionId) return;
  try {
    await saveSessionRecord(projectRoot, {
      executionId: result.executionId,
      providerId: PROVIDER_ID,
      sessionId: result.session.sessionId,
      resumeToken: result.session.resumeToken ?? '',
      createdAt: new Date().toISOString(),
    });
  } catch {
    // Honest degradation: without the encrypted record the session is
    // simply not resumable cross-process; the in-memory token still
    // serves the gateway's own resume API within this process.
    result.session = undefined;
  }
}

class ProcessRun {
  private readonly startedAt = Date.now();
  private readonly resultPromise: Promise<AgentExecutionResult>;
  private resolveResult!: (r: AgentExecutionResult) => void;
  private readonly parser: ClaudeStreamParser;
  private child!: ChildProcess;

  private outputBytes = 0;
  private finalResult: ClaudeFinalResult | undefined;
  private weCancelled = false;
  private boundExceeded = false;
  private settled = false;
  private exitInfo: ExitInfo | undefined;
  private stderrTail = '';

  constructor(
    private readonly deps: ProcessDeps,
    private readonly ctx: SpawnContext,
  ) {
    this.resultPromise = new Promise<AgentExecutionResult>((res) => {
      this.resolveResult = res;
    });
    this.parser = new ClaudeStreamParser((obs) => this.observe(obs));
  }

  /** Spawns the child and wires every listener. Throws synchronously if spawn throws. */
  launch(): void {
    this.child = spawn(this.deps.cliPath, [...this.deps.cliArgvPrefix, ...this.ctx.args], {
      cwd: this.ctx.cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
      env: childEnv(this.deps.env),
    });
    this.deps.inFlight.set(this.ctx.executionId, { child: this.child, kill: this.kill });
    this.wireAbort();
    this.wireStdio();
    this.wireExit();
  }

  handle(): AgentExecutionHandle {
    return {
      executionId: this.ctx.executionId,
      result: () => this.resultPromise,
      events: (sink: AgentEventSink) => this.ctx.stream.subscribe(sink),
    };
  }

  /** SIGTERM now, SIGKILL after the grace period. Idempotent. */
  private readonly kill = (): void => {
    if (this.weCancelled || this.boundExceeded) return;
    this.weCancelled = true;
    try {
      this.child.kill('SIGTERM');
    } catch {
      /* already gone */
    }
    const grace = setTimeout(() => {
      try {
        this.child.kill('SIGKILL');
      } catch {
        /* already gone */
      }
    }, this.deps.killGraceMs);
    grace.unref?.();
  };

  private readonly onAbort = (): void => this.kill();

  private wireAbort(): void {
    if (this.ctx.signal.aborted) this.kill();
    else this.ctx.signal.addEventListener('abort', this.onAbort, { once: true });
  }

  private wireStdio(): void {
    this.child.stdout?.on('data', (chunk: Buffer) => this.onStdout(chunk));
    this.child.stderr?.on('data', (chunk: Buffer) => this.onStderr(chunk));
  }

  private wireExit(): void {
    this.child.on('close', (code, signal) => {
      this.exitInfo = { code, signal };
      void this.finalize();
    });
    this.child.on('error', () => {
      this.exitInfo = { code: null, signal: null };
      void this.finalize();
    });
  }

  private onStdout(chunk: Buffer): void {
    this.outputBytes += chunk.length;
    if (this.outputBytes > this.deps.maxOutputBytes) {
      this.boundExceeded = true;
      this.weCancelled = true; // we initiate this kill too
      try {
        this.child.kill('SIGTERM');
      } catch {
        /* already gone */
      }
      return;
    }
    for (const line of chunk.toString('utf8').split('\n')) this.parser.consume(line.trim());
  }

  private onStderr(chunk: Buffer): void {
    this.outputBytes += chunk.length;
    if (this.stderrTail.length < STDERR_TAIL_BYTES) {
      this.stderrTail = (this.stderrTail + chunk.toString('utf8')).slice(-STDERR_TAIL_BYTES);
    }
  }

  /** Maps one parsed stream observation onto the execution's event stream. */
  private observe(obs: StreamObservation): void {
    switch (obs.kind) {
      case 'init':
        this.ctx.stream.emit({ type: 'execution.started' });
        break;
      case 'text-delta':
        this.ctx.stream.emit({ type: 'message.delta', content: obs.content });
        break;
      case 'tool-use':
        this.emitToolUse(obs);
        break;
      case 'tool-result':
        this.ctx.stream.emit({ type: 'tool.result', toolCallId: obs.toolCallId, status: obs.status });
        break;
      case 'result':
        this.finalResult = obs.result;
        break;
    }
  }

  private emitToolUse(obs: ToolUseObservation): void {
    const capability = capabilityOfToolUse(obs);
    // An event never authorizes anything; if the tool is outside the
    // derived table we skip the event rather than assert a capability
    // we cannot honestly name (the gateway counts what it can see).
    if (capability) {
      this.ctx.stream.emit({ type: 'tool.requested', toolCallId: obs.toolCallId, capability });
    }
  }

  private async finalize(): Promise<void> {
    if (this.settled) return;
    this.settled = true;
    this.ctx.signal.removeEventListener('abort', this.onAbort);
    this.deps.inFlight.delete(this.ctx.executionId);

    const input: BuildInput = {
      ctx: this.ctx,
      finalResult: this.finalResult,
      weCancelled: this.weCancelled,
      boundExceeded: this.boundExceeded,
      durationMs: Date.now() - this.startedAt,
      stderrTail: this.stderrTail,
      exitInfo: this.exitInfo,
    };
    const result = buildExecutionResult(input, this.deps.maxOutputBytes);
    // The encrypted session record must exist before the result is
    // observable, or a cross-process resume test could race it.
    if (result.session?.sessionId) await persistSessionRecord(this.deps.projectRoot, result);
    this.ctx.stream.emit({ type: 'execution.completed', status: result.status });
    this.resolveResult(result);
  }
}

/** Spawns the run and resolves to its handle; the handle's result settles on process exit. */
export function spawnAndSettle(deps: ProcessDeps, ctx: SpawnContext): Promise<AgentExecutionHandle> {
  return new Promise<AgentExecutionHandle>((resolveHandle) => {
    const run = new ProcessRun(deps, ctx);
    run.launch();
    resolveHandle(run.handle());
  });
}
