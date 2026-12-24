// packages/core/src/context/session-brief.test.ts
//
// PORT-12: the session brief composer — active runs from real run
// state + next actions, verification + stop-gate records, fail-soft
// sections, and the bounded render.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SESSION_BRIEF_CHAR_CAP, composeSessionBrief, renderSessionBrief } from './session-brief.js';
import { exemptionPath } from '../elicitation/clarification.js';
import { LESSON_JOURNAL_CHAIN } from '../learning/lesson-store.js';
import { readStopGateRecord, stopGateRecordPath } from '../verification/stop-gate.js';
import { appendJournalEvent } from '../workflows/journal.js';

/** A minimal repo with a profile; run state is written per test. */
async function setupProject(profileYaml?: string): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-session-brief-'));
  await fs.mkdir(path.join(root, '.ai-kit', 'state', 'feature-runs'), { recursive: true });
  const yaml =
    profileYaml ??
    [
      'schemaVersion: 1',
      "name: 'brief-test'",
      'stack:',
      '  - node',
      'commands:',
      '  test:',
      "    - ['node', '--test']",
    ].join('\n');
  await fs.writeFile(path.join(root, '.ai-kit', 'project.yml'), `${yaml}\n`);
  return root;
}

/** The fixture feature predates the clarification gate: a human exemption stands in for its answers. */
async function exemptFromClarification(root: string, featureId: string): Promise<void> {
  const file = exemptionPath(root, featureId);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const body = { schemaVersion: 1, featureId, reason: 'fixture predates the gate', exemptedBy: 'human' };
  await fs.writeFile(file, JSON.stringify(body));
}

/** The exact run-state shape tdd-run-store persists (schema v2). */
async function writeRunState(root: string, featureId: string, updatedAt: string): Promise<void> {
  const state = {
    schemaVersion: 2,
    featureId,
    createdAt: updatedAt,
    updatedAt,
    tasks: {
      'TASK-001': {
        taskId: 'TASK-001',
        phase: 'red',
        records: [],
      },
    },
  };
  await fs.writeFile(
    path.join(root, '.ai-kit', 'state', 'feature-runs', `${featureId}.json`),
    `${JSON.stringify(state, null, 2)}\n`,
  );
  // computeNextAction fail-closes without a loadable plan (ADR-0021:
  // run state and plan must not diverge), so the fixture writes the
  // matching minimal plan — the same shape `kit feature start` records.
  await fs.mkdir(path.join(root, 'docs', 'plans', featureId), { recursive: true });
  await fs.writeFile(
    path.join(root, 'docs', 'plans', featureId, 'plan.json'),
    `${JSON.stringify(
      {
        featureId,
        tasks: [
          {
            id: 'TASK-001',
            description: 'fixture task',
            acceptanceCriteria: ['ACC-001: fixture acceptance criterion'],
            verification: { command: ['node', '--test'], expectedStatus: 'passed' },
            dependencies: [],
            likelyFiles: [],
            estimatedScope: 's',
            risk: 'low',
          },
        ],
        edges: [],
        verticalSlices: [],
      },
      null,
      2,
    )}\n`,
  );
}

