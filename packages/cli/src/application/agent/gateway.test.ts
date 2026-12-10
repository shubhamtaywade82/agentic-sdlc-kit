// packages/cli/src/application/agent/gateway.test.ts
//
// Gateway unit tests (PR3, ADR-0019 v2 revisions A/C/D): the frozen
// request, the policy chain, capability/budget honesty cross-checks,
// gateway-enforced duration, idempotent event persistence with a
// fail-closed policyHash check, sequence auditing, result correlation,
// cancellation, resume — and the proof that resume tokens never reach
// disk.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AGENT_EVENT_SCHEMA_VERSION,
  AGENT_EXECUTION_SCHEMA_VERSION,
  AGENT_POLICY_SNAPSHOT_SCHEMA_VERSION,
  type AgentEventSink,
  type AgentExecutionEvent,
  type AgentExecutionHandle,
  type AgentExecutionRequest,
  type AgentExecutionResult,
  type AgentPolicySnapshot,
  type AgentProvider,
  type AgentProviderCapabilities,
  type AgentProviderId,
  computePolicyHash,
} from '@agentic-sdlc-kit/contracts';
import { MockAgentProvider, sampleAgentExecutionRequest } from '@agentic-sdlc-kit/testing';
import { executionRecordPath, findInExecutionRecords } from './execution-store.js';
import { AgentGateway } from './gateway.js';

function tempProjectRoot(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'kit-gateway-'));
}

/** Build a consistent request+snapshot pair from the shared fixture. */
function buildRequest(overrides: Partial<AgentExecutionRequest> = {}): {
  request: AgentExecutionRequest;
  snapshot: AgentPolicySnapshot;
} {
  const base = structuredClone(
    sampleAgentExecutionRequest,
  ) as unknown as AgentExecutionRequest;
  const snapshot: AgentPolicySnapshot = {
    schemaVersion: AGENT_POLICY_SNAPSHOT_SCHEMA_VERSION,
    permissions: base.permissions,
    budget: base.budget,
    approvalPolicy: base.approvalPolicy,
  };
  const request: AgentExecutionRequest = {
    ...base,
    policyHash: computePolicyHash(snapshot),
    ...overrides,
  };
  return { request, snapshot };
}

/**
 * Minimal scripted provider for gateway edge cases: replays a fixed event
 * list on subscribe and resolves/rejects result() as configured. It never
 * touches the filesystem — the assertions are about what the GATEWAY
 * persists.
 */
class ScriptedProvider implements AgentProvider {
  readonly id: AgentProviderId;
  private readonly events: readonly AgentExecutionEvent[];
  private readonly result: (request: AgentExecutionRequest) => Promise<AgentExecutionResult>;
  // Optional gates hold capabilities() or start() open, so a test can act inside that window.
  private readonly capabilitiesGate: Promise<void> | undefined;
  private readonly startGate: Promise<void> | undefined;
  private readonly cancelGate: Promise<void> | undefined;
  readonly started: AgentExecutionRequest[] = [];
  readonly startSignals: AbortSignal[] = [];

  constructor(opts: {
    id?: string;
    events?: readonly AgentExecutionEvent[];
    result?: (request: AgentExecutionRequest) => Promise<AgentExecutionResult>;
    capabilitiesGate?: Promise<void>;
    startGate?: Promise<void>;
    cancelGate?: Promise<void>;
  }) {
    // Default 'mock': the shared sample request's providerId is 'mock', so
    // the gateway's registry lookup succeeds without request surgery.
    this.id = (opts.id ?? 'mock') as AgentProviderId;
    this.events = opts.events ?? [];
    this.result =
      opts.result ?? ((request) => Promise.resolve(buildScriptedResult(request.executionId)));
    this.capabilitiesGate = opts.capabilitiesGate;
    this.startGate = opts.startGate;
    this.cancelGate = opts.cancelGate;
  }

  async capabilities(): Promise<AgentProviderCapabilities> {
    await this.capabilitiesGate;
    return {
      capabilities: ['repository.read', 'repository.write', 'process.test'],
      budgetEnforcement: {
        maxDurationMs: 'gateway-enforced',
        maxToolCalls: 'gateway-enforced',
        maxInputTokens: 'best-effort',
        maxOutputTokens: 'best-effort',
        maxTotalTokens: 'best-effort',
        maxEstimatedCost: 'best-effort',
      },
    };
  }

