// The control-plane program decisions are records, not code: this test
// keeps the W0/W1 decision artifacts honest. A missing or gutted record
// fails here instead of silently disappearing.

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const CI_ADR = `${ROOT}docs/adr/ADR-0048-ci-consolidation-plan.md`;
const STATE_LAYOUT = `${ROOT}docs/architecture/NEMESIS_STATE_LAYOUT.md`;
const STATE_MODEL = `${ROOT}docs/architecture/NEMESIS_STATE_MODEL.md`;

const ANCHORS = {
  inventory: 'inventory',
  unique: 'connectivity canary',
  owner: 'rp-12',
  retirement: 'retirement',
};

describe('control-plane program records', () => {
  it('ships the CD-01 CI consolidation decision (ADR-0048)', () => {
    expect(existsSync(CI_ADR)).toBe(true);
    if (!existsSync(CI_ADR)) return;
    const text = readFileSync(CI_ADR, 'utf8').toLowerCase();
    expect(text).toContain(ANCHORS.inventory);
    expect(text).toContain(ANCHORS.unique);
    expect(text).toContain(ANCHORS.owner);
    expect(text).toContain(ANCHORS.retirement);
  });

  it('ships the CD-03 state-layout mapping', () => {
    expect(existsSync(STATE_LAYOUT)).toBe(true);
    if (!existsSync(STATE_LAYOUT)) return;
    const text = readFileSync(STATE_LAYOUT, 'utf8').toLowerCase();
    // The tracked profile and the ignored runtime roots must both appear.
    expect(text).toContain('.ai-kit/project.yml');
    expect(text).toContain('state/');
    expect(text).toContain('journal/');
    // The logical SPEC layout is mapped, not copied.
    expect(text).toContain('logical');
  });

  it('ships the ST-* state-model mapping', () => {
    expect(existsSync(STATE_MODEL)).toBe(true);
    if (!existsSync(STATE_MODEL)) return;
    const text = readFileSync(STATE_MODEL, 'utf8').toLowerCase();
    // Every workflow state from SPEC §6.1 is named and mapped.
    for (const state of [
      'st-01 intake',
      'st-02 discovery',
      'st-03 specification',
      'st-04 planning',
      'st-05 approval',
      'st-06 execution',
      'st-07 verification',
      'st-08 review',
      'st-09 integration',
      'st-10 release_readiness',
      'st-11 released',
      'st-12 retrospective',
    ]) {
      expect(text).toContain(state);
    }
    // Terminal and resumable statuses are mapped too.
    expect(text).toContain('st-b blocked');
    expect(text).toContain('st-f failed');
    expect(text).toContain('st-c cancelled');
    // The mapping cites its authority.
    expect(text).toContain('adr-0046');
  });
});
