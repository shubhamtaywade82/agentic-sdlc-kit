// packages/core/src/elicitation/clarification.test.ts
//
// The clarification gate (Discovery & Clarification): a feature with an
// elicitation record is held until every blocking question that applies to
// the project's stacks has a user answer. Fail closed everywhere the gate
// cannot establish its answer.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  clarificationStatus,
  elicitationRecordPath,
  exemptionPath,
  loadElicitationRecord,
  readQuestionStacks,
} from './clarification.js';
import { startFeatureRun } from '../workflows/feature-workflow.js';

const FEATURE = 'FEATURE-001';

function exemptionPathFor(root: string): string {
  return exemptionPath(root, FEATURE);
}

async function writeExemption(root: string, reason: string): Promise<void> {
  const file = exemptionPath(root, FEATURE);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(
    file,
    JSON.stringify({ schemaVersion: 1, featureId: FEATURE, reason, exemptedBy: 'human', exemptedAt: '2026-12-12T00:00:00.000Z' }),
  );
}

const GENERIC_BLOCKING = ['users', 'done', 'data-sensitivity', 'auth-change', 'production-impact', 'rollback'];

function profileYaml(stack: string): string {
  return [
    'schemaVersion: 1',
    'name: fixture',
    'kind: library',
    'stack:',
    `  - ${stack}`,
    'commands:',
    '  test:',
    "    - ['pnpm', 'test']",
    'release:',
    '  channel: npm',
    '',
  ].join('\n');
}

async function writeProfile(root: string, stack: string): Promise<void> {
  await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
  await fs.writeFile(path.join(root, '.ai-kit', 'project.yml'), profileYaml(stack));
}

async function writeRecord(
  root: string,
  answers: ReadonlyArray<{ questionId: string; source?: 'user' | 'assumption' }>,
  featureId = FEATURE,
): Promise<void> {
  const file = elicitationRecordPath(root, FEATURE);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(
    file,
    JSON.stringify({
      schemaVersion: 1,
      featureId,
      answers: answers.map((a) => ({
        questionId: a.questionId,
        value: 'answered',
        source: a.source ?? 'user',
        answeredAt: '2026-12-12T00:00:00.000Z',
      })),
    }),
  );
}