  async healthCheck(): Promise<{ available: boolean }> {
    return { available: true };
  }

  async start(
    request: AgentExecutionRequest,
    signal: AbortSignal,
  ): Promise<AgentExecutionHandle> {
    this.started.push(request);
    this.startSignals.push(signal);
    await this.startGate;
    const listeners = new Set<AgentEventSink>();
    // Events replay synchronously to every subscriber (the gateway
    // subscribes before awaiting result()).
    return {
      executionId: request.executionId,
      result: () => this.result(request),
      events: (onEvent: AgentEventSink): (() => void) => {
        for (const e of this.events) onEvent(e);
        listeners.add(onEvent);
        return () => listeners.delete(onEvent);
      },
    };
  }

  async resume(): Promise<AgentExecutionHandle> {
    throw new Error('scripted provider does not resume');
  }

  async cancel(): Promise<void> {
    await this.cancelGate;
  }
}

function buildScriptedResult(executionId: string): AgentExecutionResult {
  return {
    schemaVersion: AGENT_EXECUTION_SCHEMA_VERSION,
    executionId,
    workflowRunId: 'run-fixture-001',
    taskId: 'TASK-001',
    providerId: 'mock',
    status: 'completed',
    summary: 'scripted completion',
    proposedArtifacts: [],
    requestedApprovals: [],
    usage: { durationMs: 1 },
    errors: [],
  };
}

function scriptedEvent(
  executionId: string,
  policyHash: string,
  sequence: number,
  eventId = `evt-${executionId}-${sequence}`,
): AgentExecutionEvent {
  return {
    schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
    eventId,
    executionId,
    sequence,
    policyHash,
    occurredAt: new Date().toISOString(),
    type: 'execution.started',
  };
}

describe('AgentGateway start: validation and cross-checks', () => {
  it('rejects a request that fails contract validation (nothing persisted)', async () => {
    const root = await tempProjectRoot();
    const gateway = new AgentGateway({ providers: [], projectRoot: root });
    const { request, snapshot } = buildRequest();
    const bad = { ...request, schemaVersion: 99 } as AgentExecutionRequest;
    const res = await gateway.start(bad, { policySnapshot: snapshot });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('CONTRACT_INVALID');
    expect(await gateway.listExecutions()).toEqual([]);
  });

  it('fails with AGENT_PROVIDER_NOT_CONFIGURED when the provider is not registered', async () => {
    const root = await tempProjectRoot();
    const gateway = new AgentGateway({ providers: [], projectRoot: root });
    const { request, snapshot } = buildRequest();
    const res = await gateway.start(request, { policySnapshot: snapshot });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('AGENT_PROVIDER_NOT_CONFIGURED');
      expect(res.error.message).toContain(request.providerId);
    }
  });

  it('rejects a snapshot that diverges from the request policy fields', async () => {
    const root = await tempProjectRoot();
    const provider = new MockAgentProvider();
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root });
    const { request, snapshot } = buildRequest();
    const diverged: AgentPolicySnapshot = {
      ...snapshot,
      permissions: { ...snapshot.permissions, networkAllowed: true },
    };
    // request.policyHash still hashes the ORIGINAL snapshot — chain broken.
    const res = await gateway.start(request, { policySnapshot: diverged });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('POLICY_VIOLATION');
  });

  it('rejects a policyHash that does not match the snapshot', async () => {
    const root = await tempProjectRoot();
    const provider = new MockAgentProvider();
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root });
    const { request, snapshot } = buildRequest({ policyHash: 'sha256:not-the-snapshot' });
    const res = await gateway.start(request, { policySnapshot: snapshot });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('POLICY_VIOLATION');
  });

  it('rejects capabilities the provider does not support (honest grant)', async () => {
    const root = await tempProjectRoot();
    const provider = new MockAgentProvider(); // supports no git.write
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root });
    const { request, snapshot } = buildRequest();
    const extended: AgentPolicySnapshot = {
      ...snapshot,
      permissions: {
        ...snapshot.permissions,
        capabilities: [...snapshot.permissions.capabilities, 'git.write'],
      },
    };
    const res = await gateway.start(
      { ...request, permissions: extended.permissions, policyHash: computePolicyHash(extended) },
      { policySnapshot: extended },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('POLICY_VIOLATION');
      expect(res.error.message).toContain('git.write');
    }
  });

  it('rejects a cost budget the provider can only enforce best-effort (rev C)', async () => {
    const root = await tempProjectRoot();
    const provider = new MockAgentProvider(); // cost: best-effort
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root });
    const { request, snapshot } = buildRequest();
    const costly: AgentPolicySnapshot = {
      ...snapshot,
      budget: { ...snapshot.budget, maxEstimatedCost: { amount: 1, currency: 'USD' } },
    };
    const res = await gateway.start(
      { ...request, budget: costly.budget, policyHash: computePolicyHash(costly) },
      { policySnapshot: costly },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('maxEstimatedCost');
  });
});

