// packages/core/src/planning/import-tasks.test.ts
import { describe, expect, it } from 'vitest';
import { convertTasksMarkdown } from './import-tasks.js';
import { validatePlan } from './validator.js';

const VERIFY = ['pnpm', 'test'];

const SPEC_KIT = `# Tasks: Photo albums

## Phase 1: Setup
- [ ] T001 Create project structure per implementation plan
- [ ] T002 [P] Configure linting in .eslintrc.json

## Phase 2: User Story 1
- [ ] T003 [P] [US1] Create Album model in src/models/album.py
- [x] T004 [US1] Already finished work in src/done.py
- [ ] T005 [US1] Implement album service in src/services/album_service.py and src/services/index.py
`;

describe('convertTasksMarkdown', () => {
  it('turns unchecked task lines into valid plan tasks that all share the given verification', () => {
    const r = convertTasksMarkdown(SPEC_KIT, { id: 'FEATURE-007', verify: VERIFY });
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.plan.featureId).toBe('FEATURE-007');
    expect(r.value.plan.tasks.map((t) => t.id)).toEqual([
      'TASK-001',
      'TASK-002',
      'TASK-003',
      'TASK-004',
    ]);
    expect(r.value.plan.tasks[0]!.description).toBe(
      'Create project structure per implementation plan',
    );
    expect(r.value.plan.tasks[0]!.verification).toEqual({
      command: VERIFY,
      expectedStatus: 'passed',
    });
    expect(validatePlan(r.value.plan).ok).toBe(true);
  });

  it('strips [P] and [USn] markers and reports checked tasks as skipped', () => {
    const r = convertTasksMarkdown(SPEC_KIT, { id: 'FEATURE-007', verify: VERIFY });
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.plan.tasks[2]!.description).toBe('Create Album model in src/models/album.py');
    expect(r.value.skippedDone).toBe(1);
  });

  it('collects every file path named in a task as a likely file', () => {
    const r = convertTasksMarkdown(SPEC_KIT, { id: 'FEATURE-007', verify: VERIFY });
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.plan.tasks[1]!.likelyFiles).toEqual(['.eslintrc.json']);
    expect(r.value.plan.tasks[3]!.likelyFiles).toEqual([
      'src/services/album_service.py',
      'src/services/index.py',
    ]);
  });

  it('makes a sequential task depend on the one before it and a [P] task on the last sequential one', () => {
    const r = convertTasksMarkdown(SPEC_KIT, { id: 'FEATURE-007', verify: VERIFY });
    if (!r.ok) throw new Error(r.error.message);
    const deps = r.value.plan.tasks.map((t) => t.dependencies);
    expect(deps).toEqual([[], ['TASK-001'], ['TASK-001'], ['TASK-001', 'TASK-002', 'TASK-003']]);
    expect(r.value.plan.edges.every((e) => e.reason.length > 0)).toBe(true);
  });

  it('does not add an edge to every earlier task in a plain sequence', () => {
    const md = '- [ ] T001 First\n- [ ] T002 Second\n- [ ] T003 Third\n';
    const r = convertTasksMarkdown(md, { id: 'FEATURE-003', verify: VERIFY });
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.plan.tasks.map((t) => t.dependencies)).toEqual([[], ['TASK-001'], ['TASK-002']]);
  });

  it('reads OpenSpec numbered tasks', () => {
    const md =
      '## 1. Implementation\n- [ ] 1.1 Add theme toggle in src/ui/toggle.ts\n- [ ] 1.2 Persist the choice\n';
    const r = convertTasksMarkdown(md, { id: 'FEATURE-002', verify: VERIFY });
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.plan.tasks.map((t) => t.description)).toEqual([
      'Add theme toggle in src/ui/toggle.ts',
      'Persist the choice',
    ]);
  });

  it('rejects a bad feature id, an empty verification and a file with no open tasks', () => {
    expect(convertTasksMarkdown(SPEC_KIT, { id: 'oops', verify: VERIFY }).ok).toBe(false);
    expect(convertTasksMarkdown(SPEC_KIT, { id: 'FEATURE-007', verify: [] }).ok).toBe(false);
    expect(convertTasksMarkdown('# nothing here\n', { id: 'FEATURE-007', verify: VERIFY }).ok).toBe(
      false,
    );
  });

  it('accepts CRLF line endings', () => {
    const r = convertTasksMarkdown(SPEC_KIT.replace(/\n/g, '\r\n'), {
      id: 'FEATURE-007',
      verify: VERIFY,
    });
    expect(r.ok).toBe(true);
  });
});
