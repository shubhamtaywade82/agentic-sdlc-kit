// packages/core/src/discovery/discovery.profile.test.ts
//
// SPEC §7.2 — discovery through an injected intelligence port. The
// engine forwards exactly the declared relevant paths (budgeted), stamps
// the request's task id, lets the scanner's stacks activate the profile,
// and refuses anything the port cannot vouch for. A fake port keeps the
// proof offline; the whole repository is never loaded.

import { describe, expect, it } from 'vitest';
import {
  TaskImpactReportSchema,
  type RepositoryScan,
  type RepositoryScanner,
  type Result,
  type TaskImpactReport,
} from '@agentic-sdlc-kit/contracts';
import { Errors } from '@agentic-sdlc-kit/contracts';
import { runDiscovery, DISCOVERY_PATH_BUDGET, type DiscoveryInput } from './discovery-engine.js';

const SCAN: RepositoryScan = {
  schemaVersion: 1,
  detectedStacks: ['ruby-rails'],
  packageManagers: ['bundler'],
  entryPoints: ['config/routes.rb'],
  testFrameworks: ['rspec'],
  agentInstructionFiles: [],
  git: { isRepo: true, branch: 'main', dirty: false, headSha: 'deadbeef' },
};

const scanner = (): RepositoryScanner => ({
  async scan(): Promise<Result<RepositoryScan>> {
    return { ok: true, value: SCAN };
  },
});

const failingScanner = (): RepositoryScanner => ({
  async scan(): Promise<Result<RepositoryScan>> {
    return { ok: false, error: Errors.discoveryFailed('scanner exploded') };
  },
});

type PortCall = { taskId: string; relevantPaths: readonly string[] };

function port(
  report: Partial<TaskImpactReport> | Record<string, unknown>,
  calls: PortCall[] = [],
): { intel: DiscoveryInput['intel'] } {
  return {
    intel: {
      async impact(req): Promise<TaskImpactReport> {
        calls.push({ taskId: req.taskId, relevantPaths: [...req.relevantPaths] });
        return { schemaVersion: 1, impact_paths: [], risk_hints: [], provenance: [], ...report } as TaskImpactReport;
      },
    },
  };
}

const RAILS_REPORT = {
  taskId: 'NEM-001',
  stack: 'ruby-rails',
  impact_paths: ['app/models/user.rb'],
  risk: 'R2',
  risk_hints: ['touches authentication'],
  provenance: [{ kind: 'static_analysis', confidence: 'inferred' }],
};

describe('discovery engine (§7.2)', () => {
  it('produces a schema-valid TaskImpactReport', async () => {
    const r = await runDiscovery({
      projectRoot: '/repo',
      taskId: 'NEM-001',
      relevantPaths: ['app/models/user.rb'],
      ...port(RAILS_REPORT),
      scanner: scanner(),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(TaskImpactReportSchema.safeParse(r.value).success).toBe(true);
    expect(r.value.risk).toBe('R2');
  });

  it('calls the intel port exactly once with the exact request', async () => {
    const calls: PortCall[] = [];
    await runDiscovery({
      projectRoot: '/repo',
      taskId: 'NEM-042',
      relevantPaths: ['a.rb', 'b.rb'],
      ...port(RAILS_REPORT, calls),
      scanner: scanner(),
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.taskId).toBe('NEM-042');
    expect(calls[0]?.relevantPaths).toEqual(['a.rb', 'b.rb']);
  });

  it('stamps the request task id over a port-echoed foreign one', async () => {
    const r = await runDiscovery({
      projectRoot: '/repo',
      taskId: 'NEM-009',
      ...port({ ...RAILS_REPORT, taskId: 'NEM-SOMEONE-ELSE' }),
      scanner: scanner(),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.taskId).toBe('NEM-009');
  });

  it('activates the profile: a stack-agnostic port gets the scanner stacks', async () => {
    const r = await runDiscovery({
      projectRoot: '/repo',
      taskId: 'NEM-001',
      ...port({ ...RAILS_REPORT, stack: undefined as never }),
      scanner: scanner(),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.stack).toBe('ruby-rails');
  });

  it('keeps a stack the port already declared', async () => {
    const r = await runDiscovery({
      projectRoot: '/repo',
      taskId: 'NEM-001',
      ...port({ ...RAILS_REPORT, stack: 'node-typescript' }),
      scanner: scanner(),
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.stack).toBe('node-typescript');
  });

  it('refuses a request that exceeds the path budget instead of dumping', async () => {
    const paths = Array.from({ length: DISCOVERY_PATH_BUDGET + 1 }, (_, i) => `src/file-${i}.ts`);
    const r = await runDiscovery({
      projectRoot: '/repo',
      taskId: 'NEM-001',
      relevantPaths: paths,
      ...port(RAILS_REPORT),
      scanner: scanner(),
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toContain('scope');
  });

  it('refuses a non-conforming port payload (fail closed)', async () => {
    const r = await runDiscovery({
      projectRoot: '/repo',
      taskId: 'NEM-001',
      ...port({ ...RAILS_REPORT, risk: 'R9' }),
      scanner: scanner(),
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toContain('risk');
  });

  it('propagates a scanner failure (fail closed)', async () => {
    const r = await runDiscovery({
      projectRoot: '/repo',
      taskId: 'NEM-001',
      ...port(RAILS_REPORT),
      scanner: failingScanner(),
    });
    expect(r.ok).toBe(false);
  });

  it('runs with zero relevant paths (the budget is an upper bound)', async () => {
    const r = await runDiscovery({
      projectRoot: '/repo',
      taskId: 'NEM-001',
      ...port(RAILS_REPORT),
      scanner: scanner(),
    });
    expect(r.ok).toBe(true);
  });
});