describe('AgentGateway start: happy path and persistence', () => {
  it('persists the original request BEFORE the provider sees it, then the terminal state', async () => {
    const root = await tempProjectRoot();
    const provider = new MockAgentProvider();
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root });
    const { request, snapshot } = buildRequest();
    const res = await gateway.start(request, { policySnapshot: snapshot });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.status).toBe('completed');
    expect(res.value.request).toEqual(request); // frozen verbatim (rev A)
    expect(res.value.policySnapshot).toEqual(snapshot);
    expect(res.value.attempts).toBe(1);
    // Events: started, tool.requested, tool.result, completed — all accepted.
    expect(res.value.events.map((e) => e.type)).toEqual([
      'execution.started',
      'tool.requested',
      'tool.result',
      'execution.completed',
    ]);
    // Sequences are monotonic from 1.
    expect(res.value.events.map((e) => e.sequence)).toEqual([1, 2, 3, 4]);
    // Every event echoes the frozen policyHash.
    for (const e of res.value.events) expect(e.policyHash).toBe(request.policyHash);
    // Replay is idempotent: a fresh read returns the same durable record.
    const again = await gateway.getExecution(request.executionId);
    expect(again?.events).toHaveLength(4);
    expect(again?.status).toBe('completed');
  });

  it('is reachable through listExecutions', async () => {
    const root = await tempProjectRoot();
    const provider = new MockAgentProvider();
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root });
    const { request, snapshot } = buildRequest();
    await gateway.start(request, { policySnapshot: snapshot });
    expect((await gateway.listExecutions()).map((e) => e.executionId)).toEqual([
      request.executionId,
    ]);
  });
});

describe('AgentGateway event pipeline (rev D): fail closed, idempotent', () => {
  it('rejects events whose policyHash echo does not match the frozen policy', async () => {
    const root = await tempProjectRoot();
    const { request, snapshot } = buildRequest();
    const provider = new ScriptedProvider({
      events: [
        scriptedEvent(request.executionId, 'sha256:wrong-policy', 1),
        scriptedEvent(request.executionId, request.policyHash, 2),
      ],
    });
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root });
    const res = await gateway.start(request, { policySnapshot: snapshot });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    // Only the matching event was accepted...
    expect(res.value.events.map((e) => e.sequence)).toEqual([2]);
    // ...and the rejection is audited, not silent.
    expect(res.value.eventAudit.map((a) => a.kind)).toContain('policy-hash-mismatch');
  });

  it('skips duplicate eventIds idempotently and audits them', async () => {
    const root = await tempProjectRoot();
    const { request, snapshot } = buildRequest();
    const dup = scriptedEvent(request.executionId, request.policyHash, 1);
    const provider = new ScriptedProvider({
      events: [dup, { ...dup, sequence: 2 }],
    });
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root });
    const res = await gateway.start(request, { policySnapshot: snapshot });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.events).toHaveLength(1);
    expect(res.value.eventAudit.map((a) => a.kind)).toContain('duplicate-event-id');
  });

  it('flags non-monotonic sequences and gaps, but stores the events (detectable)', async () => {
    const root = await tempProjectRoot();
    const { request, snapshot } = buildRequest();
    const provider = new ScriptedProvider({
      events: [
        scriptedEvent(request.executionId, request.policyHash, 1),
        scriptedEvent(request.executionId, request.policyHash, 1, 'evt-sequence-regression'),
        scriptedEvent(request.executionId, request.policyHash, 5),
      ],
    });
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root });
    const res = await gateway.start(request, { policySnapshot: snapshot });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.events).toHaveLength(3);
    const anomalies = res.value.eventAudit.filter((a) => a.kind === 'sequence-anomaly');
    expect(anomalies).toHaveLength(2);
  });

  it('rejects events for a different executionId', async () => {
    const root = await tempProjectRoot();
    const { request, snapshot } = buildRequest();
    const provider = new ScriptedProvider({
      events: [scriptedEvent('someone-else', request.policyHash, 1)],
    });
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root });
    const res = await gateway.start(request, { policySnapshot: snapshot });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.events).toHaveLength(0);
    expect(res.value.eventAudit.map((a) => a.kind)).toContain('wrong-execution-id');
  });
});

