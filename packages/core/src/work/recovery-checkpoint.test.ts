import { describe, expect, it } from 'vitest';

import type { ComponentCheckpoint } from '@agentic-sdlc-kit/contracts';

import { buildRecoveryPlan, reconcileComponentCheckpoint } from './recovery-checkpoint.js';

const REV = {
  commitSha: 'a'.repeat(40),
  treeFingerprint: 'sha256:' + 'b'.repeat(64),
  capturedAt: '2026-12-24T00:00:00.000Z',
};

function cp(overrides: Partial<ComponentCheckpoint> = {}): ComponentCheckpoint {
  return {
    componentId: 'kit',
    workstreamId: 'ws-kit',
    status: 'in-progress' as const,
    revision: REV,
    attemptId: 'attempt-1',
    completedEffects: [],
    uncertainExternalEffects: false,
    limitations: [],
    ...overrides,
  };
}

describe('reconcileCheckpoint', () => {
  it('blocks on uncertain external effects', () => {
    const r = reconcileComponentCheckpoint({ checkpoint: cp({ uncertainExternalEffects: true }), currentHeadSha: REV.commitSha, currentTreeFingerprint: REV.treeFingerprint });
    expect(r.recoverable).toBe(false);
    expect(r.reason).toContain('uncertain');
  });

  it('blocks on stale HEAD', () => {
    const r = reconcileComponentCheckpoint({ checkpoint: cp(), currentHeadSha: 'c'.repeat(40), currentTreeFingerprint: REV.treeFingerprint });
    expect(r.recoverable).toBe(false);
    expect(r.stale).toBe(true);
  });

  it('skips completed component', () => {
    const r = reconcileComponentCheckpoint({ checkpoint: cp({ status: 'completed' }), currentHeadSha: REV.commitSha, currentTreeFingerprint: REV.treeFingerprint });
    expect(r.recoverable).toBe(true);
    expect(r.reason).toContain('skip');
  });

  it('resumes in-progress component', () => {
    const r = reconcileComponentCheckpoint({ checkpoint: cp(), currentHeadSha: REV.commitSha, currentTreeFingerprint: REV.treeFingerprint });
    expect(r.recoverable).toBe(true);
    expect(r.reason).toContain('resume');
  });
});

describe('buildRecoveryPlan', () => {
  it('skips completed and resumes in-progress', () => {
    const r = buildRecoveryPlan({
      checkpoints: [cp({ componentId: 'kit', status: 'completed' }), cp({ componentId: 'mods', workstreamId: 'ws-mods' })],
      currentStates: new Map([['kit', { headSha: REV.commitSha, treeFingerprint: REV.treeFingerprint }], ['mods', { headSha: REV.commitSha, treeFingerprint: REV.treeFingerprint }]]),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.entries.find((e) => e.componentId === 'kit')?.decision).toBe('skip');
    expect(r.value.entries.find((e) => e.componentId === 'mods')?.decision).toBe('resume');
    expect(r.value.replanRequired).toBe(false);
  });

  it('blocks on missing state', () => {
    const r = buildRecoveryPlan({
      checkpoints: [cp()],
      currentStates: new Map(),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.entries[0].decision).toBe('block');
  });

  it('sets replanRequired when new consumer discovered', () => {
    const r = buildRecoveryPlan({
      checkpoints: [cp()],
      currentStates: new Map([['kit', { headSha: REV.commitSha, treeFingerprint: REV.treeFingerprint }]]),
      newConsumerDiscovered: true,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.replanRequired).toBe(true);
  });
});
