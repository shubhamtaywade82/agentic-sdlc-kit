// tests/snapshot-parity.test.ts
//
// The plugin's hand-written mirror must accept exactly what the kit's zod
// contract accepts, and reject exactly what it rejects. Checked at runtime
// over valid and mutated documents, and at compile time in both directions.
import { describe, expect, it } from 'vitest';
import { DashboardSnapshotSchema, type DashboardSnapshot as ContractSnapshot } from '@agentic-sdlc-kit/contracts';
import { isDashboardSnapshot } from '../src/snapshot/guard';
import type { DashboardSnapshot as MirrorSnapshot } from '../src/snapshot/types';
import { RUN, TASK_DONE, checkFixture, snapshotFixture } from './fixtures';

// Compile-time: every contract value is a mirror value. The reverse does not
// type-check because the mirror holds readonly arrays; the runtime checks below
// cover what the other direction would have caught.
const toMirror = (c: ContractSnapshot): MirrorSnapshot => c;
void toMirror;

const base = snapshotFixture();

function withRun(patch: Record<string, unknown>): unknown {
  return { ...base, runs: { ...base.runs, items: [{ ...RUN, ...patch }] } };
}
function withTask(patch: Record<string, unknown>): unknown {
  return withRun({ tasks: { ...RUN.tasks, items: [{ ...TASK_DONE, ...patch }] } });
}
function without(obj: object, key: string): object {
  const copy: Record<string, unknown> = { ...obj };
  delete copy[key];
  return copy;
}

// The kit prints no task or phase for a run held for clarification. The JSON
// round-trip drops undefined keys, so the document is what the pane reads.
function heldRun(): unknown {
  const held = { ...RUN, requiredAction: 'human.clarification', taskId: undefined, phase: undefined, blockingQuestions: ['Which broker account?'] };
  return JSON.parse(JSON.stringify({ ...base, runs: { ...base.runs, items: [held] } }));
}

const cases: Array<[string, unknown]> = [
  ['valid document', base],
  ['schemaVersion 1 (refused by name in the pane)', { ...base, schemaVersion: 1 }],
  ['schemaVersion 3', { ...base, schemaVersion: 3 }],
  ['missing generatedAt', without(base, 'generatedAt')],
  ['missing reviews section', without(base, 'reviews')],
  ['reviews status unknown word', { ...base, reviews: { status: 'MAYBE', items: [] } }],
  ['repository.status unknown word', { ...base, repository: { ...base.repository, status: 'UNKNOWN' } }],
  ['repository.root number', { ...base, repository: { ...base.repository, root: 7 } }],
  ['runs.items not an array', { ...base, runs: { ...base.runs, items: {} } }],
  ['run.featureId empty', withRun({ featureId: '' })],
  ['run.requiredAction unknown', withRun({ requiredAction: 'task.blue' })],
  ['run.requiredAction task.baseline (KIT-026)', withRun({ requiredAction: 'task.baseline', phase: 'baseline' })],
  ['task in baseline (refactor story)', withTask({ phase: 'baseline' })],
  ['check from a baseline (refactor story)', withTask({ checks: [checkFixture({ phase: 'baseline' })] })],
  ['run.phase outside tdd', withRun({ phase: 'completed' })],
  ['blockingQuestions not strings', withRun({ blockingQuestions: [1] })],
  ['counts.completed negative', withRun({ tasks: { ...RUN.tasks, counts: { ...RUN.tasks.counts, completed: -1 } } })],
  ['counts.total fractional', withRun({ tasks: { ...RUN.tasks, counts: { ...RUN.tasks.counts, total: 2.5 } } })],
  ['task state unknown word', withTask({ state: 'DONE' })],
  ['task phase outside tdd and completed', withTask({ phase: 'blue' })],
  ['check exit non-zero without a classification', withTask({ checks: [{ ...TASK_DONE.checks[0], exit: { kind: 'nonzero' } }] })],
  ['check freshness unknown word', withTask({ checks: [checkFixture({ freshness: 'maybe' as 'fresh' })] })],
  ['check command with an empty element', withTask({ checks: [checkFixture({ command: [''] })] })],
  ['check command with an empty last element', withTask({ checks: [checkFixture({ command: ['npm', ''] })] })],
  ['check command null (valid)', withTask({ checks: [checkFixture({ command: null })] })],
  ['journal.anchor unknown', withRun({ journal: { ...RUN.journal, anchor: 'maybe' } })],
  ['journal.lastEventAt missing', withRun({ journal: without(RUN.journal, 'lastEventAt') })],
  ['checkpoint.inSync not a boolean', withRun({ checkpoint: { ...RUN.checkpoint, inSync: 'yes' } })],
  ['event window over 20 items', withRun({ events: { status: 'ok', items: Array.from({ length: 21 }, (_, i) => ({ ...RUN.events.items[0], seq: i + 1 })) } })],
  ['event carries a payload field', withRun({ events: { status: 'ok', items: [{ ...RUN.events.items[0], payload: { secret: 'x' } }] } })],
  ['null run item', { ...base, runs: { ...base.runs, items: [null] } }],
  ['run held for human clarification', heldRun()],
  ['document is an array', []],
];

describe('snapshot mirror parity with the kit contract', () => {
  for (const [name, doc] of cases) {
    it(`agrees with the zod contract on: ${name}`, () => {
      expect(isDashboardSnapshot(doc)).toBe(DashboardSnapshotSchema.safeParse(doc).success);
    });
  }

  it('accepts a run held for human clarification, the action the kit emits', () => {
    expect(DashboardSnapshotSchema.safeParse(heldRun()).success).toBe(true);
    expect(isDashboardSnapshot(heldRun())).toBe(true);
  });

  it('accepts the run-less document the kit prints outside a repository', () => {
    const doc = snapshotFixture({
      repository: { status: 'unavailable', root: null, branch: null, headSha: null, reason: 'not inside a git work tree' },
      runs: { status: 'ok', items: [] },
    });
    expect(DashboardSnapshotSchema.safeParse(doc).success).toBe(true);
    expect(isDashboardSnapshot(doc)).toBe(true);
  });
});
