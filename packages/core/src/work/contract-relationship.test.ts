import { describe, expect, it } from 'vitest';

import { buildContractRelationship, isRevisionBound } from './contract-relationship.js';

const REV = {
  commitSha: 'a'.repeat(40),
  treeFingerprint: 'sha256:' + 'b'.repeat(64),
  capturedAt: '2026-12-24T00:00:00.000Z',
};

describe('buildContractRelationship', () => {
  it('builds a valid revision-bound relationship', () => {
    const r = buildContractRelationship({
      from: 'producer/component',
      to: 'consumer/component',
      type: 'consumes',
      evidence: { file: 'plugins/PROVENANCE.json', commitSha: REV.commitSha, provenance: 'pinned' },
      revision: REV,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.from).toBe('producer/component');
    expect(r.value.to).toBe('consumer/component');
    expect(isRevisionBound(r.value)).toBe(true);
  });

  it('rejects a stale evidence commit', () => {
    const r = buildContractRelationship({
      from: 'producer/component',
      to: 'consumer/component',
      type: 'consumes',
      evidence: { file: 'plugins/PROVENANCE.json', commitSha: 'c'.repeat(40) },
      revision: REV,
    });
    expect(r.ok).toBe(false);
  });

  it('rejects a self-relationship', () => {
    const r = buildContractRelationship({
      from: 'same/component',
      to: 'same/component',
      type: 'depends-on',
      evidence: { file: 'x', commitSha: REV.commitSha },
      revision: REV,
    });
    expect(r.ok).toBe(false);
  });

  it('rejects missing evidence file', () => {
    const r = buildContractRelationship({
      from: 'a',
      to: 'b',
      type: 'produces',
      evidence: { file: '', commitSha: REV.commitSha },
      revision: REV,
    });
    expect(r.ok).toBe(false);
  });
});
