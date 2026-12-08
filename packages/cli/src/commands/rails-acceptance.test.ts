// packages/cli/src/commands/rails-acceptance.test.ts
//
// Cross-repo acceptance (readiness plan P1-2): `kit rails setup`, then `kit rails doctor`, against the Rails fixture
// and a real rfe-mcp. It runs only with KIT_RFE_ACCEPTANCE=1, because it needs rfe-mcp on PATH (built from Rails
// Flow Explorer) and the Node 24 that server requires. Every doctor check must be [ok].
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installServer } from '../application/external-mcp/index.js';
import { railsCommand } from './rails.js';
import type { CommandContext } from './types.js';

const FIXTURE = new URL('../../../../fixtures/fixture-rails-api', import.meta.url).pathname;
const CHECKS = ['rails', 'project', 'registry', 'grants', 'executable', 'rfe_health'];

const ACCEPTANCE = process.env['KIT_RFE_ACCEPTANCE'] === '1';

describe.skipIf(!ACCEPTANCE)('kit rails against a real rfe-mcp', () => {
  let project: string;
  let config: string;
  const saved = process.env['XDG_CONFIG_HOME'];

  beforeAll(async () => {
    project = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-rails-accept-'));
    config = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-rails-accept-config-'));
    await fs.cp(FIXTURE, project, { recursive: true });
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.email=kit@example.com', '-c', 'user.name=kit', ...args], {
        cwd: project,
      });
    git('init', '-q');
    git('add', '-A');
    git('commit', '-qm', 'fixture');
    process.env['XDG_CONFIG_HOME'] = config;
    await installServer('rails-flow-explorer', false);
  });

  afterAll(async () => {
    if (saved === undefined) delete process.env['XDG_CONFIG_HOME'];
    else process.env['XDG_CONFIG_HOME'] = saved;
    await fs.rm(project, { recursive: true, force: true });
    await fs.rm(config, { recursive: true, force: true });
  });

  const run = async (argv: string[]) => {
    const out: string[] = [];
    const err: string[] = [];
    const ctx: CommandContext = {
      argv,
      cwd: project,
      stdout: (s) => void out.push(s),
      stderr: (s) => void err.push(s),
    };
    const result = await railsCommand.run(ctx);
    return { exitCode: result.exitCode, text: out.join('') + err.join('') };
  };

  it(
    'setup selects the provider, and doctor reports every check [ok]',
    { timeout: 180_000 },
    async () => {
      expect((await run(['setup'])).exitCode).toBe(0);
      const doctor = await run(['doctor']);
      expect(doctor.exitCode).toBe(0);
      for (const check of CHECKS) {
        expect(doctor.text).toMatch(new RegExp(`\\[ok\\] ${check}:`));
      }
      expect(doctor.text).not.toContain('[FAIL]');
    },
  );
});
