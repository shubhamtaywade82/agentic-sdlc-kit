import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OpenCodeProvider } from './provider.js';
import type { AgentExecutionRequest } from '@agentic-sdlc-kit/contracts';

let root = '';
let fake = '';

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-opencode-provider-'));
  fake = path.join(root, 'fake-opencode.mjs');
  await fs.writeFile(
    fake,
    [
      "process.stdout.write(JSON.stringify({ type: 'step_start', sessionID: 'ses_test' }) + '\\n');",
      "process.stdout.write(JSON.stringify({ type: 'text', part: { type: 'text', text: 'done' } }) + '\\n');",
      "process.stdout.write(JSON.stringify({ type: 'step_finish', part: { reason: 'stop' } }) + '\\n');",
    ].join('\n'),
  );
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

function request(): AgentExecutionRequest {
  return {
    schemaVersion: 2,
    executionId: 'exec-1',
    workflowRunId: 'run-1',
    taskId: 'task-1',
    providerId: 'opencode',
    taskKind: 'implementation',
    policyHash: 'policy',
    workspace: {
      id: 'ws-1',
      kind: 'directory',
      rootPath: root,
      createdAt: new Date().toISOString(),
    },
    instructions: 'do work',
    context: { relevantFiles: [], constraints: [] },
    permissions: { capabilities: [], writablePaths: [], networkAllowed: false },
    budget: { maxDurationMs: 1000, maxToolCalls: 1 },
    approvalPolicy: { requireApprovalFor: [], allowAutonomousExecution: true },
  } as AgentExecutionRequest;
}

describe('OpenCodeProvider', () => {
  it('reports healthy when the CLI exits 0', async () => {
    await fs.chmod(fake, 0o755);
    const provider = new OpenCodeProvider({ projectRoot: root, cliPath: process.execPath, cliArgvPrefix: [fake] });
    // health check calls cli --version; fake ignores args and exits 0
    const health = await provider.healthCheck();
    expect(health.available).toBe(true);
  });

  it('completes a run from JSON output', async () => {
    const script = path.join(root, 'opencode');
    await fs.writeFile(
      script,
      `#!/usr/bin/env node\n${await fs.readFile(fake, 'utf8')}`,
    );
    await fs.chmod(script, 0o755);
    const provider = new OpenCodeProvider({ projectRoot: root, cliPath: script });
    const handle = await provider.start(request(), new AbortController().signal);
    const result = await handle.result();
    expect(result.status).toBe('completed');
    expect(result.summary).toBe('done');
    expect(result.session?.sessionId).toBe('ses_test');
  });
});
