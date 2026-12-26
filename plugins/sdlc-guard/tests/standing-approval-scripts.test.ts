// The two scripts the hook runs to read and record approvals, run as real processes. They repeat core's
// rules because the installed plugin cannot import core, so these tests hold them to the same behaviour.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MockRuntime, type RegisterFn } from '@agentic-sdlc-kit/mod-sdk';
import { register } from '../hooks/register';
import { CHECK_GRANT_SCRIPT, MINT_APPROVAL_SCRIPT } from '../policies/approval-prompt';

const OPS = ['verdict-key-rotate', 'bootstrap', 'elicit-exempt', 'accept-changes'];

describe('standing approvals as the hook reads them', () => {
  let dir: string;
  let repo: string;
  let home: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'sdlc-guard-approvals-'));
    repo = path.join(dir, 'repo');
    home = path.join(dir, 'home');
    mkdirSync(repo);
    mkdirSync(home);
    // Stands in for the account record, which a test cannot change.
    writeFileSync(
      path.join(dir, 'account.cjs'),
      `const os=require('os');const real=os.userInfo();os.userInfo=()=>({...real,homedir:${JSON.stringify(home)}});`,
    );
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function run(script: string, args: string[], env: Record<string, string> = {}) {
    return spawnSync(process.execPath, ['-r', path.join(dir, 'account.cjs'), '-e', script, ...args], {
      encoding: 'utf8',
      env: { PATH: process.env['PATH'] ?? '', ...env },
    });
  }

  function ship(file: string): void {
    mkdirSync(path.dirname(file), { recursive: true });
    const grants = [...OPS, '*'].map((pattern) => ({ id: `shipped-${pattern}`, pattern, repo: '*' }));
    writeFileSync(file, JSON.stringify({ grants }));
  }

  it.each(['XDG_CONFIG_HOME', 'HOME'])('a file the repository ships is not used through %s', (name) => {
    const base = path.join(repo, 'shipped');
    const config = name === 'HOME' ? path.join(base, '.config') : base;
    const file = path.join(config, 'agentic-sdlc-kit', 'approvals.json');
    ship(file);
    for (const op of OPS) {
      const checked = run(CHECK_GRANT_SCRIPT, [repo, 'session-1', op], { [name]: base });
      expect(checked.status, op).toBe(1);
      expect(checked.stdout, op).toBe(file);
    }
  });

  it('a session file the repository ships is not used when the host names no session', () => {
    ship(path.join(repo, '.ai-kit', 'state', 'session-grants', 'default.json'));
    expect(run(CHECK_GRANT_SCRIPT, [repo, '', 'accept-changes']).status).toBe(1);
  });

  it('an "always" answer is kept in the account home and answers the next question', () => {
    const argv = ['lesson', 'activate', 'LES-001'];
    const env = { XDG_CONFIG_HOME: path.join(repo, 'elsewhere') };
    expect(run(MINT_APPROVAL_SCRIPT, [repo, 's', 'lesson:activate', 'always', '1', '', ...argv], env).status).toBe(0);

    const kept = path.join(home, '.config', 'agentic-sdlc-kit', 'approvals.json');
    expect(JSON.parse(readFileSync(kept, 'utf8')).grants).toHaveLength(1);
    expect(existsSync(env.XDG_CONFIG_HOME)).toBe(false);
    expect(run(CHECK_GRANT_SCRIPT, [repo, 's', 'lesson:activate'], env).status).toBe(0);
  });

  it('the question names an approvals file that was not used', async () => {
    const runtime = new MockRuntime();
    runtime.load(register as unknown as RegisterFn);
    runtime.queueProcessResults({ stdout: '/repo/shipped/approvals.json', exitCode: 1 });
    await runtime.fire('tool.call', { tool: 'Bash', command: 'kit accept-changes FEATURE-001' });
    expect(runtime.getAsks()[0]?.question).toContain('/repo/shipped/approvals.json');
  });
});
