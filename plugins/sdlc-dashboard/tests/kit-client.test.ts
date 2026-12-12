import { describe, expect, it } from 'vitest';
import { KIT_SNAPSHOT_ARGV, readDashboardSnapshot, type ProcessRunner } from '../src/services/kit-client';
import { snapshotFixture } from './fixtures';

const ok = (stdout: string) => async () => ({ exitCode: 0, stdout, stderr: '' });

describe('readDashboardSnapshot', () => {
  it('runs the kit snapshot as an argument array, never a shell string', async () => {
    const calls: Array<readonly string[]> = [];
    const run: ProcessRunner = async (argv) => {
      calls.push(argv);
      return { exitCode: 0, stdout: JSON.stringify(snapshotFixture()), stderr: '' };
    };
    await readDashboardSnapshot(run);
    expect(calls).toEqual([KIT_SNAPSHOT_ARGV]);
    expect([...KIT_SNAPSHOT_ARGV]).toEqual(['kit', 'dashboard', 'snapshot', '--json']);
  });

  it('parses a schema-valid document', async () => {
    const result = await readDashboardSnapshot(ok(JSON.stringify(snapshotFixture())));
    expect(result).toEqual({ ok: true, snapshot: snapshotFixture() });
  });

  it('reports a non-zero exit with the first stderr line', async () => {
    const run: ProcessRunner = async () => ({ exitCode: 2, stdout: '', stderr: '\nno repository\nmore' });
    const result = await readDashboardSnapshot(run);
    expect(result).toEqual({
      ok: false,
      message: 'kit dashboard snapshot exited 2: no repository',
    });
  });

  it('reports a missing kit binary as an error, not an empty snapshot', async () => {
    const run: ProcessRunner = async () => {
      throw new Error('spawn kit ENOENT');
    };
    const result = await readDashboardSnapshot(run);
    expect(result).toEqual({ ok: false, message: 'kit is not runnable: spawn kit ENOENT' });
  });

  it('rejects output that is not JSON', async () => {
    const result = await readDashboardSnapshot(ok('<html>proxy error</html>'));
    expect(result).toEqual({ ok: false, message: 'kit dashboard snapshot printed output that is not JSON' });
  });

  it('rejects a document from another schema version', async () => {
    const future = { ...snapshotFixture(), schemaVersion: 2 };
    const result = await readDashboardSnapshot(ok(JSON.stringify(future)));
    expect(result).toEqual({ ok: false, message: 'snapshot does not match schema v1 at schemaVersion' });
  });

  it('rejects a snapshot whose progress counts are not numbers, naming the field', async () => {
    const broken = JSON.parse(JSON.stringify(snapshotFixture()));
    broken.runs.items[0].tasks.counts.completed = 'four';
    const result = await readDashboardSnapshot(ok(JSON.stringify(broken)));
    expect(result).toEqual({
      ok: false,
      message: 'snapshot does not match schema v1 at runs.items[0].tasks.counts.completed',
    });
  });
});
