// packages/contracts/src/control-plane/contracts.schemas.test.ts
//
// Control-plane CT-02/CT-06: every shared schema accepts a valid payload and
// rejects an invalid one — a schema that cannot reject is not a contract.

import { describe, expect, it } from 'vitest';
import {
  ApprovalDecisionSchema,
  AuditFindingSchema,
  RunResultSchema,
  TaskImpactReportSchema,
  VerificationPlanSchema,
} from './schemas.js';

describe('Control-plane CT-02/CT-06 shared schemas', () => {
  it('verification-plan/1 accepts a valid plan and rejects a check without a command', () => {
    const valid = {
      schemaVersion: 1,
      id: 'VP-001',
      taskId: 'NEM-001',
      checks: [
        {
          id: 'tests',
          argv: ['pnpm', 'test'],
          cwd: '.',
          relevant_paths: ['src/a.ts'],
          required: true,
          timeout_ms: 120000,
        },
      ],
    };
    expect(VerificationPlanSchema.safeParse(valid).success).toBe(true);
    const noArgv = {
      ...valid,
      checks: [{ ...valid.checks[0]!, argv: [] }],
    };
    expect(VerificationPlanSchema.safeParse(noArgv).success).toBe(false);
  });

  it('run-result/1 accepts a valid result and rejects a missing output reference', () => {
    const valid = {
      schemaVersion: 1,
      check_id: 'tests',
      exit_code: 0,
      head_sha: 'UNBORN',
      file_hashes: [{ path: 'src/a.ts', hash: 'deadbeef' }],
      started_at: '2026-12-12T10:00:00Z',
      completed_at: '2026-12-12T10:01:00Z',
      output_ref: 'runs/NEM-001/logs/tests.log',
    };
    expect(RunResultSchema.safeParse(valid).success).toBe(true);
    const missing = { ...valid, output_ref: '' };
    expect(RunResultSchema.safeParse(missing).success).toBe(false);
  });

  it('task-impact-report/1 accepts a valid report and rejects an unknown risk band', () => {
    const valid = {
      schemaVersion: 1,
      taskId: 'NEM-001',
      stack: 'ruby-rails',
      impact_paths: ['app/models/user.rb'],
      risk: 'R2',
      risk_hints: ['touches authentication'],
      provenance: [{ kind: 'static_analysis', confidence: 'inferred' }],
    };
    expect(TaskImpactReportSchema.safeParse(valid).success).toBe(true);
    const badRisk = { ...valid, risk: 'R9' };
    expect(TaskImpactReportSchema.safeParse(badRisk).success).toBe(false);
  });

  it('finding/1 accepts a valid finding and rejects an unknown severity', () => {
    const valid = {
      schemaVersion: 1,
      id: 'FND-001',
      severity: 'P1',
      category: 'security',
      message: 'shell interpolation',
      path: 'lib/shell.rb',
      line: 12,
      remediation: 'use argv arrays',
    };
    expect(AuditFindingSchema.safeParse(valid).success).toBe(true);
    const badSeverity = { ...valid, severity: 'P9' };
    expect(AuditFindingSchema.safeParse(badSeverity).success).toBe(false);
  });

  it('approval/1 accepts a valid approval and rejects an undecided one', () => {
    const valid = {
      schemaVersion: 1,
      id: 'APR-001',
      kind: 'plan',
      ref: 'NEM-001',
      actor: { kind: 'human', id: 'maintainer' },
      decidedAt: '2026-12-12T10:00:00Z',
      decision: 'approved',
    };
    expect(ApprovalDecisionSchema.safeParse(valid).success).toBe(true);
    const undecided = { ...valid, decision: 'maybe' };
    expect(ApprovalDecisionSchema.safeParse(undecided).success).toBe(false);
  });
});
