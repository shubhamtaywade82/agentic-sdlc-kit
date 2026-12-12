// PORT-9 (ADR-0041): story kinds with dynamic gate sets. The kind is
// declared on the plan; the validator enforces the kind's evidence
// (footprint caps, root cause, tests-to-change, before/after checks);
// the same frozen numbers gate the run because the criteria lock
// freezes the plan at grooming.

import { describe, expect, it } from 'vitest';
import { validatePlan } from './validator.js';
import { evaluateStoryKindGates } from './story-kind-gates.js';
import type { ImplementationPlan } from '@agentic-sdlc-kit/contracts';

function plan(overrides: Partial<ImplementationPlan> = {}): ImplementationPlan {
  return {
    featureId: 'FEATURE-001',
    tasks: [
      {
        id: 'TASK-001',
        description: 'do it',
        acceptanceCriteria: ['the behavior works'],
        verification: { command: ['pnpm', 'exec', 'vitest', 'run', 'src/a.test.ts'], expectedStatus: 'passed' },
        dependencies: [],
        likelyFiles: ['packages/x/src/a.ts'],
        estimatedScope: 's',
        risk: 'low',
      },
    ],
    edges: [],
    verticalSlices: [],
    ...overrides,
  } as ImplementationPlan;
}

describe('evaluateStoryKindGates', () => {
  it('undeclared kind: gates skipped, summary says so honestly', () => {
    const r = evaluateStoryKindGates(plan());
    expect(r.kind).toBeNull();
    expect(r.findings).toEqual([]);
    expect(r.summary[0]).toContain('undeclared');
  });

  it('feature kind: within caps, no extra evidence needed', () => {
    const r = evaluateStoryKindGates(plan({ storyKind: 'feature' }));
    expect(r.findings).toEqual([]);
    expect(r.summary.join(' ')).toContain('footprint: 1/40');
  });

  it('bugfix without a root cause is refused (60-char floor)', () => {
    const r = evaluateStoryKindGates(plan({ storyKind: 'bugfix' }));
    expect(r.findings.map((f) => f.gate)).toContain('root-cause');
    const ok = evaluateStoryKindGates(
      plan({ storyKind: 'bugfix', rootCause: 'The guard compared the declared actor but not the resolved journal identity, so an agent-recorded decision could pass the phase gate unnoticed by the lock check.' }),
    );
    expect(ok.findings).toEqual([]);
  });

  it('bugfix with a short root cause is still refused', () => {
    const r = evaluateStoryKindGates(plan({ storyKind: 'bugfix', rootCause: 'too short to be an analysis' }));
    expect(r.findings.map((f) => f.gate)).toContain('root-cause');
  });

  it('bugfix footprint cap: 9 files refuses, 8 passes', () => {
    const files = Array.from({ length: 9 }, (_, i) => [`f${i}.ts`]);
    const big = plan({
      storyKind: 'bugfix',
      rootCause: 'x'.repeat(70),
      tasks: files.map((likelyFiles, i) => ({
        id: `TASK-00${i + 1}`,
        description: 't',
        acceptanceCriteria: ['c'],
        verification: { command: ['pnpm', 'exec', 'vitest', 'run', 'a.test.ts'], expectedStatus: 'passed' },
        dependencies: [],
        likelyFiles,
        estimatedScope: 'xs' as const,
        risk: 'low' as const,
      })),
    });
    const refused = evaluateStoryKindGates(big);
    expect(refused.findings.map((f) => f.gate)).toContain('footprint');
    expect(refused.findings[0]?.message).toContain('9 likely files');

    // 8 files via 2 tasks x 4 files each: within the 8-file and 4-task caps.
    const eight = plan({
      storyKind: 'bugfix',
      rootCause: 'x'.repeat(70),
      tasks: [
        { ...big.tasks[0]!, id: 'TASK-001', likelyFiles: ['f0.ts', 'f1.ts', 'f2.ts', 'f3.ts'] },
        { ...big.tasks[0]!, id: 'TASK-002', likelyFiles: ['f4.ts', 'f5.ts', 'f6.ts', 'f7.ts'] },
      ],
    });
    expect(evaluateStoryKindGates(eight).findings).toEqual([]);
    expect(evaluateStoryKindGates(eight).summary.join(' ')).toContain('8/8');
  });

  it('duplicate files across tasks count once (the honest footprint)', () => {
    const tasks = [0, 1, 2].map((i) => ({
      id: `TASK-00${i + 1}`,
      description: 't',
      acceptanceCriteria: ['c'],
      verification: { command: ['pnpm', 'exec', 'vitest', 'run', 'a.test.ts'], expectedStatus: 'passed' },
      dependencies: [],
      likelyFiles: ['same.ts', `extra${i}.ts`],
      estimatedScope: 'xs' as const,
      risk: 'low' as const,
    }));
    const r = evaluateStoryKindGates(plan({ storyKind: 'chore', tasks }));
    // 4 unique files: same.ts + extra0..2 — within the 6-file chore cap.
    expect(r.findings).toEqual([]);
    expect(r.summary.join(' ')).toContain('4/6');
  });

  it('change without testsToChange is refused; with the table passes', () => {
    const refused = evaluateStoryKindGates(plan({ storyKind: 'change' }));
    expect(refused.findings.map((f) => f.gate)).toContain('tests-to-change');
    const ok = evaluateStoryKindGates(plan({ storyKind: 'change', testsToChange: ['src/a.test.ts'] }));
    expect(ok.findings).toEqual([]);
  });

  it('refactor without checksBefore is refused; with it passes', () => {
    const refused = evaluateStoryKindGates(plan({ storyKind: 'refactor' }));
    expect(refused.findings.map((f) => f.gate)).toContain('before-after-checks');
    const ok = evaluateStoryKindGates(plan({ storyKind: 'refactor', checksBefore: 'verify report vr-123 passed at 2026-12-12T10:00:00Z' }));
    expect(ok.findings).toEqual([]);
  });

  it('a plan outgrowing its kind is told to re-declare, not silently passed', () => {
    const many = Array.from({ length: 5 }, (_, i) => ({
      id: `TASK-00${i + 1}`,
      description: 't',
      acceptanceCriteria: ['c'],
      verification: { command: ['pnpm', 'exec', 'vitest', 'run', 'a.test.ts'], expectedStatus: 'passed' },
      dependencies: [],
      likelyFiles: [`f${i}.ts`],
      estimatedScope: 'xs' as const,
      risk: 'low' as const,
    }));
    const r = evaluateStoryKindGates(plan({ storyKind: 'chore', tasks: many }));
    expect(r.findings.map((f) => f.gate)).toContain('tasks');
    expect(r.findings[0]?.message).toContain('re-declare');
  });
});

describe('validatePlan enforces the kind gates', () => {
  it('a bugfix plan without a root cause fails validation with the gate message', () => {
    const res = validatePlan(plan({ storyKind: 'bugfix' }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('root-cause');
  });

  it('a sound plan of every kind validates, and carries its summary', () => {
    const res = validatePlan(
      plan({ storyKind: 'bugfix', rootCause: 'The guard compared the declared actor but not the resolved journal identity, so an agent-recorded decision could pass the phase gate unnoticed by the lock check.' }),
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.storyKindFindings).toEqual([]);
      expect(res.value.storyKindSummary.join(' ')).toContain('bugfix');
    }
  });

  it('a pre-kind plan (no storyKind) still validates — additive contract', () => {
    const res = validatePlan(plan());
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.storyKindSummary[0]).toContain('undeclared');
  });
});
