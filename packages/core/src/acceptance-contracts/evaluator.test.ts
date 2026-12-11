import { describe, expect, it } from 'vitest';
import type { AcceptanceContract, ContractViolation } from '@agentic-sdlc-kit/contracts';
import { evaluateContracts, type ContractSnapshotReader } from './evaluator.js';

const BASE_SHA = '1111111111111111111111111111111111111111';

function makeReader(opts: {
  hasCommit?: boolean;
  baseFiles?: Record<string, string>;
  workFiles?: Record<string, string>;
  extract?: Record<string, readonly string[]>;
}): ContractSnapshotReader {
  const baseFiles = opts.baseFiles ?? {};
  const workFiles = opts.workFiles ?? {};
  return {
    hasCommit: async () => opts.hasCommit ?? true,
    readAtCommit: async (_c, p) => baseFiles[p] ?? null,
    readWorktree: async (p) => workFiles[p] ?? null,
    extractCompatibilityValues: (subject) => opts.extract?.[subject] ?? [],
  };
}

const CONTRACT: AcceptanceContract = {
  schemaVersion: 1,
  ticket: 'TICKET-001',
  baseCommit: BASE_SHA,
  protectedTests: ['test/export.test.ts'],
  compatibility: [
    { id: 'export.fields', subject: 'config/export.json', expected: ['id', 'email'] },
  ],
};

