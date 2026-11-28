import { describe, expect, it } from 'vitest';
import { OnboardReportSchema, OnboardWriteResultSchema } from './onboard-report.js';

const base = {
  schemaVersion: 1,
  mode: 'dry-run',
  filesWritten: 0,
  revision: null,
  stacks: [],
  packageManagers: [],
  testFrameworks: [],
  hasCi: false,
  sources: [],
  candidates: [],
  decisions: [],
  notes: [],
};

describe('OnboardReportSchema', () => {
  it('accepts an empty dry-run report', () => {
    expect(OnboardReportSchema.safeParse(base).success).toBe(true);
  });

  it('rejects any non-zero filesWritten: a dry run cannot record a write', () => {
    expect(OnboardReportSchema.safeParse({ ...base, filesWritten: 1 }).success).toBe(false);
  });

  it('rejects a non-dry-run mode', () => {
    expect(OnboardReportSchema.safeParse({ ...base, mode: 'apply' }).success).toBe(false);
  });

  it('rejects a candidate that is not proposed', () => {
    const candidate = {
      id: 'declared:agent-instruction:AGENTS.md#abc',
      kind: 'agent-instruction',
      statement: 'Never commit secrets.',
      source: { path: 'AGENTS.md', line: 4 },
      status: 'active',
    };
    expect(OnboardReportSchema.safeParse({ ...base, candidates: [candidate] }).success).toBe(false);
  });

  it('rejects a malformed revision', () => {
    expect(OnboardReportSchema.safeParse({ ...base, revision: 'main' }).success).toBe(false);
  });
});

describe('OnboardWriteResultSchema', () => {
  const write = {
    schemaVersion: 1,
    mode: 'write',
    revision: 'a'.repeat(40),
    rulesWritten: ['ONB-AGENT-001'],
    rulesAlreadyProposed: [],
    staleProposals: [],
    baseline: { status: 'written', entries: 0 },
  };

  it('accepts a write result pinned to a full revision', () => {
    expect(OnboardWriteResultSchema.safeParse(write).success).toBe(true);
  });

  it('rejects a short revision: the adoption point must be exact', () => {
    expect(OnboardWriteResultSchema.safeParse({ ...write, revision: 'abc1234' }).success).toBe(false);
  });

  it('rejects a dry-run mode in a write result', () => {
    expect(OnboardWriteResultSchema.safeParse({ ...write, mode: 'dry-run' }).success).toBe(false);
  });
});

describe('OnboardReportSchema defaults for conflicts and missing tools', () => {
  it('accepts a report written before these fields existed', () => {
    const res = OnboardReportSchema.safeParse({
      schemaVersion: 1,
      mode: 'dry-run',
      filesWritten: 0,
      revision: null,
      stacks: [],
      packageManagers: [],
      testFrameworks: [],
      hasCi: false,
      sources: [],
      candidates: [],
      decisions: [],
      notes: [],
    });
    expect(res.success && res.data.conflicts).toEqual([]);
    expect(res.success && res.data.missingTools).toEqual([]);
  });
});

