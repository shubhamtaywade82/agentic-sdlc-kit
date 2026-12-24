// packages/core/src/verification/stop-gate-baseline.test.ts
//
// ADR-0052: failures already present on the tree a session started from are
// the developer's starting point, not the agent's unfinished work. The Stop
// hook reports them without blocking (stopGate.preexisting: advise, the
// default); a failing category the session added still blocks; with no
// baseline, or with preexisting: block, the gate behaves as before.
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ProjectProfile } from '@agentic-sdlc-kit/contracts';
import {
  readStopGateBaseline,
  recordStopGateSessionStart,
  runStopGate,
  stopGateBaselinePath,
} from './stop-gate.js';

const run = promisify(execFile);
const SID = 'session-a';
let root = '';
let env: NodeJS.ProcessEnv = {};

/** test fails until .test-ok exists; lint fails until .lint-ok exists. */
function profile(stopGate: Record<string, unknown> = {}): ProjectProfile {
  const gate = (marker: string) => [
    'node',
    '-e',
    `process.exit(require("fs").existsSync("${marker}")?0:1)`,
  ];
  return {
    schemaVersion: 1,
    name: 'baseline-test',
    stack: ['node'],
    commands: { test: [gate('.test-ok')], lint: [gate('.lint-ok')] },
    stopGate,
  } as unknown as ProjectProfile;
}

async function touch(name: string): Promise<void> {
  await fs.writeFile(path.join(root, name), `${Math.random()}\n`);
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-stop-baseline-'));
  env = { ...process.env, KIT_STATE_DIR: path.join(root, 'kit-state') };
  await run('git', ['init', '-q'], { cwd: root });
  await run('git', ['config', 'user.email', 'test@example.com'], { cwd: root });
  await run('git', ['config', 'user.name', 'Test'], { cwd: root });
  await fs.writeFile(path.join(root, 'a.txt'), 'seed\n');
  await fs.writeFile(path.join(root, '.lint-ok'), '');
  await run('git', ['add', '.'], { cwd: root });
  await run('git', ['commit', '-q', '-m', 'seed'], { cwd: root });
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('stop-gate session baseline (ADR-0052)', () => {
  it('an unchanged session tree never blocks, and the stop learns what already failed', async () => {
    await recordStopGateSessionStart(profile(), root, { env, sessionId: SID });
    const res = await runStopGate(profile(), root, { env, sessionId: SID });
    expect(res.ok && res.value.verdict).toBe('preexisting');
    expect(res.ok && res.value.feedback).toMatch(/already failed .* the stop stands/);
    expect((await readStopGateBaseline(root, env, SID))?.failing).toEqual(['test']);
  });

  it('a failure that was already there does not block after the agent edits', async () => {
    await recordStopGateSessionStart(profile(), root, { env, sessionId: SID });
    await runStopGate(profile(), root, { env, sessionId: SID });
    await touch('docs.md');
    const res = await runStopGate(profile(), root, { env, sessionId: SID });
    expect(res.ok && res.value.verdict).toBe('preexisting');
  });

  it('a failing category the session added still blocks', async () => {
    await recordStopGateSessionStart(profile(), root, { env, sessionId: SID });
    await runStopGate(profile(), root, { env, sessionId: SID });
    await fs.rm(path.join(root, '.lint-ok'));
    const res = await runStopGate(profile(), root, { env, sessionId: SID });
    expect(res.ok && res.value.verdict).toBe('failed');
  });

  it('stopGate.baseline checks knows the starting point before any stop', async () => {
    const p = profile({ baseline: 'checks' });
    const start = await recordStopGateSessionStart(p, root, {
      env,
      sessionId: SID,
      runChecks: true,
    });
    expect(start.ok && start.value?.failing).toEqual(['test']);
    await touch('src.ts');
    const res = await runStopGate(p, root, { env, sessionId: SID });
    expect(res.ok && res.value.verdict).toBe('preexisting');
  });

  it('without a baseline the gate blocks as before', async () => {
    const res = await runStopGate(profile(), root, { env, sessionId: SID });
    expect(res.ok && res.value.verdict).toBe('failed');
  });

  it('an unknown failing set after an edit blocks (the stricter direction)', async () => {
    await recordStopGateSessionStart(profile(), root, { env, sessionId: SID });
    await touch('src.ts');
    const res = await runStopGate(profile(), root, { env, sessionId: SID });
    expect(res.ok && res.value.verdict).toBe('failed');
  });

  it('stopGate.preexisting block keeps the pre-baseline behaviour', async () => {
    const p = profile({ preexisting: 'block' });
    await recordStopGateSessionStart(p, root, { env, sessionId: SID });
    const res = await runStopGate(p, root, { env, sessionId: SID });
    expect(res.ok && res.value.verdict).toBe('failed');
  });

  it('a corrupt baseline counts as none', async () => {
    const file = stopGateBaselinePath(root, env, SID);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '{not json');
    expect(await readStopGateBaseline(root, env, SID)).toBeNull();
    const res = await runStopGate(profile(), root, { env, sessionId: SID });
    expect(res.ok && res.value.verdict).toBe('failed');
  });

  it('records nothing outside git (no baseline, the stricter direction)', async () => {
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-stop-nogit-'));
    try {
      const res = await recordStopGateSessionStart(profile(), outside, { env, sessionId: SID });
      expect(res.ok && res.value).toBeNull();
    } finally {
      await fs.rm(outside, { recursive: true, force: true });
    }
  });
});

