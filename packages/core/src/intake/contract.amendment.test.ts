// packages/core/src/intake/contract.amendment.test.ts
//
// SPEC §7.1.1 / §11.2: amendments are append-only, human-approved, and
// audit-recorded. Acceptance criteria MUST NOT change silently — a
// criteria change is refused, and the source contract is never mutated.

import { describe, expect, it } from 'vitest';
import type { TaskContract } from '@agentic-sdlc-kit/contracts';
import { amendTaskContract, validateTaskContract } from './task-contract.js';

const CONTRACT: TaskContract = {
  schemaVersion: 1,
  id: 'NEM-auth-add-user',
  type: 'FEATURE',
  title: 'Add user authentication',
  objective: 'Users can sign in',
  acceptance_criteria: ['sign-in with valid credentials succeeds'],
  constraints: [],
  non_goals: [],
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

describe('validateTaskContract', () => {
  it('accepts a valid contract and names the field on rejection', () => {
    const ok = validateTaskContract(CONTRACT);
    expect(ok.ok).toBe(true);

    const bad = validateTaskContract({ ...CONTRACT, id: 'TASK-1' });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.message).toContain('id');
  });

  it('refuses an unknown object', () => {
    expect(validateTaskContract({ nope: true }).ok).toBe(false);
  });
});

describe('amendTaskContract', () => {
  it('appends a human-approved amendment and applies the change immutably', () => {
    const before = JSON.stringify(CONTRACT);
    const r = amendTaskContract(CONTRACT, {
      approvedBy: 'maintainer',
      reason: 'narrow the objective after discovery',
      recordedAt: '2026-12-12T10:00:00Z',
      changes: { objective: 'Users can sign in with email' },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.amendments).toHaveLength(1);
    expect(r.value.amendments[0]?.approved_by).toBe('maintainer');
    expect(r.value.objective).toBe('Users can sign in with email');
    expect(r.value.acceptance_criteria).toEqual(CONTRACT.acceptance_criteria);
    // The source contract is untouched.
    expect(JSON.stringify(CONTRACT)).toBe(before);
    expect(CONTRACT.amendments).toHaveLength(0);
  });

  it('refuses an amendment that tries to change acceptance criteria', () => {
    const r = amendTaskContract(CONTRACT, {
      approvedBy: 'maintainer',
      reason: 'sneak new criteria',
      recordedAt: '2026-12-12T10:00:00Z',
      changes: { acceptance_criteria: ['something else'] },
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toContain('acceptance');
  });

  it('refuses an unapproved or unreasoned amendment', () => {
    const unapproved = amendTaskContract(CONTRACT, {
      approvedBy: '',
      reason: 'why',
      recordedAt: '2026-12-12T10:00:00Z',
      changes: {},
    });
    expect(unapproved.ok).toBe(false);

    const unreasoned = amendTaskContract(CONTRACT, {
      approvedBy: 'maintainer',
      reason: '',
      recordedAt: '2026-12-12T10:00:00Z',
      changes: {},
    });
    expect(unreasoned.ok).toBe(false);
  });

  it('refuses an amendment that would invalidate the contract', () => {
    const r = amendTaskContract(CONTRACT, {
      approvedBy: 'maintainer',
      reason: 'blank the title',
      recordedAt: '2026-12-12T10:00:00Z',
      changes: { title: '' },
    });
    expect(r.ok).toBe(false);
  });

  it('records amendments in order across multiple edits', () => {
    const first = amendTaskContract(CONTRACT, {
      approvedBy: 'a',
      reason: 'one',
      recordedAt: '2026-12-12T10:00:00Z',
      changes: { title: 'Add user auth (v2)' },
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = amendTaskContract(first.value, {
      approvedBy: 'b',
      reason: 'two',
      recordedAt: '2026-12-12T11:00:00Z',
      changes: { constraints: ['no new deps'] },
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.amendments.map((a) => a.reason)).toEqual(['one', 'two']);
    expect(second.value.constraints).toEqual(['no new deps']);
  });
});