describe('evaluateContracts (S1 protected acceptance contracts)', () => {
  it('passes when protected tests and compatibility facts match and an unrelated test is added', async () => {
    const content =
      'it("exports two fields", () => {\n  expect(cols).toEqual(["id", "email"]);\n});\n';
    const reader = makeReader({
      baseFiles: { 'test/export.test.ts': content },
      workFiles: {
        'test/export.test.ts': content,
        'test/new_feature.test.ts': 'it("works", () => { expect(1).toBe(1); });',
      },
      extract: { 'config/export.json': ['id', 'email'] },
    });

    const verdict = await evaluateContracts([CONTRACT], reader);
    expect(verdict.status).toBe('pass');
    expect(verdict.violations).toEqual([]);
  });

  it('fails with deleted-file when a protected test is removed', async () => {
    const reader = makeReader({
      baseFiles: { 'test/export.test.ts': 'it("a", () => { expect(1).toBe(1); });\n' },
      workFiles: {},
      extract: { 'config/export.json': ['id', 'email'] },
    });

    const verdict = await evaluateContracts([CONTRACT], reader);
    expect(verdict.status).toBe('fail');
    expect(verdict.violations).toContainEqual({
      kind: 'deleted-file',
      path: 'test/export.test.ts',
    });
  });

  it('fails with deleted-example when a previously verified test example disappears', async () => {
    const reader = makeReader({
      baseFiles: {
        'test/export.test.ts': 'it("exports exact fields", () => {\n  expect(1).toBe(1);\n});\n',
      },
      workFiles: {
        'test/export.test.ts': 'it("exports other fields", () => {\n  expect(1).toBe(1);\n});\n',
      },
      extract: { 'config/export.json': ['id', 'email'] },
    });

    const verdict = await evaluateContracts([CONTRACT], reader);
    expect(verdict.status).toBe('fail');
    expect(verdict.violations).toContainEqual({
      kind: 'deleted-example',
      path: 'test/export.test.ts',
      name: 'exports exact fields',
    });
  });

  it('flags changed-assertion and needs-approval when an assertion is weakened without approval', async () => {
    const reader = makeReader({
      baseFiles: {
        'test/export.test.ts': 'it("checks value", () => {\n  expect(x).toEqual(2);\n});\n',
      },
      workFiles: {
        'test/export.test.ts': 'it("checks value", () => {\n  expect(x).toBeDefined();\n});\n',
      },
      extract: { 'config/export.json': ['id', 'email'] },
    });

    const verdict = await evaluateContracts([CONTRACT], reader);
    expect(verdict.status).toBe('needs-approval');
    const changed = verdict.violations.filter(
      (v): v is Extract<ContractViolation, { kind: 'changed-assertion' }> =>
        v.kind === 'changed-assertion',
    );
    // In-place weakening: 'after' is the weakened text at the same line.
    expect(changed).toEqual([
      {
        kind: 'changed-assertion',
        path: 'test/export.test.ts',
        line: 2,
        before: 'expect(x).toEqual(2);',
        after: 'expect(x).toBeDefined();',
      },
    ]);
    expect(verdict.violations).toContainEqual({
      kind: 'unapproved-contract-edit',
      path: 'test/export.test.ts',
    });
  });

  it('reports what occupies the base line after a deletion shifts the file (never a positional neighbor)', async () => {
    // Base holds two assertions; the work deletes the first it-block
    // entirely, so the surviving second block moves up — line 2 now holds
    // the second assertion, and 'after' says exactly that: what line 2
    // holds NOW. (Index alignment reported the same string here only by
    // coincidence of deletion; the pinned semantics is line-occupancy.)
    const base =
      'it("first", () => {\n  expect(a).toEqual(1);\n});\n' +
      'it("second", () => {\n  expect(b).toEqual(2);\n});\n';
    const work = 'it("second", () => {\n  expect(b).toEqual(2);\n});\n';
    const reader = makeReader({
      baseFiles: { 'test/export.test.ts': base },
      workFiles: { 'test/export.test.ts': work },
      extract: { 'config/export.json': ['id', 'email'] },
    });

    const verdict = await evaluateContracts([CONTRACT], reader);
    const changed = verdict.violations.filter(
      (v): v is Extract<ContractViolation, { kind: 'changed-assertion' }> =>
        v.kind === 'changed-assertion',
    );
    expect(changed).toEqual([
      {
        kind: 'changed-assertion',
        path: 'test/export.test.ts',
        line: 2,
        before: 'expect(a).toEqual(1);',
        after: 'expect(b).toEqual(2);',
      },
    ]);
    expect(verdict.violations).toContainEqual({
      kind: 'deleted-example',
      path: 'test/export.test.ts',
      name: 'first',
    });
  });

  it('never claims a later assertion as the replacement when an assertion is deleted and another weakened (index-alignment lie)', async () => {
    // Base holds two assertions; the work blanks the first (a comment
    // line keeps the second block at the same line) and weakens the
    // second in place. Index alignment reported the weakened second as
    // the FIRST's replacement (workAssertions[0]) and '' for the second
    // — both lies. Line alignment reports the truth for each line.
    const base =
      'it("first", () => {\n  expect(a).toEqual(1);\n});\n' +
      'it("second", () => {\n  expect(b).toEqual(2);\n});\n';
    const work =
      'it("first", () => {\n  // gone\n});\n' +
      'it("second", () => {\n  expect(b).toBeDefined();\n});\n';
    const reader = makeReader({
      baseFiles: { 'test/export.test.ts': base },
      workFiles: { 'test/export.test.ts': work },
      extract: { 'config/export.json': ['id', 'email'] },
    });

    const verdict = await evaluateContracts([CONTRACT], reader);
    const changed = verdict.violations.filter(
      (v): v is Extract<ContractViolation, { kind: 'changed-assertion' }> =>
        v.kind === 'changed-assertion',
    );
    // Line 2 holds no assertion now; line 5 holds the weakened text —
    // each 'after' says only what its own base line holds now.
    expect(changed).toEqual([
      {
        kind: 'changed-assertion',
        path: 'test/export.test.ts',
        line: 2,
        before: 'expect(a).toEqual(1);',
        after: '',
      },
      {
        kind: 'changed-assertion',
        path: 'test/export.test.ts',
        line: 5,
        before: 'expect(b).toEqual(2);',
        after: 'expect(b).toBeDefined();',
      },
    ]);
  });

  it('fails with compatibility-changed when an expected contract field changes', async () => {
    const content =
      'it("exports two fields", () => {\n  expect(cols).toEqual(["id", "email"]);\n});\n';
    const reader = makeReader({
      baseFiles: { 'test/export.test.ts': content },
      workFiles: { 'test/export.test.ts': content },
      extract: { 'config/export.json': ['id', 'email', 'winner_count'] },
    });

    const verdict = await evaluateContracts([CONTRACT], reader);
    expect(verdict.status).toBe('fail');
    expect(verdict.violations).toContainEqual({
      kind: 'compatibility-changed',
      factId: 'export.fields',
      missing: [],
      added: ['winner_count'],
    });
  });

  it('returns infra_error when baseCommit is missing (e.g. shallow clone)', async () => {
    const reader = makeReader({ hasCommit: false });
    const verdict = await evaluateContracts([CONTRACT], reader);
    expect(verdict.status).toBe('infra_error');
    expect(verdict.violations).toContainEqual({
      kind: 'missing-base-commit',
      ticket: 'TICKET-001',
      baseCommit: BASE_SHA,
    });
  });

  it('passes when an assertion change is explicitly approved and skips new files absent at baseCommit', async () => {
    const verdict = await evaluateContracts(
      [{ ...CONTRACT, protectedTests: ['test/export.test.ts', 'test/brand_new.test.ts'] }],
      makeReader({
        baseFiles: {
          'test/export.test.ts': 'it("checks value", () => {\n  expect(x).toEqual(2);\n});\n',
        },
        workFiles: {
          'test/export.test.ts': 'it("checks value", () => {\n  expect(x).toEqual(3);\n});\n',
          'test/brand_new.test.ts': 'it("new", () => { expect(1).toBe(1); });\n',
        },
        extract: { 'config/export.json': ['id', 'email'] },
      }),
      { approvedPaths: new Set(['test/export.test.ts']) },
    );
    expect(verdict.status).toBe('pass');
    expect(verdict.violations).toEqual([]);
  });
});