describe('clarification gate', () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-clarify-'));
  });
  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('gates a new feature that has no elicitation record, and holds it on every blocking question', async () => {
    await writeProfile(root, 'ruby-rails');
    const res = await clarificationStatus(root, FEATURE);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.enforced).toBe(true);
    expect(res.value.blocked).toBe(true);
    expect(res.value.phase).toBe('awaiting-proposal');
    expect(res.value.missing).toEqual([]);
  });

  it('fails closed on a feature with no record and no profile, since no stack can be matched', async () => {
    const res = await clarificationStatus(root, FEATURE);
    expect(res.ok).toBe(false);
  });

  it('does not gate a feature a human exempted, and records the reason', async () => {
    await writeExemption(root, 'predates the clarification gate');
    const res = await clarificationStatus(root, FEATURE);
    expect(res).toEqual({ ok: true, value: { enforced: false, blocked: false, missing: [] } });
  });

  it('fails closed on an exemption it cannot read or that names another feature', async () => {
    const file = exemptionPathFor(root);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '{ "schemaVersion": 1, "featureId": "FEATURE-999", "reason": "x", "exemptedBy": "human" }');
    expect((await clarificationStatus(root, FEATURE)).ok).toBe(false);
    await fs.writeFile(file, '{ corrupt');
    expect((await clarificationStatus(root, FEATURE)).ok).toBe(false);
  });

  it('refuses an exemption not recorded by a human', async () => {
    const file = exemptionPathFor(root);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify({ schemaVersion: 1, featureId: FEATURE, reason: 'agent says so', exemptedBy: 'agent' }));
    expect((await clarificationStatus(root, FEATURE)).ok).toBe(false);
  });

  it('blocks while an applicable blocking question is unanswered, and names exactly those questions', async () => {
    await writeProfile(root, 'ruby-rails');
    // ruby-rails applies: the six generic blocking questions, schema-change and rails-surface.
    await writeRecord(root, GENERIC_BLOCKING.filter((id) => id !== 'rollback').map((questionId) => ({ questionId })));
    const res = await clarificationStatus(root, FEATURE);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.enforced).toBe(true);
    expect(res.value.blocked).toBe(true);
    expect(res.value.missing.map((q) => q.id)).toEqual(['rollback', 'schema-change', 'rails-surface']);
  });

  it('lets an assumption clear only users, done and rollback, even when a record was edited by hand', async () => {
    await writeProfile(root, 'go');
    await writeRecord(root, GENERIC_BLOCKING.map((questionId) => ({ questionId, source: 'assumption' as const })));
    const res = await clarificationStatus(root, FEATURE);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.blocked).toBe(true);
      expect(res.value.missing.map((q) => q.id)).toEqual(['data-sensitivity', 'auth-change', 'production-impact']);
    }
  });

  it('opens once every applicable blocking question has a user answer', async () => {
    await writeProfile(root, 'ruby-rails');
    await writeRecord(root, [...GENERIC_BLOCKING, 'schema-change', 'rails-surface'].map((questionId) => ({ questionId })));
    const res = await clarificationStatus(root, FEATURE);
    expect(res).toEqual({ ok: true, value: { enforced: true, blocked: false, missing: [], phase: 'open' } });
  });

  it('scopes stack questions to the profile: a go project is not held by ruby-only questions', async () => {
    await writeProfile(root, 'go');
    await writeRecord(root, GENERIC_BLOCKING.map((questionId) => ({ questionId })));
    const res = await clarificationStatus(root, FEATURE);
    expect(res.ok && res.value.blocked).toBe(false);
  });

  it('ignores a profile stack the question bank does not know, rather than failing', async () => {
    await writeProfile(root, 'rust');
    await writeRecord(root, GENERIC_BLOCKING.map((questionId) => ({ questionId })));
    const res = await clarificationStatus(root, FEATURE);
    expect(res.ok && res.value.blocked).toBe(false);
  });

  it('fails closed on an unparseable record', async () => {
    await writeProfile(root, 'ruby-rails');
    const file = elicitationRecordPath(root, FEATURE);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '{not json');
    const res = await clarificationStatus(root, FEATURE);
    expect(res.ok).toBe(false);
  });

  it('fails closed on a record that belongs to another feature', async () => {
    await writeProfile(root, 'go');
    await writeRecord(root, GENERIC_BLOCKING.map((questionId) => ({ questionId })), 'FEATURE-999');
    const res = await clarificationStatus(root, FEATURE);
    expect(res.ok).toBe(false);
  });

  it('fails closed when a gated feature has no profile to say which stacks apply', async () => {
    await writeRecord(root, GENERIC_BLOCKING.map((questionId) => ({ questionId })));
    const res = await clarificationStatus(root, FEATURE);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toMatch(/project\.yml/);
  });

  it('fails closed without throwing when the profile has no stack field, since the schema requires one', async () => {
    const noStack = profileYaml('ruby-rails').replace(/stack:\n {2}- ruby-rails\n/, '');
    expect(noStack).not.toMatch(/stack:/);
    await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
    await fs.writeFile(path.join(root, '.ai-kit', 'project.yml'), noStack);
    const status = await clarificationStatus(root, FEATURE);
    expect(status.ok).toBe(false);
    if (!status.ok) expect(status.error.code).toBe('PROFILE_INVALID');
    const stacks = await readQuestionStacks(root);
    expect(stacks.ok).toBe(false);
    if (!stacks.ok) expect(stacks.error.code).toBe('PROFILE_INVALID');
  });

  it('refuses feature start while blocked, before it reads the plan', async () => {
    await writeProfile(root, 'ruby-rails');
    await writeRecord(root, [{ questionId: 'users' }]);
    const started = await startFeatureRun({ projectRoot: root, featureId: FEATURE });
    expect(started.ok).toBe(false);
    if (!started.ok) expect(started.error.message).toMatch(/Clarification gate refused start for FEATURE-001/);
  });
});

describe('KIT-029 loadElicitationRecord', () => {
  let root: string;
  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-elicit-load-'));
  });
  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('an absent record is an empty record for the feature', async () => {
    const r = await loadElicitationRecord(root, FEATURE);
    expect(r).toEqual({ ok: true, value: { schemaVersion: 1, featureId: FEATURE, answers: [] } });
  });

  it('a valid record loads as written', async () => {
    await writeRecord(root, [{ questionId: 'users' }]);
    const r = await loadElicitationRecord(root, FEATURE);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.answers.map((a) => a.questionId)).toEqual(['users']);
  });

  it('a corrupt record is an error, never an empty record', async () => {
    const file = elicitationRecordPath(root, FEATURE);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '{ "schemaVersion": 1, "featureId": "FEATURE-001", "answers": [');
    const r = await loadElicitationRecord(root, FEATURE);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toContain('not valid JSON');
  });

  it("another feature's record is refused", async () => {
    await writeRecord(root, [{ questionId: 'users' }], 'FEATURE-999');
    expect((await loadElicitationRecord(root, FEATURE)).ok).toBe(false);
  });
});

describe('elicitationRecordPath safety', () => {
  it('should refuse a feature id that escapes the state directory', () => {
    for (const id of ['../x', 'a/b', 'a\\b', '..', '.', 'x\0y']) {
      expect(() => elicitationRecordPath('/repo', id)).toThrow(/Invalid feature id/);
    }
  });

  it('should accept the feature ids that work today', () => {
    for (const id of ['FEAT-1', 'BUG-001', 'feat.2', 'my feature']) {
      expect(elicitationRecordPath('/repo', id)).toBe(
        path.join('/repo', 'docs', 'specifications', 'features', id, 'ELICITATION.json'),
      );
    }
  });
});
