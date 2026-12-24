import { describe, expect, it } from 'vitest';

import { buildCrossRepoPlan, replanOnNewConsumer } from './cross-repo-plan.js';

const REV = {
  commitSha: 'a'.repeat(40),
  treeFingerprint: 'sha256:' + 'b'.repeat(64),
  capturedAt: '2026-12-24T00:00:00.000Z',
};

describe('buildCrossRepoPlan', () => {
  it('builds workstreams with dependency edges', () => {
    const r = buildCrossRepoPlan({
      workstreams: [
        { id: 'ws-producer', componentId: 'kit', repositoryId: 'kit', objective: 'change plugin', revision: REV, dependencies: [] },
        { id: 'ws-consumer', componentId: 'mods', repositoryId: 'mods', objective: 'update pin', revision: REV, dependencies: ['ws-producer'] },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.workstreams).toHaveLength(2);
    expect(r.value.edges.some((e) => e.from === 'ws-consumer' && e.to === 'ws-producer')).toBe(true);
  });

  it('rejects duplicate workstream ids', () => {
    const r = buildCrossRepoPlan({
      workstreams: [
        { id: 'ws-a', componentId: 'a', repositoryId: 'a', objective: 'o', revision: REV },
        { id: 'ws-a', componentId: 'b', repositoryId: 'b', objective: 'o', revision: REV },
      ],
    });
    expect(r.ok).toBe(false);
  });

  it('rejects unknown dependency', () => {
    const r = buildCrossRepoPlan({
      workstreams: [
        { id: 'ws-a', componentId: 'a', repositoryId: 'a', objective: 'o', revision: REV, dependencies: ['ws-missing'] },
      ],
    });
    expect(r.ok).toBe(false);
  });
});

describe('replanOnNewConsumer', () => {
  it('adds a new workstream to an existing plan', () => {
    const base = buildCrossRepoPlan({
      workstreams: [{ id: 'ws-a', componentId: 'a', repositoryId: 'a', objective: 'o', revision: REV }],
    });
    expect(base.ok).toBe(true);
    if (!base.ok) return;
    const next = replanOnNewConsumer(base.value, { id: 'ws-b', componentId: 'b', repositoryId: 'b', objective: 'o2', revision: REV });
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    expect(next.value.workstreams).toHaveLength(2);
  });

  it('rejects duplicate on replan', () => {
    const base = buildCrossRepoPlan({
      workstreams: [{ id: 'ws-a', componentId: 'a', repositoryId: 'a', objective: 'o', revision: REV }],
    });
    expect(base.ok).toBe(true);
    if (!base.ok) return;
    const next = replanOnNewConsumer(base.value, { id: 'ws-a', componentId: 'a2', repositoryId: 'a2', objective: 'o2', revision: REV });
    expect(next.ok).toBe(false);
  });
});
