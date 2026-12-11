// packages/core/src/acceptance-contracts/gate.test.ts
//
// WF-04: the S1 acceptance-contract gate, wired into finalize.
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import type { AcceptanceContract } from '@agentic-sdlc-kit/contracts';
import {
  describeContractViolation,
  enforceFeatureContracts,
  GitContractSnapshotReader,
  loadFeatureContracts,
} from './gate.js';

const execFileAsync = promisify(execFile);

async function initRepo(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-contract-gate-'));
  const git = (...args: string[]) => execFileAsync('git', args, { cwd: root });
  await git('init');
  await git('config', 'user.email', 'test@example.com');
  await git('config', 'user.name', 'Test');
  return root;
}

async function commitAll(root: string, message: string): Promise<string> {
  await execFileAsync('git', ['add', '-A'], { cwd: root });
  await execFileAsync('git', ['commit', '-m', message], { cwd: root });
  const { stdout } = await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: root });
  return stdout.trim();
}

function contract(ticket: string, baseCommit: string, protectedTests: string[]): AcceptanceContract {
  return {
    schemaVersion: 1,
    ticket,
    baseCommit,
    protectedTests,
    compatibility: [],
  };
}

async function writeContracts(root: string, featureId: string, contracts: unknown): Promise<void> {
  const dir = path.join(root, 'docs', 'acceptance-contracts');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${featureId}.json`), JSON.stringify(contracts, null, 2));
}

describe('loadFeatureContracts (WF-04 wiring)', () => {
  it('a missing contract file is the opt-out: exists=false, no error', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-contract-loader-'));
    try {
      const res = await loadFeatureContracts(root, 'FEATURE-001');
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value.exists).toBe(false);
      expect(res.value.contracts).toHaveLength(0);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('accepts a single contract object and a contract array', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-contract-loader-'));
    try {
      await writeContracts(root, 'FEATURE-001', contract('TASK-001', 'abcd1234', ['a.test.ts']));
      const single = await loadFeatureContracts(root, 'FEATURE-001');
      expect(single.ok).toBe(true);
      if (single.ok) expect(single.value.contracts).toHaveLength(1);

      await writeContracts(root, 'FEATURE-001', [
        contract('TASK-001', 'abcd1234', ['a.test.ts']),
        contract('TASK-002', 'abcd5678', ['b.test.ts']),
      ]);
      const array = await loadFeatureContracts(root, 'FEATURE-001');
      expect(array.ok).toBe(true);
      if (array.ok) expect(array.value.contracts).toHaveLength(2);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('a schema-invalid contract fails closed (a contract that cannot be parsed is not trustworthy)', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-contract-loader-'));
    try {
      await writeContracts(root, 'FEATURE-001', [{ ticket: 'TASK-001' }]); // no baseCommit/protectedTests
      const res = await loadFeatureContracts(root, 'FEATURE-001');
      expect(res.ok).toBe(false);
      if (res.ok) return;
      expect(res.error.message).toContain('Invalid acceptance contract');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('malformed JSON fails closed', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-contract-loader-'));
    try {
      const dir = path.join(root, 'docs', 'acceptance-contracts');
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, 'FEATURE-001.json'), '{oops');
      const res = await loadFeatureContracts(root, 'FEATURE-001');
      expect(res.ok).toBe(false);
      if (res.ok) return;
      expect(res.error.message).toContain('Malformed');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

describe('GitContractSnapshotReader + enforceFeatureContracts (WF-04 wiring)', () => {
  it('an intact worktree passes the gate', async () => {
    const root = await initRepo();
    try {
      await fs.writeFile(path.join(root, 'a.test.ts'), "it('holds', () => { expect(1).toBe(1); });\n");
      const base = await commitAll(root, 'base');
      await writeContracts(root, 'FEATURE-001', contract('TASK-001', base, ['a.test.ts']));
      const res = await enforceFeatureContracts(root, 'FEATURE-001');
      expect(res.ok).toBe(true);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('deleting a protected test after the base commit refuses completion', async () => {
    const root = await initRepo();
    try {
      await fs.writeFile(path.join(root, 'a.test.ts'), "it('holds', () => { expect(1).toBe(1); });\n");
      const base = await commitAll(root, 'base');
      await fs.rm(path.join(root, 'a.test.ts'));
      await commitAll(root, 'later ticket deletes the test');
      await writeContracts(root, 'FEATURE-001', contract('TASK-001', base, ['a.test.ts']));
      const res = await enforceFeatureContracts(root, 'FEATURE-001');
      expect(res.ok).toBe(false);
      if (res.ok) return;
      expect(res.error.message).toContain('Acceptance contract gate refused');
      expect(res.error.message).toContain('deleted');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('weakening an assertion in a protected test refuses with the before/after lines', async () => {
    const root = await initRepo();
    try {
      await fs.writeFile(path.join(root, 'a.test.ts'), "it('holds', () => { expect(1).toBe(1); });\n");
      const base = await commitAll(root, 'base');
      await fs.writeFile(path.join(root, 'a.test.ts'), "it('holds', () => { expect(1).toBe(2); });\n");
      await commitAll(root, 'later ticket weakens the assertion');
      await writeContracts(root, 'FEATURE-001', contract('TASK-001', base, ['a.test.ts']));
      const res = await enforceFeatureContracts(root, 'FEATURE-001');
      expect(res.ok).toBe(false);
      if (res.ok) return;
      expect(res.error.message).toContain('assertion changed');
      expect(res.error.message).toContain('toBe(1)');
      expect(res.error.message).toContain('toBe(2)');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('an unreachable base commit is an infra refusal, not a silent pass', async () => {
    const root = await initRepo();
    try {
      await fs.writeFile(path.join(root, 'a.test.ts'), "it('holds', () => { expect(1).toBe(1); });\n");
      await commitAll(root, 'base');
      await writeContracts(root, 'FEATURE-001', contract('TASK-001', 'deadbeef00', ['a.test.ts']));
      const res = await enforceFeatureContracts(root, 'FEATURE-001');
      expect(res.ok).toBe(false);
      if (res.ok) return;
      expect(res.error.message).toContain('not reachable');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('readAtCommit/readWorktree behave per the ContractSnapshotReader contract', async () => {
    const root = await initRepo();
    try {
      await fs.writeFile(path.join(root, 'a.test.ts'), 'base\n');
      const base = await commitAll(root, 'base');
      await fs.writeFile(path.join(root, 'a.test.ts'), 'changed\n');
      const reader = new GitContractSnapshotReader(root);
      expect(await reader.hasCommit(base)).toBe(true);
      expect(await reader.hasCommit('deadbeef00')).toBe(false);
      expect(await reader.readAtCommit(base, 'a.test.ts')).toBe('base\n');
      expect(await reader.readAtCommit(base, 'missing.ts')).toBeNull();
      expect(await reader.readWorktree('a.test.ts')).toBe('changed\n');
      expect(await reader.readWorktree('missing.ts')).toBeNull();
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

describe('describeContractViolation', () => {
  it('renders each violation kind as a single reviewable line', () => {
    expect(describeContractViolation({ kind: 'deleted-file', path: 'a.test.ts' })).toContain('a.test.ts');
    expect(describeContractViolation({ kind: 'deleted-example', path: 'a.test.ts', name: 'holds' })).toContain('holds');
    expect(
      describeContractViolation({
        kind: 'changed-assertion',
        path: 'a.test.ts',
        line: 1,
        before: 'expect(1).toBe(1)',
        after: 'expect(1).toBe(2)',
      }),
    ).toContain('a.test.ts:1');
    // An empty 'after' (nothing occupies the base line now) is rendered as
    // an explicit absence, never a dangling "now: ".
    expect(
      describeContractViolation({
        kind: 'changed-assertion',
        path: 'a.test.ts',
        line: 7,
        before: 'expect(1).toBe(1)',
        after: '',
      }),
    ).toContain('a.test.ts:7');
    expect(
      describeContractViolation({ kind: 'compatibility-changed', factId: 'F1', missing: ['x'], added: [] }),
    ).toContain('F1');
    expect(describeContractViolation({ kind: 'unapproved-contract-edit', path: 'c.json' })).toContain('without approval');
    expect(
      describeContractViolation({ kind: 'missing-base-commit', ticket: 'TASK-001', baseCommit: 'deadbee' }),
    ).toContain('deadbee');
  });
});