describe('AgentGateway results and enforced bounds', () => {
  it('refuses a result that fails contract validation (interrupted, never completed)', async () => {
    const root = await tempProjectRoot();
    const { request, snapshot } = buildRequest();
    const provider = new ScriptedProvider({
      result: () =>
        Promise.resolve({ bogus: true } as unknown as AgentExecutionResult),
    });
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root });
    const res = await gateway.start(request, { policySnapshot: snapshot });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('CONTRACT_INVALID');
    const stored = await gateway.getExecution(request.executionId);
    expect(stored?.status).toBe('interrupted');
  });

  it('refuses a result correlated to a different executionId', async () => {
    const root = await tempProjectRoot();
    const { request, snapshot } = buildRequest();
    const provider = new ScriptedProvider({
      result: () => Promise.resolve(buildScriptedResult('not-my-execution')),
    });
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root });
    const res = await gateway.start(request, { policySnapshot: snapshot });
    expect(res.ok).toBe(false);
    const stored = await gateway.getExecution(request.executionId);
    expect(stored?.status).toBe('interrupted');
    expect(stored?.gatewayNotes.join(' ')).toContain('correlation refused');
  });

  it('treats a transport-level rejection as interrupted with an INTERNAL error', async () => {
    const root = await tempProjectRoot();
    const { request, snapshot } = buildRequest();
    const provider = new ScriptedProvider({
      result: () => Promise.reject(new Error('provider unreachable')),
    });
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root });
    const res = await gateway.start(request, { policySnapshot: snapshot });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('INTERNAL');
    const stored = await gateway.getExecution(request.executionId);
    expect(stored?.status).toBe('interrupted');
  });

  it('enforces the duration budget itself: breach ends timed_out with the provider report kept', async () => {
    const root = await tempProjectRoot();
    const provider = new MockAgentProvider({ delayMs: 2_000 });
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root });
    const { request, snapshot } = buildRequest();
    const tight: AgentPolicySnapshot = {
      ...snapshot,
      budget: { ...snapshot.budget, maxDurationMs: 100 },
    };
    const res = await gateway.start(
      { ...request, budget: tight.budget, policyHash: computePolicyHash(tight) },
      { policySnapshot: tight },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.status).toBe('timed_out');
    expect(res.value.providerReportedStatus).toBe('cancelled'); // mock reports cancelled after the gateway's abort
    expect(res.value.gatewayNotes.join(' ')).toContain('duration budget');
  });

  it('propagates an external abort as cancelled', async () => {
    const root = await tempProjectRoot();
    const provider = new MockAgentProvider({ delayMs: 2_000 });
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root });
    const { request, snapshot } = buildRequest();
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 50);
    const res = await gateway.start(request, { policySnapshot: snapshot, signal: controller.signal });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.status).toBe('cancelled');
  });

  it('an already-aborted signal yields cancelled without executing work', async () => {
    const root = await tempProjectRoot();
    let workRan = false;
    const provider = new MockAgentProvider({
      delayMs: 0,
      performWork: () => {
        workRan = true;
      },
    });
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root });
    const { request, snapshot } = buildRequest();
    const controller = new AbortController();
    controller.abort();
    const res = await gateway.start(request, { policySnapshot: snapshot, signal: controller.signal });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.status).toBe('cancelled');
    expect(workRan).toBe(false);
  });
});

