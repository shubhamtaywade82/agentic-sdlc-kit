// packages/cli/src/application/agent-tools/dispatch.test.ts
//
// The typed tool surface a host calls instead of shelling out (item 4). Every
// tool validates its input against a strict contract schema before it runs,
// returns a result rather than throwing, and never accepts a command: a phase
// runs the verification command the plan declares, nothing else.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exemptFeatureFromClarification } from '@agentic-sdlc-kit/testing';
import { AGENT_TOOL_NAMES } from '@agentic-sdlc-kit/contracts';
import { callAgentTool } from './dispatch.js';

const dirs: string[] = [];

async function emptyProject(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-agent-tools-'));
  await exemptFeatureFromClarification(dir, 'FEATURE-001');
  dirs.push(dir);
  return dir;
}

afterEach(async () => {
  vi.unstubAllEnvs();
  for (const dir of dirs.splice(0)) await fs.rm(dir, { recursive: true, force: true });
});

describe('agent tool surface', () => {
  it('exposes exactly the agent tool names in the contract', () => {
    expect([...AGENT_TOOL_NAMES]).toEqual([
      'kit_next',
      'kit_phase',
      'kit_status',
      'kit_workflow',
      'kit_rules_resolve',
      'kit_rules_evaluate',
      'kit_project_context',
      'kit_rules_explain',
      'kit_adr_search',
      'kit_patterns_search',
      'kit_verification_status',
      'kit_learning_record',
      'kit_elicit',
      'kit_elicit_exempt',
      'kit_accept_changes',
      'kit_approve_red_exception',
      'kit_review_waive',
      'kit_lesson_decide',
      'kit_tune_decide',
      'kit_admin_action',
      'kit_approvals_add',
      'kit_submit_approval',
      'kit_code_health',
      'kit_code_search',
      'kit_code_graph',
      'kit_code_symbol',
      'kit_code_source',
      'kit_code_path',
      'kit_code_impact',
      'kit_code_changed_impact',
      'kit_code_explain',
      'kit_code_context',
      'kit_external_list',
      'kit_external_call',
      'kit_review_status',
      'kit_review_collect',
      'kit_review_findings',
      'kit_review_resolve',
      'kit_ecosystem_status',
      'kit_work_route',
    ]);
  });

  it('answers kit_work_route with a WorkRoute and refuses unknown keys (ADR-0052)', async () => {
    const root = await emptyProject();
    const res = await callAgentTool('kit_work_route', { text: 'Explain how the router works' }, { projectRoot: root });
    expect(res.ok).toBe(true);
    const route = (res as { ok: true; value: { kinds: { kind: string }[]; posture: { ceiling: string } } }).value;
    expect(route.kinds[0]?.kind).toBe('explain');
    expect(route.posture.ceiling).toBe('R0');
    const bad = await callAgentTool('kit_work_route', { text: 'x', command: 'rm -rf /' }, { projectRoot: root });
    expect(bad.ok).toBe(false);
  });

  it('routes at enforced, not advisory, when neither Kit config nor the project sets strictness (UEO-G1)', async () => {
    const root = await emptyProject();
    const configHome = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-agent-tools-config-'));
    dirs.push(configHome);
    vi.stubEnv('XDG_CONFIG_HOME', configHome);
    const res = await callAgentTool('kit_work_route', { text: 'Explain how the router works' }, { projectRoot: root });
    expect(res.ok).toBe(true);
    const route = (res as { ok: true; value: { posture: { strictness: string } } }).value;
    expect(route.posture.strictness).toBe('enforced');
  });

  it('routes with the strictness the project profile declares (ADR-0052)', async () => {
    const root = await emptyProject();
    await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
    await fs.writeFile(
      path.join(root, '.ai-kit', 'project.yml'),
      [
        'schemaVersion: 1',
        'name: demo-library',
        'kind: library',
        'stack:',
        '  - node-typescript',
        'commands: {}',
        'strictness: lockdown',
        '',
      ].join('\n'),
    );
    const res = await callAgentTool('kit_work_route', { text: 'Explain how the router works' }, { projectRoot: root });
    expect(res.ok).toBe(true);
    const route = (res as { ok: true; value: { posture: { strictness: string } } }).value;
    expect(route.posture.strictness).toBe('lockdown');
  });

  it('answers kit_ecosystem_status with the ecosystem-status/1 snapshot and refuses any argument', async () => {
    const root = await emptyProject();
    const res = await callAgentTool('kit_ecosystem_status', {}, { projectRoot: root });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value).toMatchObject({ schemaVersion: 1 });
    const withArg = await callAgentTool('kit_ecosystem_status', { root: '/' }, { projectRoot: root });
    expect(withArg.ok).toBe(false);
  });

  it('supports kit_review_* workflow over agent tools', async () => {
    const root = await emptyProject();
    // A review pins a git revision and fingerprints content against it, so the project must be a repository with a commit.
    const { execFileSync } = await import('node:child_process');
    const gitIn = (...args: string[]) =>
      execFileSync('git', ['-C', root, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', ...args], { encoding: 'utf8' });
    gitIn('init', '-q', '-b', 'main');
    await fs.mkdir(path.join(root, 'src'), { recursive: true });
    await fs.writeFile(path.join(root, 'src', 'app.ts'), 'export const x = 1;\n');
    gitIn('add', '-A');
    gitIn('commit', '-q', '-m', 'init');
    const collected = await callAgentTool(
      'kit_review_collect',
      { reviewId: 'REV-501', files: ['src/app.ts'] },
      { projectRoot: root },
    );
    expect(collected.ok).toBe(true);
    const status = await callAgentTool(
      'kit_review_status',
      { reviewId: 'REV-501' },
      { projectRoot: root },
    );
    expect(status.ok).toBe(true);
  });

  it('refuses an unknown tool name', async () => {
    const root = await emptyProject();
    const res = await callAgentTool('kit_shell', { command: 'rm -rf /' }, { projectRoot: root });
    expect(res.ok).toBe(false);
  });

  it('refuses a phase request that smuggles in a command', async () => {
    const root = await emptyProject();
    const res = await callAgentTool(
      'kit_phase',
      { featureId: 'FEATURE-001', taskId: 'TASK-001', phase: 'red', command: 'rm -rf /' },
      { projectRoot: root },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/command/);
  });

  it('refuses a phase outside red, green and refactor', async () => {
    const root = await emptyProject();
    const res = await callAgentTool(
      'kit_phase',
      { featureId: 'FEATURE-001', taskId: 'TASK-001', phase: 'completed' },
      { projectRoot: root },
    );
    expect(res.ok).toBe(false);
  });

  it('answers kit_next with the protocol action, and never throws on odd input', async () => {
    const root = await emptyProject();
    const next = await callAgentTool('kit_next', { featureId: 'FEATURE-001' }, { projectRoot: root });
    expect(next.ok).toBe(true);
    if (next.ok) expect(next.value).toMatchObject({ requiredAction: 'feature.start' });

    for (const bad of [null, 'text', 42, []]) {
      const res = await callAgentTool('kit_next', bad, { projectRoot: root });
      expect(res.ok).toBe(false);
    }
  });

  it('reports a missing run as a failed result, not an exception', async () => {
    const root = await emptyProject();
    const status = await callAgentTool('kit_status', { featureId: 'FEATURE-404' }, { projectRoot: root });
    expect(status.ok).toBe(false);
    const phase = await callAgentTool(
      'kit_phase',
      { featureId: 'FEATURE-404', taskId: 'TASK-001', phase: 'red' },
      { projectRoot: root },
    );
    expect(phase.ok).toBe(false);
  });
});

describe('constitution tools (ADR-0023, read-only)', () => {
  it('kit_rules_resolve rejects unknown keys (no commands in tool input)', async () => {
    const res = await callAgentTool(
      'kit_rules_resolve',
      { files: ['a.ts'], command: ['rm', '-rf', '/'] },
      { projectRoot: '/nonexistent-kit-root' },
    );
    expect(res.ok).toBe(false);
  });

  it('kit_rules_resolve requires at least one file', async () => {
    const res = await callAgentTool('kit_rules_resolve', { files: [] }, { projectRoot: '/nonexistent-kit-root' });
    expect(res.ok).toBe(false);
  });

  it('kit_rules_evaluate reports an absent constitution as an explicit passing state', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-dispatch-rules-'));
    try {
      const res = await callAgentTool('kit_rules_evaluate', {}, { projectRoot: root });
      expect(res).toEqual({
        ok: true,
        value: { rulesDirPresent: false, results: [], gate: 'passed' },
      });
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

describe('context tools (read-only)', () => {
  it('kit_adr_search finds decision records by title', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-dispatch-adr-'));
    try {
      await fs.mkdir(path.join(root, 'docs', 'adr'), { recursive: true });
      await fs.writeFile(path.join(root, 'docs', 'adr', 'ADR-0007-use-postgres.md'), '# ADR-0007: Use PostgreSQL\n');
      const res = await callAgentTool('kit_adr_search', { query: 'postgres' }, { projectRoot: root });
      expect(res.ok && res.value).toEqual({
        decisions: [{ id: 'ADR-0007', title: 'Use PostgreSQL', path: 'docs/adr/ADR-0007-use-postgres.md' }],
      });
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('kit_verification_status reports null when nothing was recorded', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-dispatch-verify-'));
    try {
      expect(await callAgentTool('kit_verification_status', {}, { projectRoot: root })).toEqual({
        ok: true,
        value: { report: null },
      });
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('kit_project_context rejects unknown keys (no commands in tool input)', async () => {
    const res = await callAgentTool('kit_project_context', { files: [], command: ['rm'] }, { projectRoot: '/x' });
    expect(res.ok).toBe(false);
  });

  it('kit_rules_explain rejects a malformed rule id before touching the filesystem', async () => {
    const res = await callAgentTool('kit_rules_explain', { ruleId: '../../etc' }, { projectRoot: '/x' });
    expect(res.ok).toBe(false);
  });
});
