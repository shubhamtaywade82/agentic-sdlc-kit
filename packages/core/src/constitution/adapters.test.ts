// The adapter boundary: core evaluates whatever the caller registers, and an adapter's failure
// reaches the gate as a non-pass. Core itself starts no process here.
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EngineeringRuleSchema, type RuleViolation } from '@agentic-sdlc-kit/contracts';
import { builtinAdapters, failure, type RuleAdapter } from './adapters.js';
import { evaluateConstitution } from './evaluate.js';
import { RULES_DIR_RELATIVE } from './rule-loader.js';

const RULE = (kind: 'linter' | 'ast-grep') =>
  `schemaVersion: 1
id: LINT-EVAL-001
title: t
statement: no eval
rationale: r
scope:
  paths:
    - "src/**/*.ts"
status: active
mode: blocking
check:
  ${kind === 'linter' ? 'kind: linter\n  tool: eslint\n  ruleId: no-eval' : 'kind: ast-grep\n  ruleFile: rules/x.yml'}
source: declared
confidence: 1
owner: o
`;

let root: string;
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'kit-core-adapters-'));
  await mkdir(path.join(root, RULES_DIR_RELATIVE), { recursive: true });
  await mkdir(path.join(root, 'src'), { recursive: true });
  await writeFile(path.join(root, 'src', 'a.ts'), 'eval(1)\n');
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const fake = (kind: 'linter' | 'ast-grep', output: RuleAdapter['run']): RuleAdapter => ({ kind, run: output });
const withRule = async (kind: 'linter' | 'ast-grep'): Promise<void> => {
  await writeFile(path.join(root, RULES_DIR_RELATIVE, 'LINT-EVAL-001.yml'), RULE(kind));
};

describe('the adapter boundary', () => {
  it('core registers only the import-boundary adapter itself', () => {
    expect([...builtinAdapters().keys()]).toEqual(['import-boundary']);
  });

  it('an adapter that finds violations feeds the ratchet and fails the gate', async () => {
    await withRule('linter');
    const violation: RuleViolation = {
      ruleId: 'LINT-EVAL-001', path: 'src/a.ts', line: 1, fingerprint: 'a'.repeat(64), message: 'eval',
    };
    const adapters = new Map([['linter', fake('linter', async () => ({ ok: true, violations: [violation] }))]]);
    const res = await evaluateConstitution({ projectRoot: root, stacks: [], adapters });
    expect(res.ok && res.value.gate).toBe('failed');
    expect(res.ok && res.value.results[0]?.violations).toHaveLength(1);
  });

  it('an adapter failure reaches the gate as blocked, never passed', async () => {
    await withRule('linter');
    const adapters = new Map([
      ['linter', fake('linter', async () => failure('timed-out', 'eslint did not finish'))],
    ]);
    const res = await evaluateConstitution({ projectRoot: root, stacks: [], adapters });
    expect(res.ok && res.value.gate).toBe('blocked');
    expect(res.ok && res.value.results[0]?.outcome).toBe('timed-out');
  });

  it('an adapter that returns a clean result passes', async () => {
    await withRule('ast-grep');
    const adapters = new Map([['ast-grep', fake('ast-grep', async () => ({ ok: true, violations: [] }))]]);
    const res = await evaluateConstitution({ projectRoot: root, stacks: [], adapters });
    expect(res.ok && res.value.gate).toBe('passed');
    expect(res.ok && res.value.results[0]?.outcome).toBe('passed');
  });

  it('the timeout and output budget reach the adapter', async () => {
    await withRule('linter');
    let seen: { timeoutMs: number; maxOutputBytes: number } | null = null;
    const adapters = new Map([
      [
        'linter',
        fake('linter', async (request) => {
          seen = { timeoutMs: request.timeoutMs, maxOutputBytes: request.maxOutputBytes };
          return { ok: true, violations: [] };
        }),
      ],
    ]);
    await evaluateConstitution({ projectRoot: root, stacks: [], adapters, adapterTimeoutMs: 1234, adapterMaxOutputBytes: 5678 });
    expect(seen).toEqual({ timeoutMs: 1234, maxOutputBytes: 5678 });
  });

  it('a registered rule whose kind has no adapter is unavailable, and blocks', async () => {
    await withRule('linter');
    const res = await evaluateConstitution({ projectRoot: root, stacks: [], adapters: new Map() });
    expect(res.ok && res.value.results[0]?.outcome).toBe('adapter-unavailable');
    expect(res.ok && res.value.gate).toBe('blocked');
  });

  it('the rule schema is the same for every adapter (no argv on any kind)', () => {
    const parsed = EngineeringRuleSchema.safeParse({
      schemaVersion: 1, id: 'X-001', title: 't', statement: 's', rationale: 'r',
      scope: { paths: ['a/**'] }, status: 'active', mode: 'blocking',
      check: { kind: 'command', commandId: 'rails-rspec', argv: ['rm'] },
      source: 'human', confidence: 1, owner: 'o',
    });
    expect(parsed.success && 'argv' in (parsed.data.check as object)).toBe(false);
  });
});
