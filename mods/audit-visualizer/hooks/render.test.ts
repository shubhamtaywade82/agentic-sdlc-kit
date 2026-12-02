// mods/audit-visualizer/hooks/render.test.ts
// Runs under `claude plugin test`, the engine's runner, so it imports nothing but the engine's testing helpers.
import { expect, test } from 'claude-code/testing';
import { bar, fetchStatus, headline, renderStatus } from './render';

const status = {
  schemaVersion: 1 as const,
  reports: [],
  latest: {
    spec: {
      kind: 'spec' as const,
      date: '2026-12-01',
      file: 'spec-review-2026-12-01.md',
      findings: { critical: 1, high: 2, medium: 4, low: 3, unknown: 0, total: 10 },
    },
    tokens: null,
  },
};

const ok = (stdout: string) => async () => ({ exitCode: 0, stdout, stderr: '' });

test('a bar is empty for zero and scales to the largest count', async () => {
  expect(bar(0, 5)).toEqual('');
  expect(bar(5, 5).length).toEqual(20);
  expect(bar(1, 100).length).toEqual(1);
});

test('the command text prints one block per audit with a bar per severity', async () => {
  const text = renderStatus(status);
  expect(
    text.includes('Specification audit: 2026-12-01  (spec-review-2026-12-01.md, 10 findings)'),
  ).toEqual(true);
  expect(text.includes('Token audit: not run yet')).toEqual(true);
});

test('the status line is one line with the counts, and names the audit not run', async () => {
  expect(headline(status)).toEqual('audit: spec 2026-12-01 1C 2H 4M 3L · tokens not run');
});

test('the status line counts findings whose severity could not be read, so they do not read as clean', async () => {
  const unreadable = {
    ...status,
    latest: {
      spec: {
        ...status.latest.spec,
        findings: { critical: 0, high: 0, medium: 0, low: 0, unknown: 3, total: 3 },
      },
      tokens: null,
    },
  };
  expect(headline(unreadable)).toEqual('audit: spec 2026-12-01 0C 0H 0M 0L 3? · tokens not run');
});

test('the status is read with kit audit status --json in the session directory', async () => {
  const calls: Array<{ argv: string[]; cwd: string; timeoutMs?: number }> = [];
  await fetchStatus(async (argv, init) => {
    calls.push({ argv: [...argv], cwd: init.cwd, timeoutMs: init.timeoutMs });
    return { exitCode: 0, stdout: JSON.stringify(status), stderr: '' };
  }, '/repo');
  expect(calls).toEqual([
    { argv: ['kit', 'audit', 'status', '--json'], cwd: '/repo', timeoutMs: 3000 },
  ]);
});

test('a status that parses comes back whole', async () => {
  expect(await fetchStatus(ok(JSON.stringify(status)), '/repo')).toEqual(status);
});

test('a failure says why, instead of drawing an empty panel', async () => {
  const failed = await fetchStatus(
    async () => ({ exitCode: 1, stdout: '', stderr: 'kit: not found\n' }),
    '/repo',
  );
  expect(failed).toEqual('kit audit exited 1: kit: not found');
  expect(await fetchStatus(ok('not json'), '/repo')).toEqual('kit audit printed no status JSON');
});

test('a report with null or non-numeric counts is refused, not drawn', async () => {
  const nullCounts = {
    ...status,
    latest: { spec: { ...status.latest.spec, findings: null }, tokens: null },
  };
  expect(await fetchStatus(ok(JSON.stringify(nullCounts)), '/repo')).toEqual(
    'kit audit printed an unexpected status schema',
  );
  const textCount = {
    ...status,
    latest: {
      spec: { ...status.latest.spec, findings: { ...status.latest.spec.findings, high: '2' } },
      tokens: null,
    },
  };
  expect(await fetchStatus(ok(JSON.stringify(textCount)), '/repo')).toEqual(
    'kit audit printed an unexpected status schema',
  );
});

test('a kit that never answers is abandoned at the bound, so session start cannot hang on it', async () => {
  const hung = () => new Promise<never>(() => {});
  const t0 = Date.now();
  expect(await fetchStatus(hung, '/repo', 50)).toEqual('kit audit did not answer within 0.05s');
  expect(Date.now() - t0).toBeLessThan(2000);
});

test('a status from a different kit schema is refused with a line, not drawn', async () => {
  const other = { ...status, schemaVersion: 2 };
  expect(await fetchStatus(ok(JSON.stringify(other)), '/repo')).toEqual(
    'kit audit printed an unexpected status schema',
  );
  expect(
    await fetchStatus(
      ok(JSON.stringify({ schemaVersion: 1, reports: [], latest: { spec: {} } })),
      '/repo',
    ),
  ).toEqual('kit audit printed an unexpected status schema');
});