describe('AgentGateway resume and cancel', () => {
  it('resume reuses the persisted execution and increments attempts; token never persists', async () => {
    const root = await tempProjectRoot();
    const { request, snapshot } = buildRequest();
    const provider = new MockAgentProvider({
      resumePolicyHash: request.policyHash,
    });
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root });
    const first = await gateway.start(request, { policySnapshot: snapshot });
    expect(first.ok).toBe(true);

    const SECRET_TOKEN = 'tok-NEVER-PERSIST-abc123';
    const second = await gateway.resume(request.executionId, SECRET_TOKEN);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.attempts).toBe(2);
    expect(second.value.status).toBe('completed');
    // The mock's resume replays the same eventIds — idempotent skip.
    expect(second.value.eventAudit.map((a) => a.kind)).toContain('duplicate-event-id');
    // SECURITY (ADR-0020 §6): the credential never reached disk.
    expect(await findInExecutionRecords(root, SECRET_TOKEN)).toEqual([]);
    expect(provider.wasResumedWith(request.executionId)).toBe(SECRET_TOKEN);
  });

  it('resume of an unknown execution is an error', async () => {
    const root = await tempProjectRoot();
    const gateway = new AgentGateway({
      providers: [new MockAgentProvider()],
      projectRoot: root,
    });
    const res = await gateway.resume('never-started', 'tok');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('CONTRACT_INVALID');
  });

  it('cancel of an unknown execution is an error, not a guess', async () => {
    const root = await tempProjectRoot();
    const gateway = new AgentGateway({
      providers: [new MockAgentProvider()],
      projectRoot: root,
    });
    const res = await gateway.cancel('never-started');
    expect(res.ok).toBe(false);
  });

  it('cancel marks a non-terminal execution cancelled and is idempotent', async () => {
    const root = await tempProjectRoot();
    const { request, snapshot } = buildRequest();
    const provider = new ScriptedProvider({
      // Never settles on its own: only the gateway's cancel path can end it.
      result: () => new Promise<AgentExecutionResult>(() => undefined),
    });
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root, drainMs: 200 });
    const startPromise = gateway.start(request, { policySnapshot: snapshot });
    // Cancel only once start has persisted the record: cancel() reports an unsaved id as unknown
    // and never reaches the in-flight abort, so a fixed sleep raced on slow CI runners and the
    // never-settling provider hung the test until its timeout.
    for (let i = 0; i < 200 && !(await gateway.getExecution(request.executionId)); i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    const cancelled = await gateway.cancel(request.executionId);
    expect(cancelled.ok).toBe(true);
    const res = await startPromise;
    // The scripted provider never lands a result; after the drain window
    // the gateway concludes the execution ended by its own cancellation.
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.status).toBe('cancelled');
    const stored = await gateway.getExecution(request.executionId);
    expect(stored?.status).toBe('cancelled');
    const again = await gateway.cancel(request.executionId);
    expect(again.ok).toBe(true);
  });
});

/** A promise and the function that resolves it. */
function gate(): { wait: Promise<void>; open: () => void } {
  let open = (): void => undefined;
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { wait, open };
}

const neverSettles = (): Promise<AgentExecutionResult> =>
  new Promise<AgentExecutionResult>(() => undefined);

