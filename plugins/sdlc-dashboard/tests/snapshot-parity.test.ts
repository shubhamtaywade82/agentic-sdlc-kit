// tests/snapshot-parity.test.ts
//
// The plugin's hand-written mirror must accept exactly what the kit's zod
// contract accepts, and reject exactly what it rejects. Checked at runtime
// over valid and mutated documents, and at compile time in both directions.
import { describe, expect, it } from 'vitest';
import { DashboardSnapshotSchema, type DashboardSnapshot as ContractSnapshot } from '@agentic-sdlc-kit/contracts';
import { isDashboardSnapshot } from '../src/snapshot/guard';
import type { DashboardSnapshot as MirrorSnapshot } from '../src/snapshot/types';
import { RUN, snapshotFixture } from './fixtures';

// Compile-time: each type is assignable to the other.
const toMirror = (c: ContractSnapshot): MirrorSnapshot => c;
const toContract = (m: MirrorSnapshot): ContractSnapshot => m;
void toMirror;
void toContract;

const base = snapshotFixture();
const counts = RUN.tasks.counts;

function withRun(patch: Record<string, unknown>): unknown {
  return { ...base, runs: { ...base.runs, items: [{ ...RUN, ...patch }] } };
}
function without(obj: object, key: string): object {
  const copy: Record<string, unknown> = { ...obj };
  delete copy[key];
  return copy;
}

const cases: Array<[string, unknown]> = [
  ['valid document', base],
  ['schemaVersion 2', { ...base, schemaVersion: 2 }],
  ['missing generatedAt', without(base, 'generatedAt')],
  ['repository.status unknown word', { ...base, repository: { ...base.repository, status: 'UNKNOWN' } }],
  ['repository.root number', { ...base, repository: { ...base.repository, root: 7 } }],
  ['runs.items not an array', { ...base, runs: { ...base.runs, items: {} } }],
  ['run.featureId empty', withRun({ featureId: '' })],
  ['run.requiredAction unknown', withRun({ requiredAction: 'task.blue' })],
  ['run.phase outside tdd', withRun({ phase: 'completed' })],
  ['blockingQuestions not strings', withRun({ blockingQuestions: [1] })],
  ['counts.completed negative', withRun({ tasks: { ...RUN.tasks, counts: { ...counts, completed: -1 } } })],
  ['counts.total fractional', withRun({ tasks: { ...RUN.tasks, counts: { ...counts, total: 2.5 } } })],
  ['journal.anchor unknown', withRun({ journal: { ...RUN.journal, anchor: 'maybe' } })],
  ['journal.lastEventAt missing', withRun({ journal: without(RUN.journal, 'lastEventAt') })],
  ['null run item', { ...base, runs: { ...base.runs, items: [null] } }],
  ['document is an array', []],
];

describe('snapshot mirror parity with the kit contract', () => {
  for (const [name, doc] of cases) {
    it(`agrees with the zod contract on: ${name}`, () => {
      expect(isDashboardSnapshot(doc)).toBe(DashboardSnapshotSchema.safeParse(doc).success);
    });
  }

  it('accepts the run-less document the kit prints outside a repository', () => {
    const doc = snapshotFixture({
      repository: { status: 'unavailable', root: null, branch: null, headSha: null, reason: 'not inside a git work tree' },
      runs: { status: 'ok', items: [] },
    });
    expect(DashboardSnapshotSchema.safeParse(doc).success).toBe(true);
    expect(isDashboardSnapshot(doc)).toBe(true);
  });
});
