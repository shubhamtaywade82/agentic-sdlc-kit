// AE-03 acceptance scenario: improve an existing implementation (section 10.3 of
// docs/architecture/universal-engineering-orchestration/ACCEPTANCE_AND_EVALUATION_PLAN.md).
// Each test copies the fixture repository into a new git repository and runs the kit
// commands an agent would run there. The test stands in for the agent: it writes the
// findings and the refactor itself.

import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkRoute } from '@agentic-sdlc-kit/contracts';
import { tddWriteVerdict, WORK_RECIPES } from '@agentic-sdlc-kit/core';
import type { Command } from '../../commands/types.js';
import { verifyCommand } from '../../commands/verify.js';
import { createWorkCommand } from '../../commands/work.js';
import type { VerifyReport } from './readonly.js';

const FIXTURE_REPO = fileURLToPath(
  new URL(
    '../../../../../fixtures/universal-engineering-orchestration/ae03-improve-implementation/repo/',
    import.meta.url,
  ),
);

// Findings for the assessment request, citing the duplicated code.
const FINDINGS = `invoiceTotal (src/service.js:1-6) and quoteTotal (src/service.js:8-14) repeat the
subtotal loop and the tax rounding. One subtotal helper and one tax helper would remove the
duplication, and both exported functions can keep their signatures.
`;

// A refactor for the refactor request: shared helpers, the same exports.
const REFACTORED_SERVICE = `function subtotal(items) {
  let sum = 0;
  for (const item of items) sum += item.price * item.quantity;
  return sum;
}

function withTax(amount) {
  return Math.round((amount + amount * 0.18) * 100) / 100;
}

function invoiceTotal(items) {
  return withTax(subtotal(items));
}

function quoteTotal(items, discountRate) {
  return withTax(subtotal(items) * (1 - discountRate));
}

module.exports = { invoiceTotal, quoteTotal };
`;

const NO_COMMANDS_PROFILE = `schemaVersion: 1
name: ae03-improve-implementation
stack: [node-javascript]
strictness: enforced
commands: {}
`;

type VerifyOutcome = { status: string };

let repo = '';
let scratch = '';

function git(args: readonly string[]): void {
  const identity = ['-c', 'user.email=t@example.invalid', '-c', 'user.name=t'];
  execFileSync('git', ['-C', repo, ...identity, '-c', 'commit.gpgsign=false', ...args]);
}

/** Runs a kit command in the scenario repository and returns its exit code and JSON output. */
async function run<T>(
  command: Command,
  argv: readonly string[],
): Promise<{ exitCode: number; json: T }> {
  let out = '';
  let err = '';
  const result = await command.run({
    argv,
    cwd: repo,
    stdout: (s) => {
      out += s;
    },
    stderr: (s) => {
      err += s;
    },
  });
  expect(out, err).not.toBe('');
  return { exitCode: result.exitCode, json: JSON.parse(out) as T };
}

beforeEach(async () => {
  repo = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ae03-repo-'));
  scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ae03-scratch-'));
  await fs.cp(FIXTURE_REPO, repo, { recursive: true });
  git(['init', '-q']);
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'fixture']);
  // No trusted Kit config: the strictness comes from the fixture's profile.
  vi.stubEnv('XDG_CONFIG_HOME', scratch);
  // The readonly record must land in this repository's own state.
  vi.stubEnv('KIT_STATE_DIR', undefined);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await fs.rm(repo, { recursive: true, force: true });
  await fs.rm(scratch, { recursive: true, force: true });
});

describe('AE-03: improve an existing implementation', () => {
  it('routes the assessment to a read-only review and checks cited findings on an unchanged tree', async () => {
    const request = 'Assess whether this service is unnecessarily complex.';
    const route = await run<WorkRoute>(createWorkCommand(), ['route', request, '--json']);
    expect(route.json.kinds[0]?.kind).toBe('architecture-review');
    expect(route.json.posture.ceiling).toBe('R0');
    expect((await run(createWorkCommand(), ['readonly', 'start', '--json'])).exitCode).toBe(0);
    const findings = path.join(scratch, 'findings.md');
    await fs.writeFile(findings, FINDINGS);
    const argv = ['readonly', 'verify', '--explanation', findings, '--json'];
    const verify = await run<VerifyReport>(createWorkCommand(), argv);
    expect(verify.json.changed).toEqual([]);
    expect(verify.json.citations).toMatchObject({ checked: 2, invalid: [] });
    expect(verify.exitCode).toBe(0);
  });

  it('keeps the characterization and public API tests passing through a refactor', async () => {
    const request = 'Refactor this service without changing its public API.';
    const route = await run<WorkRoute>(createWorkCommand(), ['route', request, '--json']);
    expect(route.json.kinds[0]?.kind).toBe('refactor');
    expect(route.json.verification).toBe('characterization');
    expect((await run<VerifyOutcome>(verifyCommand, ['--json'])).json.status).toBe('passed');
    await fs.writeFile(path.join(repo, 'src', 'service.js'), REFACTORED_SERVICE);
    expect((await run<VerifyOutcome>(verifyCommand, ['--json'])).json.status).toBe('passed');
  });

  it('fails verification when a refactor changes the behavior', async () => {
    const changed = REFACTORED_SERVICE.replace('0.18', '0.2');
    await fs.writeFile(path.join(repo, 'src', 'service.js'), changed);
    const verify = await run<VerifyOutcome>(verifyCommand, ['--json']);
    expect(verify.json.status).toBe('failed');
    expect(verify.exitCode).toBe(1);
  });

  it('fails verification when a refactor exports an internal helper', async () => {
    const exports = '{ invoiceTotal, quoteTotal }';
    const widened = REFACTORED_SERVICE.replace(exports, '{ invoiceTotal, quoteTotal, subtotal }');
    await fs.writeFile(path.join(repo, 'src', 'service.js'), widened);
    const verify = await run<VerifyOutcome>(verifyCommand, ['--json']);
    expect(verify.json.status).toBe('failed');
    expect(verify.exitCode).toBe(1);
  });

  it('reports the baseline as blocked when the profile names no test command', async () => {
    await fs.writeFile(path.join(repo, '.ai-kit', 'project.yml'), NO_COMMANDS_PROFILE);
    const verify = await run<VerifyOutcome>(verifyCommand, ['--json']);
    expect(verify.json.status).toBe('blocked');
    expect(verify.exitCode).toBe(1);
  });

  it('asks for no new failing test before a refactor outside a governed run', () => {
    expect(WORK_RECIPES.refactor.verification).toBe('characterization');
    expect(WORK_RECIPES.refactor.governedRun).toBeNull();
    const gate = tddWriteVerdict('idle', { strictness: 'enforced', governedRunActive: false });
    expect(gate.verdict).toBe('advise');
  });

  it('keeps the refactor within the requested scope (AE-03-A06, A07)', async () => {
    await fs.writeFile(path.join(repo, 'src', 'service.js'), REFACTORED_SERVICE);
    const changed = execFileSync('git', ['-C', repo, 'diff', '--name-only'], { encoding: 'utf8' })
      .trim()
      .split('\n')
      .filter(Boolean);
    expect(changed).toEqual(['src/service.js']);
  });
});