describe('AgentGateway cancel of an execution that is not yet persisted or started', () => {
  it('cancels before the record is persisted, records the request, and never starts the provider', async () => {
    const root = await tempProjectRoot();
    const { request, snapshot } = buildRequest();
    const caps = gate();
    const provider = new ScriptedProvider({ result: neverSettles, capabilitiesGate: caps.wait });
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root, drainMs: 200 });
    const startPromise = gateway.start(request, { policySnapshot: snapshot });
    // start() is held inside capabilities(): nothing is persisted yet.
    const cancelPromise = gateway.cancel(request.executionId);
    caps.open();
    const cancelled = await cancelPromise;
    expect(cancelled.ok).toBe(true);
    if (cancelled.ok) expect(cancelled.value.status).toBe('cancelled');
    const res = await startPromise;
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.status).toBe('cancelled');
    expect(provider.started).toHaveLength(0);
    const stored = await gateway.getExecution(request.executionId);
    expect(stored?.status).toBe('cancelled');
    expect(stored?.request.executionId).toBe(request.executionId);
  });

  it('cancels while the provider is still starting, instead of running to the duration budget', async () => {
    const root = await tempProjectRoot();
    const { request, snapshot } = buildRequest();
    const starting = gate();
    const provider = new ScriptedProvider({ result: neverSettles, startGate: starting.wait });
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root, drainMs: 200 });
    const startPromise = gateway.start(request, { policySnapshot: snapshot });
    // Wait until the record is persisted and the provider has been asked to start.
    for (let i = 0; i < 200 && provider.started.length === 0; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    const cancelled = await gateway.cancel(request.executionId);
    expect(cancelled.ok).toBe(true);
    starting.open();
    const res = await startPromise;
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.status).toBe('cancelled');
    expect((await gateway.getExecution(request.executionId))?.status).toBe('cancelled');
  });

  it('still refuses an id that is neither stored nor in flight', async () => {
    const root = await tempProjectRoot();
    const gateway = new AgentGateway({ providers: [new ScriptedProvider({})], projectRoot: root });
    const res = await gateway.cancel('exec-never-started');
    expect(res.ok).toBe(false);
  });

  it('aborts in-flight signal synchronously before slow provider.cancel and keeps cancelled on late completion', async () => {
    const root = await tempProjectRoot();
    const { request, snapshot } = buildRequest();
    const cancelGate = gate();
    const resultGate = gate();
    const provider = new ScriptedProvider({
      cancelGate: cancelGate.wait,
      result: async (req) => {
        await resultGate.wait;
        return buildScriptedResult(req.executionId);
      },
    });
    const gateway = new AgentGateway({ providers: [provider], projectRoot: root, drainMs: 500 });
    const startPromise = gateway.start(request, { policySnapshot: snapshot });
    for (let i = 0; i < 200 && provider.startSignals.length === 0; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    const signal = provider.startSignals[0]!;
    expect(signal.aborted).toBe(false);

    // Trigger cancel while provider.cancel() is blocked: local signal must abort synchronously.
    const cancelPromise = gateway.cancel(request.executionId);
    expect(signal.aborted).toBe(true);

    // Even if provider lands a 'completed' result before cancelGate/drain completes, outcome stays cancelled.
    resultGate.open();
    cancelGate.open();
    const cancelled = await cancelPromise;
    const settled = await startPromise;
    expect(cancelled.ok).toBe(true);
    expect(settled.ok).toBe(true);
    if (settled.ok) expect(settled.value.status).toBe('cancelled');
    expect((await gateway.getExecution(request.executionId))?.status).toBe('cancelled');
  });

  it('refuses to overwrite or disguise corrupted execution records on start, resume, and cancel', async () => {
    const root = await tempProjectRoot();
    const { request, snapshot } = buildRequest();
    const recordPath = executionRecordPath(root, request.executionId);
    await fs.mkdir(path.dirname(recordPath), { recursive: true });
    await fs.writeFile(recordPath, '{corrupted json', 'utf8');

    const gateway = new AgentGateway({ providers: [new ScriptedProvider({})], projectRoot: root });
    const started = await gateway.start(request, { policySnapshot: snapshot });
    expect(started.ok).toBe(false);
    if (!started.ok) expect(started.error.message).toContain('Corrupted');
    expect(await fs.readFile(recordPath, 'utf8')).toBe('{corrupted json');

    const resumed = await gateway.resume(request.executionId, 'tok');
    expect(resumed.ok).toBe(false);
    if (!resumed.ok) expect(resumed.error.message).toContain('Corrupted');

    const cancelled = await gateway.cancel(request.executionId);
    expect(cancelled.ok).toBe(false);
    if (!cancelled.ok) expect(cancelled.error.message).toContain('Corrupted');
  });
});
