import { describe, expect, it } from 'vitest';
import { OnboardReportSchema } from './onboard-report.js';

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
