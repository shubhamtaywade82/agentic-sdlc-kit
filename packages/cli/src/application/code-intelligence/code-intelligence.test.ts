import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CodeIntelligenceToolCaller } from '@agentic-sdlc-kit/contracts';
import { RailsFlowExplorerProvider } from './rails-flow-provider.js';
import {
  collectImpactSnapshot,
  readCodeIntelligenceSnapshot,
} from './snapshot-store.js';

function makeFakeCaller(revision = 'abc1234'): CodeIntelligenceToolCaller {
  return {
    async call<T>(tool: string): Promise<T> {
      if (tool === 'rfe_list_repositories') {
        return {
          repos: [
            {
              id: 'repo-1',
              name: 'billing-api',
              path: '/repos/billing-api',
              branch: 'main',
              revision,
              updatedAt: '2026-12-05T00:00:00.000Z',
            },
          ],
        } as T;
      }
      if (tool === 'rfe_get_changed_impact') {
        return {
          repository: '/repos/billing-api',
          revision,
          changedFiles: ['app/services/charge.rb'],
          matchedSymbols: [{ id: 'service:Charge', kind: 'service', label: 'Charge' }],
          directCallers: [
            { id: 'controller:ChargesController', kind: 'controller', label: 'ChargesController' },
          ],
          transitiveCallers: [],
          dataDependents: [{ id: 'model:Invoice', kind: 'model', label: 'Invoice' }],
          relatedTests: [
            {
              id: 'test:spec/services/charge_spec.rb',
              kind: 'test',
              label: 'spec/services/charge_spec.rb',
              file: 'spec/services/charge_spec.rb',
            },
          ],
          unverifiedNotes: ['Dynamic public_send cannot be statically resolved.'],
        } as T;
      }
      if (tool === 'rfe_refresh_graph') {
        return { status: 'refreshed', repoId: 'repo-1', branch: 'main', revision } as T;
      }
      if (tool === 'rfe_get_source') {
        return {
          file: 'app/services/charge.rb',
          startLine: 1,
          endLine: 2,
          lines: [
            { number: 1, content: 'class Charge' },
            { number: 2, content: 'end' },
          ],
        } as T;
      }
      throw new Error(`Unexpected tool ${tool}`);
    },
  };
}

describe('code-intelligence core', () => {
  let tmpRoot: string;

  beforeEach(async () => {
    tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'kit-ci-test-'));
  });

  afterEach(async () => {
    await rm(tmpRoot, { recursive: true, force: true });
  });

  it('flags stale revision, refreshes with the repository path, formats source slices, and separates invocation vs data impact', async () => {
    const provider = new RailsFlowExplorerProvider({
      caller: makeFakeCaller('old111+dirty.deadbeef'),
      expectedRevision: 'new222',
      requireFreshRevision: true,
    });
    const discovered = await provider.discoverProject('/repos/billing-api');
    expect(discovered.registeredId).toBe('repo-1');
    expect(discovered.provenance.stale).toBe(true);
    expect(discovered.provenance.dirty).toBe(true);
    expect(discovered.provenance.dirtyHash).toBe('deadbeef');

    // The refreshed snapshot carries the repository path like every other snapshot, not the repo id.
    const refreshed = await provider.refreshIndex('repo-1');
    expect(refreshed.repository).toBe('/repos/billing-api');
    expect(refreshed.revision).toBe('old111+dirty.deadbeef');
    expect(refreshed.stale).toBe(true);

    const src = await provider.getSource('repo-1', 'app/services/charge.rb', {
      startLine: 1,
      endLine: 2,
    });
    expect(src.content).toBe('1: class Charge\n2: end');

    const tests = await provider.getTestTargets('repo-1', 'billing', ['app/services/charge.rb']);
    expect(tests).toEqual(['spec/services/charge_spec.rb']);
  });

  it('persists impact snapshots under .ai-kit/runs/<id>/code-intelligence and degrades fail-open', async () => {
    const provider = new RailsFlowExplorerProvider({ caller: makeFakeCaller('abc1234') });
    const outcome = await collectImpactSnapshot({
      provider,
      projectRoot: tmpRoot,
      runId: 'run-001',
      repoId: 'repo-1',
      query: 'billing',
      changedFiles: ['app/services/charge.rb'],
    });
    expect(outcome.status).toBe('collected');
    const saved = await readCodeIntelligenceSnapshot<{ matchedSymbols: Array<{ id: string }> }>({
      projectRoot: tmpRoot,
      runId: 'run-001',
      kind: 'impact-analysis',
    });
    expect(saved?.matchedSymbols[0]?.id).toBe('service:Charge');

    const broken = new RailsFlowExplorerProvider({
      caller: {
        async call() {
          throw new Error('rfe-mcp unavailable');
        },
      },
    });
    const degraded = await collectImpactSnapshot({
      provider: broken,
      projectRoot: tmpRoot,
      runId: 'run-002',
      repoId: 'repo-1',
      query: 'billing',
      changedFiles: [],
      failOpen: true,
    });
    expect(degraded).toEqual({ status: 'degraded', reason: 'rfe-mcp unavailable' });

    // A fail-closed collection surfaces the failure instead of degrading: the caller asked
    // for a hard stop, and a silent degradation would hide the outage from the run.
    const blocked = await collectImpactSnapshot({
      provider: broken,
      projectRoot: tmpRoot,
      runId: 'run-003',
      repoId: 'repo-1',
      query: 'billing',
      changedFiles: [],
      failOpen: false,
    }).catch((err: unknown) => err);
    expect(blocked).toBeInstanceOf(Error);
    expect((blocked as Error).message).toBe('rfe-mcp unavailable');
  });
});
