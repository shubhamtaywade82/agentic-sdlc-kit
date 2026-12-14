// packages/contracts/src/control-plane/task-contract.schema.test.ts
//
// SPEC §7.1.1: the task contract validates the intake gate's predicate.
// A schema that accepts anything would make G-INTAKE decorative.

import { describe, expect, it } from 'vitest';
import { TaskContractSchema } from './task-contract.js';

const valid = {
  schemaVersion: 1,
  id: 'NEM-auth-add-user',
  type: 'FEATURE',
  title: 'Add user authentication',
  objective: 'Users can sign in with email and password',
  acceptance_criteria: ['sign-in with valid credentials succeeds'],
  constraints: ['no new dependencies'],
  non_goals: ['SSO'],
  autonomy: {
    implementation: 'allowed',
    local_tests: 'allowed',
    git_commit: 'policy_controlled',
    git_push: 'approval_required',
    deployment: 'forbidden',
  },
  autonomy_ceiling: 'R2',
  relevant_paths: ['src/auth/'],
  amendments: [],
};

describe('task-contract/1 (SPEC §7.1.1)', () => {
  it('accepts the normative example', () => {
    expect(TaskContractSchema.safeParse(valid).success).toBe(true);
  });

  it('accepts the contract with optional arrays omitted', () => {
    const minimal = {
      schemaVersion: 1,
      id: 'NEM-fix-crash',
      type: 'BUG_FIX',
      title: 'Fix crash',
      objective: 'The exporter no longer crashes',
      acceptance_criteria: ['export completes'],
      autonomy: {
        implementation: 'analysis_only',
        local_tests: 'forbidden',
        git_commit: 'forbidden',
        git_push: 'forbidden',
        deployment: 'forbidden',
      },
    };
    expect(TaskContractSchema.safeParse(minimal).success).toBe(true);
  });

  it('rejects an id that violates the NEM- pattern', () => {
    expect(TaskContractSchema.safeParse({ ...valid, id: 'TASK-1' }).success).toBe(false);
  });

  it('rejects empty acceptance criteria', () => {
    expect(
      TaskContractSchema.safeParse({ ...valid, acceptance_criteria: [] }).success,
    ).toBe(false);
  });

  it('rejects an unknown task type and unknown autonomy value', () => {
    expect(TaskContractSchema.safeParse({ ...valid, type: 'MYSTERY' }).success).toBe(false);
    expect(
      TaskContractSchema.safeParse({
        ...valid,
        autonomy: { ...valid.autonomy, git_push: 'whenever' },
      }).success,
    ).toBe(false);
  });

  it('rejects an unknown autonomy ceiling and a missing objective', () => {
    expect(TaskContractSchema.safeParse({ ...valid, autonomy_ceiling: 'R9' }).success).toBe(false);
    expect(
      TaskContractSchema.safeParse({ ...valid, objective: '' }).success,
    ).toBe(false);
  });

  it('requires the five autonomy flags', () => {
    const partial = { ...valid, autonomy: { ...valid.autonomy, deployment: undefined } };
    expect(TaskContractSchema.safeParse(partial).success).toBe(false);
  });

  it('requires amendment entries to be approved, reasoned, and recorded', () => {
    const bad = {
      ...valid,
      amendments: [{ approved_by: 'maintainer', reason: 'scope', recorded_at: '' }],
    };
    expect(TaskContractSchema.safeParse(bad).success).toBe(false);
  });
});
