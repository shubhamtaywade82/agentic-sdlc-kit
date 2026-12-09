import { describe, expect, it } from 'vitest';
import type { AcceptanceContract } from '@agentic-sdlc-kit/contracts';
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
    expect(verdict.violations.some((v) => v.kind === 'changed-assertion')).toBe(true);
    expect(verdict.violations).toContainEqual({
      kind: 'unapproved-contract-edit',
      path: 'test/export.test.ts',
    });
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