/** test passes only while each of these files, when present, starts with "ok". */
const CONTENT_FILES = ['src.txt', 'newdir/x.txt', 'nested/x.txt'];
function contentProfile(stopGate: Record<string, unknown> = {}): ProjectProfile {
  const script = `const fs=require("fs");process.exit(${JSON.stringify(CONTENT_FILES)}.some(f=>fs.existsSync(f)&&!fs.readFileSync(f,"utf8").startsWith("ok"))?1:0)`;
  return { ...profile(stopGate), commands: { test: [['node', '-e', script]] } } as ProjectProfile;
}

async function write(rel: string, text: string): Promise<void> {
  await fs.mkdir(path.dirname(path.join(root, rel)), { recursive: true });
  await fs.writeFile(path.join(root, rel), text);
}

async function commit(rel: string, text: string): Promise<void> {
  await write(rel, text);
  await run('git', ['add', rel], { cwd: root });
  await run('git', ['commit', '-q', '-m', rel], { cwd: root });
}

async function begin(p: ProjectProfile, sessionId = SID): Promise<void> {
  await recordStopGateSessionStart(p, root, {
    env,
    sessionId,
    runChecks: p.stopGate?.baseline === 'checks',
  });
}

async function verdict(p: ProjectProfile, sessionId: string | undefined = SID): Promise<unknown> {
  const res = await runStopGate(p, root, { env, ...(sessionId ? { sessionId } : {}) });
  return res.ok ? res.value.verdict : res.error;
}

describe('stop-gate fingerprint reads file content', () => {
  it('blocks when an already-modified file is edited and broken', async () => {
    await commit('src.txt', 'ok\n');
    await write('src.txt', 'ok developer-wip\n');
    await begin(contentProfile());
    await write('src.txt', 'broken\n');
    expect(await verdict(contentProfile())).toBe('failed');
  });

  it('blocks when a file inside an untracked directory is broken', async () => {
    await write('newdir/x.txt', 'ok\n');
    await begin(contentProfile());
    await write('newdir/x.txt', 'broken\n');
    expect(await verdict(contentProfile())).toBe('failed');
  });

  it('blocks when a file inside a nested repository is broken', async () => {
    await write('nested/x.txt', 'ok\n');
    for (const args of [
      ['init', '-q'],
      ['add', '.'],
      ['-c', 'user.email=t@e.com', '-c', 'user.name=T', 'commit', '-q', '-m', 'n'],
    ]) {
      await run('git', args, { cwd: path.join(root, 'nested') });
    }
    await write('nested/x.txt', 'ok developer-wip\n');
    await begin(contentProfile());
    await write('nested/x.txt', 'broken\n');
    expect(await verdict(contentProfile())).toBe('failed');
  });

  it('sees content when the project root is a subdirectory of the repository', async () => {
    const project = path.join(root, 'pkg');
    await write('pkg/src.txt', 'ok developer-wip\n');
    env = { ...process.env, KIT_STATE_DIR: path.join(project, 'kit-state') };
    const p = contentProfile();
    await recordStopGateSessionStart(p, project, { env, sessionId: SID });
    const stop = () => runStopGate(p, project, { env, sessionId: SID });
    const first = await stop();
    const second = await stop();
    // The gate's own state files never change the fingerprint.
    expect(first.ok && second.ok && second.value.fingerprint).toBe(
      first.ok && first.value.fingerprint,
    );
    await write('pkg/src.txt', 'broken\n');
    const broken = await stop();
    expect(broken.ok && broken.value.verdict).toBe('failed');
  });

  it('keeps blocking after later edits', async () => {
    await commit('src.txt', 'ok\n');
    await write('src.txt', 'ok developer-wip\n');
    await begin(contentProfile());
    await write('src.txt', 'broken\n');
    await verdict(contentProfile());
    await write('other.txt', 'more work\n');
    expect(await verdict(contentProfile())).toBe('failed');
  });
});

describe('stop-gate session baseline is bound to one session and written once', () => {
  it.each(['fingerprint', 'checks'])(
    'a second session start cannot replace it (baseline: %s)',
    async (baseline) => {
      const p = contentProfile({ baseline });
      await commit('src.txt', 'ok\n');
      await begin(p);
      await write('src.txt', 'broken\n');
      await begin(p);
      expect(await verdict(p)).toBe('failed');
    },
  );

  it('is not replaced by a start for another session, then one for this session', async () => {
    const p = contentProfile();
    await commit('src.txt', 'ok\n');
    await begin(p);
    await write('src.txt', 'broken\n');
    await begin(p, 'session-b');
    await begin(p);
    expect(await verdict(p)).toBe('failed');
  });

  it('is ignored by another session and by a stop with no session', async () => {
    await begin(profile());
    expect(await verdict(profile(), 'session-b')).toBe('failed');
    const none = await runStopGate(profile(), root, { env });
    expect(none.ok && none.value.verdict).toBe('failed');
  });

  it('records nothing without a session id', async () => {
    const res = await recordStopGateSessionStart(profile(), root, { env });
    expect(res.ok && res.value).toBeNull();
    expect(await verdict(profile())).toBe('failed');
  });

  it('never widens the failing set once it is known', async () => {
    // lint depends on a git-ignored file, which the tree fingerprint cannot see.
    await run('git', ['rm', '-q', '--cached', '.lint-ok'], { cwd: root });
    await run('git', ['commit', '-q', '-m', 'ignore marker'], { cwd: root });
    await write('.git/info/exclude', '.lint-ok\n');
    await begin(profile());
    await verdict(profile());
    await fs.rm(path.join(root, '.lint-ok'));
    await verdict(profile());
    await touch('docs.md');
    expect(await verdict(profile())).toBe('failed');
  });
});
