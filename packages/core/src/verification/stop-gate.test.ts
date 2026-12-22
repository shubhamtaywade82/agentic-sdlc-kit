// packages/core/src/verification/stop-gate.test.ts
//
// PORT-2 stop-hook quality gate: fingerprint skip-if-unchanged,
// progress digests (different failure = progress, identical = stuck),
// regression naming, feedback cap, and the record cache.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import type { ProjectProfile } from '@agentic-sdlc-kit/contracts';
import {
  STOP_GATE_FEEDBACK_CAP,
  STOP_GATE_MAX_ATTEMPTS,
  fingerprintTree,
  formatStopGateFeedback,
  readStopGateRecord,
  runStopGate,
  stopGateCommands,
  stopGateRecordPath,
} from './stop-gate.js';

const execFileAsync = promisify(execFile);

interface TestProject {
  readonly root: string;
  /** Write a file into the tree to change the fingerprint. */
  touch: (name: string) => Promise<void>;
}

/**
 * A REAL git repo with a configured identity and one commit, plus a
 * check.js that fails until a marker file exists — the same shape as the
 * workflow fixtures. The marker simulates the agent fixing the work
 * between stop attempts.
 */
async function setupProject(): Promise<TestProject> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-stop-gate-'));
  await execFileAsync('git', ['init', '-q'], { cwd: root });
  await execFileAsync('git', ['config', 'user.email', 'test@example.com'], { cwd: root });
  await execFileAsync('git', ['config', 'user.name', 'Test'], { cwd: root });
  await fs.writeFile(path.join(root, 'a.txt'), 'seed\n');
  await execFileAsync('git', ['add', '.'], { cwd: root });
  await execFileAsync('git', ['commit', '-q', '-m', 'seed'], { cwd: root });

  // check.js: exits 1 with a message until .done exists.
  await fs.writeFile(
    path.join(root, 'check.js'),
    [
      'const fs = require("node:fs");',
      'if (!fs.existsSync(".done")) {',
      '  console.error("boom: work is not done yet");',
      '  process.exit(1);',
      '}',
      'console.log("all good");',
      '',
    ].join('\n'),
  );
  return {
    root,
    touch: async (name) => {
      await fs.writeFile(path.join(root, name), `${Math.random()}\n`);
    },
  };
}

function profile(withTest = true, buildOptIn = false): ProjectProfile {
  // The build command is always CONFIGURED here; the stopGate section
  // decides whether the gate RUNS it (opt-in, PORT-2).
  return {
    schemaVersion: 1,
    name: 'stop-gate-test',
    stack: ['node'],
    commands: {
      ...(withTest ? { test: [['node', 'check.js']] } : {}),
      build: [['node', '-e', 'process.exit(0)']],
    },
    ...(buildOptIn ? { stopGate: { build: true } } : {}),
  } as unknown as ProjectProfile;
}

/** Fresh env: the tests must not depend on this machine's KIT_STATE_DIR. */
function freshEnv(root: string): NodeJS.ProcessEnv {
  return { ...process.env, KIT_STATE_DIR: path.join(root, 'kit-state') };
}

describe('stopGateCommands (PORT-2)', () => {
  it('plans test/lint/typecheck by default and excludes build unless opted in', () => {
    const base = stopGateCommands(profile());
    expect(base).toEqual([{ category: 'test', command: ['node', 'check.js'] }]);
    const optedIn = stopGateCommands(profile(true, true));
    expect(optedIn.map((p) => p.category)).toEqual(['test', 'build']);
  });

  it('skipped entirely when no commands are configured', async () => {
    const p = await setupProject();
    try {
      const res = await runStopGate(profile(false), p.root, { env: freshEnv(p.root) });
      expect(res.ok).toBe(true);
      expect(res.value?.verdict).toBe('skipped');
      expect(res.value?.feedback).toBe('');
    } finally {
      await fs.rm(p.root, { recursive: true, force: true });
    }
  });
});

