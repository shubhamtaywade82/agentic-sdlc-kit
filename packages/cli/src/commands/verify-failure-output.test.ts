// packages/cli/src/commands/verify-failure-output.test.ts
// #403 — a failed test step must name the failing test, and its output must outlive the run.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { serializeProfileYaml } from '@agentic-sdlc-kit/core';
import type { ProjectProfile } from '@agentic-sdlc-kit/contracts';
import { verifyCommand } from './verify.js';
import type { CommandContext } from './types.js';

const FAILING_LINE = 'FAIL  src/order.test.ts > orders > rejects a stale cart';

const makeCtx = (
  argv: string[],
  cwd: string,
): CommandContext & { out: string[]; err: string[] } => {
  const out: string[] = [];
  const err: string[] = [];
  return {
    argv,
    cwd,
    stdout: (s) => void out.push(s),
    stderr: (s) => void err.push(s),
    out,
    err,
  };
};

/**
 * A project whose only check runs a script file. The script text stays out of the command line, so the
 * FAIL line can only reach the report through the command's output.
 */
async function writeProfile(root: string, script: string): Promise<void> {
  const scriptFile = path.join(root, 'check.js');
  await fs.writeFile(scriptFile, script);
  const profile: ProjectProfile = {
    schemaVersion: 1,
    name: 'verify-failure-output',
    stack: ['node-typescript'],
    commands: { test: [['node', scriptFile]] },
  };
  await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
  await fs.writeFile(path.join(root, '.ai-kit', 'project.yml'), serializeProfileYaml(profile));
}

describe('kit verify names the failing test (#403)', () => {
  it('prints the failing output of a failed step, so the failing test is named', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-verify-fail-'));
    try {
      await writeProfile(tmp, `console.error(${JSON.stringify(FAILING_LINE)}); process.exit(1);`);
      const ctx = makeCtx([], tmp);
      const r = await verifyCommand.run(ctx);
      expect(r.exitCode).toBe(1);
      expect(ctx.out.join('')).toContain(FAILING_LINE);
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('keeps the failing output in a log that a later passing run does not overwrite', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-verify-log-'));
    try {
      await writeProfile(tmp, `console.error(${JSON.stringify(FAILING_LINE)}); process.exit(1);`);
      const failing = makeCtx([], tmp);
      await verifyCommand.run(failing);
      const logged = failing.out.join('').match(/log: (\S+)/);
      expect(logged).not.toBeNull();

      await writeProfile(tmp, 'process.exit(0);');
      const passing = makeCtx([], tmp);
      const again = await verifyCommand.run(passing);
      expect(again.exitCode).toBe(0);

      const log = await fs.readFile(logged![1]!, 'utf8');
      expect(log).toContain(FAILING_LINE);
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });
});
