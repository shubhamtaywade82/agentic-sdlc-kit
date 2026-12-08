// packages/cli/src/application/external-mcp/state-relocation.test.ts
//
// The approval spend ledger and its lock follow KIT_STATE_DIR. The spend check must read the file the
// writer appended to: a relocated ledger that its own reader cannot see would let an approval be spent
// twice. Nothing may be created under the repository.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ExternalMcpExecution } from '@agentic-sdlc-kit/contracts';
import { kitStateRoot } from '@agentic-sdlc-kit/core';
import { appendExecution, executionLogPath, spentApprovalDigests } from './execution-recorder.js';
import { ledgerLockPath, withLedgerLock } from './ledger-lock.js';

const ENV = 'KIT_STATE_DIR';
const APPROVAL = 'b'.repeat(64);

let repo: string;
let stateHome: string;
let previous: string | undefined;

beforeEach(async () => {
  repo = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ledger-repo-'));
  stateHome = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ledger-home-'));
  previous = process.env[ENV];
  process.env[ENV] = stateHome;
});

afterEach(async () => {
  if (previous === undefined) delete process.env[ENV];
  else process.env[ENV] = previous;
  await fs.rm(repo, { recursive: true, force: true });
  await fs.rm(stateHome, { recursive: true, force: true });
});

const STARTED: ExternalMcpExecution = {
  executionId: 'EXEC-1',
  ts: '2026-01-01T00:00:00.000Z',
  serverId: 'mem',
  toolName: 'read_note',
  status: 'started',
  policyHash: 'c'.repeat(64),
  inputHash: 'd'.repeat(64),
  approvalDigest: APPROVAL,
};

describe('external-MCP ledger under KIT_STATE_DIR', () => {
  it('appends to and reads back the spend ledger under the relocated root', async () => {
    await appendExecution(repo, STARTED);

    expect(executionLogPath(repo).startsWith(kitStateRoot(repo) + path.sep)).toBe(true);
    expect([...(await spentApprovalDigests(repo))]).toEqual([APPROVAL]);
    expect(await fs.readdir(repo)).toEqual([]);
  });

  it('takes the spend lock under the relocated root and leaves none behind', async () => {
    let heldAt: string | undefined;
    await withLedgerLock(
      repo,
      async () => {
        heldAt = ledgerLockPath(repo);
        await expect(fs.stat(heldAt)).resolves.toBeDefined();
      },
      100,
    );

    expect(heldAt?.startsWith(stateHome + path.sep)).toBe(true);
    await expect(fs.stat(ledgerLockPath(repo))).rejects.toThrow();
    expect(await fs.readdir(repo)).toEqual([]);
  });
});