describe('fingerprintTree', () => {
  it('is stable for an unchanged tree and changes when the tree changes', async () => {
    const p = await setupProject();
    try {
      const before = await fingerprintTree(p.root, [['node', 'check.js']]);
      expect(before).not.toBeNull();
      const same = await fingerprintTree(p.root, [['node', 'check.js']]);
      expect(same).toBe(before);
      await p.touch('b.txt');
      const after = await fingerprintTree(p.root, [['node', 'check.js']]);
      expect(after).not.toBe(before);
    } finally {
      await fs.rm(p.root, { recursive: true, force: true });
    }
  });

  it('changes when the commands change (profile edits re-arm the gate)', async () => {
    const p = await setupProject();
    try {
      const a = await fingerprintTree(p.root, [['node', 'check.js']]);
      const b = await fingerprintTree(p.root, [['node', 'check.js', '--extra']]);
      expect(a).not.toBe(b);
    } finally {
      await fs.rm(p.root, { recursive: true, force: true });
    }
  });

  it('returns null outside a git repo (never skip: fail-safe direction)', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-stop-gate-nogit-'));
    try {
      const fp = await fingerprintTree(root, [['node', 'x.js']]);
      expect(fp).toBeNull();
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

describe('runStopGate (PORT-2 core semantics)', () => {
  it('first failure: verdict failed, progress first, feedback names the command', async () => {
    const p = await setupProject();
    try {
      const res = await runStopGate(profile(), p.root, { env: freshEnv(p.root) });
      expect(res.ok).toBe(true);
      const outcome = res.value!;
      expect(outcome.verdict).toBe('failed');
      expect(outcome.progress).toBe('first');
      expect(outcome.attempts).toBe(1);
      expect(outcome.feedback).toContain('kit stop-gate:');
      expect(outcome.feedback).toContain('node check.js');
      expect(outcome.feedback).toContain('boom: work is not done yet');
      // The record is cached for the next attempt.
      const rec = await readStopGateRecord(p.root, freshEnv(p.root));
      expect(rec.ok && rec.value?.passed).toBe(false);
    } finally {
      await fs.rm(p.root, { recursive: true, force: true });
    }
  });

  it('identical tree + identical failure = stuck; different failure = progress', async () => {
    const p = await setupProject();
    try {
      const env = freshEnv(p.root);
      // The failure message comes from a git-ignored file, so it can change
      // while the tree the fingerprint sees stays the same.
      await fs.writeFile(path.join(p.root, '.git', 'info', 'exclude'), 'message.txt\n');
      await fs.writeFile(
        path.join(p.root, 'check.js'),
        [
          'const fs = require("node:fs");',
          'const note = fs.existsSync("message.txt") ? fs.readFileSync("message.txt", "utf8") : "boom";',
          'console.error(note);',
          'process.exit(1);',
          '',
        ].join('\n'),
      );
      await runStopGate(profile(), p.root, { env });
      const second = await runStopGate(profile(), p.root, { env });
      expect(second.value?.progress).toBe('stuck');
      expect(second.value?.attempts).toBe(2);

      await fs.writeFile(path.join(p.root, 'message.txt'), 'different failure: still not done');
      const third = await runStopGate(profile(), p.root, { env });
      expect(third.value?.progress).toBe('progress');
      expect(third.value?.attempts).toBe(3);
    } finally {
      await fs.rm(p.root, { recursive: true, force: true });
    }
  });

  it('edits that leave the failure identical still count as stuck', async () => {
    const p = await setupProject();
    try {
      const env = freshEnv(p.root);
      let last = await runStopGate(profile(), p.root, { env });
      for (let i = 1; i < STOP_GATE_MAX_ATTEMPTS; i++) {
        await p.touch('c.txt');
        last = await runStopGate(profile(), p.root, { env });
      }
      expect(last.value?.progress).toBe('stuck');
      expect(last.value?.attempts).toBe(STOP_GATE_MAX_ATTEMPTS);
      expect(last.value?.feedback).toContain('ask a human');
    } finally {
      await fs.rm(p.root, { recursive: true, force: true });
    }
  });

  it('escalates to ask-a-human after STOP_GATE_MAX_ATTEMPTS identical failures', async () => {
    const p = await setupProject();
    try {
      const env = freshEnv(p.root);
      for (let i = 1; i <= STOP_GATE_MAX_ATTEMPTS; i++) {
        await runStopGate(profile(), p.root, { env });
      }
      const at = await readStopGateRecord(p.root, env);
      expect(at.ok && at.value?.attempts).toBe(STOP_GATE_MAX_ATTEMPTS);
      const final = await runStopGate(profile(), p.root, { env });
      expect(final.value?.attempts).toBe(STOP_GATE_MAX_ATTEMPTS + 1);
      expect(final.value?.progress).toBe('stuck');
      expect(final.value?.feedback).toContain('ask a human');
    } finally {
      await fs.rm(p.root, { recursive: true, force: true });
    }
  });

  it('same tree, both passed = skipped (nothing new to say)', async () => {
    const p = await setupProject();
    try {
      const env = freshEnv(p.root);
      await fs.writeFile(path.join(p.root, '.done'), '');
      const first = await runStopGate(profile(), p.root, { env });
      expect(first.value?.verdict).toBe('passed');
      const second = await runStopGate(profile(), p.root, { env });
      expect(second.value?.verdict).toBe('skipped');
      expect(second.value?.feedback).toBe('');
      // The record still counts the attempt.
      const rec = await readStopGateRecord(p.root, env);
      expect(rec.ok && rec.value?.attempts).toBe(2);
    } finally {
      await fs.rm(p.root, { recursive: true, force: true });
    }
  });

  it('pass then fail on a changed tree = regressed', async () => {
    const p = await setupProject();
    try {
      const env = freshEnv(p.root);
      await fs.writeFile(path.join(p.root, '.done'), '');
      const first = await runStopGate(profile(), p.root, { env });
      expect(first.value?.verdict).toBe('passed');
      // The agent edits the tree (tracked change → new fingerprint) and
      // breaks the work again.
      await fs.rm(path.join(p.root, '.done'));
      await p.touch('c.txt');
      const second = await runStopGate(profile(), p.root, { env });
      expect(second.value?.verdict).toBe('failed');
      expect(second.value?.progress).toBe('regressed');
      expect(second.value?.feedback).toContain('regressed');
    } finally {
      await fs.rm(p.root, { recursive: true, force: true });
    }
  });

  it('feedback caps each failing check output at STOP_GATE_FEEDBACK_CAP chars (last slice)', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-stop-gate-cap-'));
    try {
      // A failing command that prints a huge banner: the feedback must
      // keep the TAIL (the actual error), not the head.
      await fs.writeFile(
        path.join(root, 'noisy.js'),
        [
          'let out = "";',
          `for (let i = 0; i < ${STOP_GATE_FEEDBACK_CAP + 500}; i++) out += "x";`,
          'console.error(out);',
          'console.error("THE_REAL_ERROR");',
          'process.exit(1);',
          '',
        ].join('\n'),
      );
      const prof = profile();
      (prof as { commands: Record<string, string[][]> }).commands = {
        test: [['node', 'noisy.js']],
      };
      const res = await runStopGate(prof, root, { env: freshEnv(root) });
      const outcome = res.value!;
      expect(outcome.verdict).toBe('failed');
      expect(outcome.feedback).toContain('THE_REAL_ERROR');
      expect(outcome.feedback.length).toBeLessThan(STOP_GATE_FEEDBACK_CAP + 200);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('record path honors KIT_STATE_DIR relocation', async () => {
    const p = await setupProject();
    try {
      const env = freshEnv(p.root);
      const rel = stopGateRecordPath(p.root, env);
      expect(rel.startsWith(path.join(p.root, 'kit-state'))).toBe(true);
      await runStopGate(profile(), p.root, { env });
      const exists = await fs
        .access(rel)
        .then(() => true)
        .catch(() => false);
      expect(exists).toBe(true);
    } finally {
      await fs.rm(p.root, { recursive: true, force: true });
    }
  });
});

describe('formatStopGateFeedback (pure)', () => {
  const base = {
    changed: true,
    fingerprint: 'f'.repeat(64),
    attempts: 1,
  };

  it('names every failing check with its argv and exit code', () => {
    const outcome = {
      ...base,
      verdict: 'failed' as const,
      progress: 'first' as const,
      feedback: '',
      checks: [
        {
          category: 'test' as const,
          command: ['node', '--test'],
          exitCode: 1,
          output: 'AssertionError: expected 2 to be 3',
          passed: false,
          digest: 'd'.repeat(64),
        },
      ],
    };
    const text = formatStopGateFeedback(outcome);
    expect(text).toContain('kit stop-gate:');
    expect(text).toContain('test: node --test (exit 1)');
    expect(text).toContain('AssertionError');
  });

  it('skipped has no feedback by contract', () => {
    const outcome = {
      ...base,
      verdict: 'skipped' as const,
      progress: null,
      feedback: '',
      checks: [],
    };
    expect(formatStopGateFeedback(outcome)).toBe('');
  });
});
