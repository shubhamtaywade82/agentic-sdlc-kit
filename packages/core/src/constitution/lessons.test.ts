import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { constitutionLessons, MAX_TASK_LESSONS } from './lessons.js';
import { RULES_DIR_RELATIVE } from './rule-loader.js';

const ruleFor = (id: string): string => `schemaVersion: 1
id: ${id}
title: t
statement: "Statement for ${id}."
rationale: r
scope:
  paths:
    - "app/services/**/*.rb"
status: active
mode: advisory
check:
  kind: guidance-only
source: human
confidence: 1
owner: engineering
`;

let root: string;
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'kit-lessons-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('constitutionLessons', () => {
  it('returns no lessons when there is no constitution', async () => {
    expect(await constitutionLessons(root, ['app/services/a.rb'])).toEqual({ ok: true, value: [] });
  });

  it('returns no lessons for a task with no planned files', async () => {
    expect(await constitutionLessons(root, [])).toEqual({ ok: true, value: [] });
  });

  it('returns advisory lessons for rules that apply to the planned files', async () => {
    const dir = path.join(root, RULES_DIR_RELATIVE);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'RAILS-SERVICE-001.yml'), ruleFor('RAILS-SERVICE-001'));
    await writeFile(path.join(dir, 'RAILS-OTHER-001.yml'), ruleFor('RAILS-OTHER-001').replace('app/services', 'lib'));
    const res = await constitutionLessons(root, ['app/services/a.rb']);
    expect(res).toEqual({
      ok: true,
      value: [{ lessonId: 'RAILS-SERVICE-001', summary: 'Statement for RAILS-SERVICE-001.', advisory: true }],
    });
  });

  it('fails rather than hiding an invalid constitution', async () => {
    const dir = path.join(root, RULES_DIR_RELATIVE);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'broken.yml'), 'id: nope');
    expect((await constitutionLessons(root, ['app/services/a.rb'])).ok).toBe(false);
  });

  it('bounds the number of lessons per task', async () => {
    const dir = path.join(root, RULES_DIR_RELATIVE);
    await mkdir(dir, { recursive: true });
    const n = MAX_TASK_LESSONS + 3;
    for (let i = 1; i <= n; i += 1) {
      const id = `RAILS-SERVICE-${String(i).padStart(3, '0')}`;
      await writeFile(path.join(dir, `${id}.yml`), ruleFor(id));
    }
    const res = await constitutionLessons(root, ['app/services/a.rb']);
    expect(res.ok && res.value.length).toBe(MAX_TASK_LESSONS);
  });
});
