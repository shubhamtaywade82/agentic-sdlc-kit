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

  it('parses a schema-valid v2 document', async () => {
    const result = await readDashboardSnapshot(ok(JSON.stringify(snapshotFixture())));
    expect(result).toEqual({ ok: true, snapshot: snapshotFixture() });
  });

  it('reports a non-zero exit with the first stderr line', async () => {
    const run: ProcessRunner = async () => ({ exitCode: 2, stdout: '', stderr: '\nno repository\nmore' });
    expect(await readDashboardSnapshot(run)).toEqual({ ok: false, message: 'kit dashboard snapshot exited 2: no repository' });
  });

  it('says so when a non-zero exit prints nothing on stderr', async () => {
    const run: ProcessRunner = async () => ({ exitCode: 3, stdout: '', stderr: '   \n' });
    expect(await readDashboardSnapshot(run)).toEqual({ ok: false, message: 'kit dashboard snapshot exited 3: no error output' });
  });

  it('reports a missing kit binary as an error, not an empty snapshot', async () => {
    const run: ProcessRunner = async () => {
      throw new Error('spawn kit ENOENT');
    };
    expect(await readDashboardSnapshot(run)).toEqual({ ok: false, message: 'kit is not runnable: spawn kit ENOENT' });
  });

  it('rejects output that is not JSON', async () => {
    const result = await readDashboardSnapshot(ok('<html>proxy error</html>'));
    expect(result).toEqual({ ok: false, message: 'kit dashboard snapshot printed output that is not JSON' });
  });

  it('refuses a v1 document by name, because the pane needs the run and review sections', async () => {
    const v1 = { ...snapshotFixture(), schemaVersion: 1 };
    const result = await readDashboardSnapshot(ok(JSON.stringify(v1)));
    expect(result).toEqual({ ok: false, message: 'snapshot is schema v1; this pane reads v2: update the kit' });
  });

  it('refuses an unknown future schema version at the schemaVersion field', async () => {
    const future = { ...snapshotFixture(), schemaVersion: 3 };
    const result = await readDashboardSnapshot(ok(JSON.stringify(future)));
    expect(result).toEqual({ ok: false, message: 'snapshot does not match schema v2 at schemaVersion' });
  });

  it('refuses a v2 document without the reviews section', async () => {
    const { reviews: _omitted, ...noReviews } = snapshotFixture();
    const result = await readDashboardSnapshot(ok(JSON.stringify(noReviews)));
    expect(result).toEqual({ ok: false, message: 'snapshot does not match schema v2 at reviews' });
  });

  it('rejects a snapshot whose progress counts are not numbers, naming the field', async () => {
    const broken = JSON.parse(JSON.stringify(snapshotFixture()));
    broken.runs.items[0].tasks.counts.completed = 'four';
    const result = await readDashboardSnapshot(ok(JSON.stringify(broken)));
    expect(result).toEqual({ ok: false, message: 'snapshot does not match schema v2 at runs.items[0].tasks.counts.completed' });
  });
});