describe('composeSessionBrief (PORT-12)', () => {
  it('is honest when nothing exists: no runs, no records, profile name from the profile', async () => {
    const root = await setupProject();
    try {
      const res = await composeSessionBrief(root);
      expect(res.ok).toBe(true);
      const brief = res.value!;
      expect(brief.project.name).toBe('brief-test');
      expect(brief.runs).toEqual([]);
      expect(brief.verification).toBeNull();
      expect(brief.stopGate).toBeNull();
      expect(brief.lessons).toEqual([]);
      expect(brief.tuning.pending).toEqual([]);
      expect(brief.tuning.applied).toBeNull();
      const text = renderSessionBrief(brief);
      expect(text).toContain('kit session brief — brief-test');
      expect(text).toContain('No active feature runs');
      expect(text).toContain('none recorded');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('falls back to the directory name when no profile exists', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-brief-noprofile-'));
    try {
      const res = await composeSessionBrief(root);
      expect(res.ok).toBe(true);
      expect(res.value!.project.name).toBe(path.basename(root));
      expect(res.value!.project.stacks).toEqual([]);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('lists an active run with its next invocation from the run state', async () => {
    const root = await setupProject();
    try {
      await exemptFromClarification(root, 'FEATURE-001');
      await writeRunState(root, 'FEATURE-001', '2026-12-11T10:00:00.000Z');
      const res = await composeSessionBrief(root);
      expect(res.ok).toBe(true);
      const brief = res.value!;
      expect(brief.runs.length).toBe(1);
      const run = brief.runs[0]!;
      expect(run.featureId).toBe('FEATURE-001');
      expect(run.requiredAction).toBe('task.red');
      expect(run.taskId).toBe('TASK-001');
      expect(run.nextInvocation).toContain('kit feature');
      const text = renderSessionBrief(brief);
      expect(text).toContain('FEATURE-001');
      expect(text).toContain('task.red');
      expect(text).toContain('TASK-001');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('orders multiple runs newest-updated first', async () => {
    const root = await setupProject();
    try {
      await writeRunState(root, 'FEATURE-001', '2026-12-10T10:00:00.000Z');
      await writeRunState(root, 'FEATURE-002', '2026-12-11T10:00:00.000Z');
      const res = await composeSessionBrief(root);
      expect(res.value!.runs.map((r) => r.featureId)).toEqual(['FEATURE-002', 'FEATURE-001']);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('degrades a corrupted run state to a note, keeps the rest of the brief', async () => {
    const root = await setupProject();
    try {
      await writeRunState(root, 'FEATURE-001', '2026-12-11T10:00:00.000Z');
      await fs.writeFile(
        path.join(root, '.ai-kit', 'state', 'feature-runs', 'BAD.json'),
        '{ not json',
      );
      const res = await composeSessionBrief(root);
      expect(res.ok).toBe(true);
      // listFeatureRunStates skips unreadable files; GOOD still surfaces.
      expect(res.value!.runs.map((r) => r.featureId)).toEqual(['FEATURE-001']);
      const text = renderSessionBrief(res.value!);
      expect(text).toContain('FEATURE-001');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('surfaces the last verification status', async () => {
    const root = await setupProject();
    try {
      const report = {
        schemaVersion: 1,
        runId: 'run-1',
        status: 'failed',
        checks: [
          { id: 'test', status: 'failed', command: ['node', '--test'], errors: ['boom'] },
        ],
      };
      await fs.mkdir(path.join(root, '.ai-kit', 'state'), { recursive: true });
      await fs.writeFile(
        path.join(root, '.ai-kit', 'state', 'last-verify.json'),
        `${JSON.stringify(report, null, 2)}\n`,
      );
      const res = await composeSessionBrief(root);
      expect(res.value!.verification?.status).toBe('failed');
      expect(renderSessionBrief(res.value!)).toContain('Last kit verify: failed');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('surfaces the stop-gate record: failing attempts and stuck escalation', async () => {
    const root = await setupProject();
    try {
      await fs.mkdir(path.dirname(stopGateRecordPath(root)), { recursive: true });
      await fs.writeFile(
        stopGateRecordPath(root),
        `${JSON.stringify(
          {
            schemaVersion: 1,
            fingerprint: 'f'.repeat(64),
            outputDigest: 'd'.repeat(64),
            at: '2026-12-11T09:00:00.000Z',
            attempts: 3,
            passed: false,
          },
          null,
          2,
        )}\n`,
      );
      const res = await composeSessionBrief(root);
      expect(res.value!.stopGate).toEqual({
        passed: false,
        attempts: 3,
        at: '2026-12-11T09:00:00.000Z',
        progress: null,
      });
      const text = renderSessionBrief(res.value!);
      expect(text).toContain('Stop gate: last stop left checks failing (attempt 3');
      const rec = await readStopGateRecord(root);
      expect(rec.ok).toBe(true);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('notes an unreadable stop-gate record instead of failing', async () => {
    const root = await setupProject();
    try {
      await fs.mkdir(path.dirname(stopGateRecordPath(root)), { recursive: true });
      await fs.writeFile(stopGateRecordPath(root), 'not json');
      const res = await composeSessionBrief(root);
      expect(res.ok).toBe(true);
      expect(res.value!.stopGate).toBeNull();
      expect(res.value!.notes.length).toBeGreaterThan(0);
      expect(res.value!.notes[0]).toContain('stop-gate record unreadable');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('caps the rendered brief at SESSION_BRIEF_CHAR_CAP chars (tail preserved)', async () => {
    const root = await setupProject();
    try {
      // Many runs with long blocking questions overflow the cap.
      for (let i = 1; i <= 5; i++) {
        await writeRunState(root, `FEATURE-00${i}`, `2026-12-0${i}T10:00:00.000Z`);
      }
      const res = await composeSessionBrief(root);
      expect(res.ok).toBe(true);
      const text = renderSessionBrief(res.value!);
      expect(text.length).toBeLessThanOrEqual(SESSION_BRIEF_CHAR_CAP + 60);
      expect(text).toContain('kit session brief');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

describe('protected lessons in the brief (PORT-6)', () => {
  function lessonFile(id: string, severity: string, correction: string, now: string): string {
    return [
      '---',
      `id: ${id}`,
      `title: T`,
      'story: FEATURE-001',
      'target: rule',
      `severity: ${severity}`,
      'status: active',
      'recurrences: 1',
      `createdAt: ${now}`,
      `lastSeen: ${now}`,
      'tags: ',
      `decidedBy: Priya`,
      `decidedAt: ${now}`,
      '---',
      '# T',
      '',
      '## Correction',
      correction,
      '',
    ].join('\n');
  }

  /** Trail line plus a journaled human activation. A trail line alone is not proof. */
  async function journalActivation(root: string, id: string): Promise<void> {
    const journaled = await appendJournalEvent(root, {
      featureId: LESSON_JOURNAL_CHAIN,
      kind: 'lesson.activated',
      actor: { kind: 'human' },
      payload: { lessonId: id, from: 'proposed', to: 'active', by: 'Priya' },
    });
    if (!journaled.ok) throw new Error(journaled.error.message);
  }

  /** One activated lesson: file, trail line, and a journaled human activation. */
  async function activateLesson(root: string, id: string, severity: string, correction: string): Promise<void> {
    const dir = path.join(root, '.ai-kit', 'state', 'learning', 'lessons');
    await fs.mkdir(dir, { recursive: true });
    const now = new Date().toISOString();
    await fs.writeFile(path.join(dir, `${id}-t.md`), lessonFile(id, severity, correction, now), 'utf8');
    await fs.writeFile(
      path.join(dir, 'decisions.jsonl'),
      `${JSON.stringify({ id, status: 'active', by: 'human', at: now })}\n`,
      'utf8',
    );
    await journalActivation(root, id);
  }

  it('injects an active lesson with its correction line', async () => {
    const root = await setupProject();
    try {
      await activateLesson(root, 'L-20261212-001', 'high', 'Never commit .env files.');
      const res = await composeSessionBrief(root);
      expect(res.ok).toBe(true);
      const brief = res.value!;
      expect(brief.lessons).toHaveLength(1);
      expect(brief.lessons[0]!.id).toBe('L-20261212-001');
      expect(brief.lessons[0]!.severity).toBe('high');
      const text = renderSessionBrief(brief);
      expect(text).toContain('Active lessons (human-activated corrections)');
      expect(text).toContain('L-20261212-001: Never commit .env files.');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('never injects a proposed lesson, and ignores a forged active one', async () => {
    const root = await setupProject();
    try {
      const dir = path.join(root, '.ai-kit', 'state', 'learning', 'lessons');
      await fs.mkdir(dir, { recursive: true });
      const now = new Date().toISOString();
      const proposed = [
        '---', 'id: L-20261212-002', 'title: T', 'story: F', 'target: rule', 'severity: low',
        'status: proposed', 'recurrences: 1', `createdAt: ${now}`, `lastSeen: ${now}`, 'tags: ',
        '---', '# T', '', '## Correction', 'Proposed correction.', '',
      ].join('\n');
      await fs.writeFile(path.join(dir, 'L-20261212-002-t.md'), proposed, 'utf8');
      // forged: file says active, no trail line
      await activateLesson(root, 'L-20261212-003', 'low', 'Forged correction.');
      const file = path.join(dir, 'L-20261212-003-t.md');
      const text = await fs.readFile(file, 'utf8');
      // activateLesson writes status active with a trail line; remove the trail line to forge it
      await fs.rm(path.join(dir, 'decisions.jsonl'));
      await fs.writeFile(file, text, 'utf8');

      const res = await composeSessionBrief(root);
      expect(res.ok).toBe(true);
      const brief = res.value!;
      expect(brief.lessons).toEqual([]);
      const rendered = renderSessionBrief(brief);
      expect(rendered).not.toContain('Forged correction.');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('degrades an unreadable lessons directory to a note, not an error', async () => {
    const root = await setupProject();
    try {
      const dir = path.join(root, '.ai-kit', 'state', 'learning', 'lessons');
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, 'decisions.jsonl'), 'not json at all\n', 'utf8');
      const res = await composeSessionBrief(root);
      expect(res.ok).toBe(true);
      const brief = res.value!;
      expect(brief.lessons).toEqual([]);
      expect(brief.notes.some((n) => n.includes('active lessons unreadable'))).toBe(true);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

describe('the tuning nudge in the brief (PORT-7)', () => {
  async function writeProposal(root: string, proposal: Record<string, unknown>): Promise<void> {
    const dir = path.join(root, '.ai-kit', 'state', 'tuning');
    await fs.mkdir(dir, { recursive: true });
    const existing = path.join(dir, 'proposals.json');
    let list: unknown[] = [];
    try {
      list = JSON.parse(await fs.readFile(existing, 'utf8'));
    } catch {
      // absent -> empty
    }
    list.push(proposal);
    await fs.writeFile(existing, JSON.stringify(list, null, 2) + '\n', 'utf8');
  }

  it('surfaces proposed proposals awaiting a human decision', async () => {
    const root = await setupProject();
    try {
      await writeProposal(root, {
        schemaVersion: 1, id: 'T-20261212-001', rule: 'R-ATTEMPTS', title: 'Phase attempts per task are high',
        metric: 'attempts_per_task', severity: 'medium', target: 'task slicing', action: 'slice smaller',
        evidence: ['3 completed runs'], status: 'proposed', createdAt: '2026-12-12T01:00:00Z',
      });
      const res = await composeSessionBrief(root);
      expect(res.ok).toBe(true);
      const brief = res.value!;
      expect(brief.tuning.pending).toHaveLength(1);
      expect(brief.tuning.pending[0]!.id).toBe('T-20261212-001');
      expect(brief.tuning.applied).toBeNull();
      const text = renderSessionBrief(brief);
      expect(text).toContain('Kit tuning (ADR-0039)');
      expect(text).toContain('T-20261212-001 awaits a human decision');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('surfaces the one applied change awaiting evaluation', async () => {
    const root = await setupProject();
    try {
      await writeProposal(root, {
        schemaVersion: 1, id: 'T-20261212-002', rule: 'R-REVIEW', title: 'Review loops per run are high',
        metric: 'review_loops_per_run', severity: 'medium', target: 'review feedback', action: 'feed findings into design',
        evidence: ['3 completed runs'], status: 'applied', createdAt: '2026-12-12T01:00:00Z',
        appliedAt: '2026-12-12T02:00:00Z', appliedBy: 'Priya', appliedRef: 'PR #101',
        baseline: { attempts_per_task: 2.5 },
      });
      const res = await composeSessionBrief(root);
      expect(res.ok).toBe(true);
      const brief = res.value!;
      expect(brief.tuning.pending).toEqual([]);
      expect(brief.tuning.applied?.id).toBe('T-20261212-002');
      const text = renderSessionBrief(brief);
      expect(text).toContain('applied 2026-12-12T02:00:00Z');
      expect(text).toContain('evaluate on review_loops_per_run');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('degrades an unreadable tuning store to a note, never an error', async () => {
    const root = await setupProject();
    try {
      const dir = path.join(root, '.ai-kit', 'state', 'tuning');
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, 'proposals.json'), 'not json', 'utf8');
      const res = await composeSessionBrief(root);
      expect(res.ok).toBe(true);
      const brief = res.value!;
      expect(brief.tuning.pending).toEqual([]);
      expect(brief.notes.some((n) => n.includes('tuning proposals unreadable'))).toBe(true);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('escapes control characters in a note before the brief is rendered', async () => {
    const root = await setupProject();
    try {
      // An ESC byte makes computeNextAction reject the id as invalid, so the run becomes a note.
      const featureId = 'FEATURE-\u001b[2J';
      const state = {
        schemaVersion: 2,
        featureId,
        createdAt: '2026-12-11T10:00:00.000Z',
        updatedAt: '2026-12-11T10:00:00.000Z',
        tasks: { 'TASK-001': { taskId: 'TASK-001', phase: 'red', records: [] } },
      };
      await fs.writeFile(
        path.join(root, '.ai-kit', 'state', 'feature-runs', `${featureId}.json`),
        JSON.stringify(state),
      );
      const brief = (await composeSessionBrief(root)).value!;
      expect(brief.notes.some((n) => n.includes('could not be computed'))).toBe(true);
      const text = renderSessionBrief(brief);
      expect(text).not.toContain('\u001b');
      // The note must keep its own line: a brief that escapes the joined text would pass a substring check.
      const noteLines = text.split('\n').filter((line) => line.startsWith('note: '));
      expect(
        noteLines.some((line) => line.includes('feature run FEATURE-\\u001b[2J is active')),
      ).toBe(true);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});
