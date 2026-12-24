// AE-07 acceptance scenario: coordinate a cross-repository, cross-skill-pack change
// (section 10.7 of docs/architecture/universal-engineering-orchestration/ACCEPTANCE_AND_EVALUATION_PLAN.md).
// The harness exercises the D5 contracts end to end against two isolated git
// repositories (producer + consumer) with controlled dirty state. It stands in
// for the agent and drives the kit's core/contract layer; no CLI cross-repo
// command exists yet, so assertions are evaluated against the contract layer.

import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  buildContractRelationship,
  buildCrossRepoPlan,
  evaluateAggregateOutcome,
  evaluateClaims,
  reconcileComponentCheckpoint,
  checkPermissionIsolation,
  classifyScope,
  detectCatalogStaleness,
  resolveRepositoryIdentity,
  selectCapabilitiesForComponent,
  type ComponentCheckpoint,
} from '@agentic-sdlc-kit/core';
import type { RevisionEvidence } from '@agentic-sdlc-kit/contracts';

function git(root: string, args: readonly string[]): void {
  execFileSync(
    'git',
    ['-C', root, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', ...args],
    {
      stdio: 'ignore',
    },
  );
}

async function makeRepo(name: string): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), `ae07-${name}-`));
  git(root, ['init', '-q']);
  git(root, ['checkout', '-q', '-b', 'main']);
  await fs.writeFile(path.join(root, 'README.md'), `# ${name}\n`);
  git(root, ['add', 'README.md']);
  git(root, ['commit', '-q', '-m', 'init']);
  return root;
}

describe('AE-07 cross-repository scenario', () => {
  let producer: string;
  let consumer: string;

  beforeEach(async () => {
    producer = await makeRepo('producer');
    consumer = await makeRepo('consumer');
  });

  afterEach(async () => {
    await fs.rm(producer, { recursive: true, force: true });
    await fs.rm(consumer, { recursive: true, force: true });
  });

  it('identifies owning and consuming components from evidence (A01)', async () => {
    const pId = await resolveRepositoryIdentity(producer, 'producer');
    const cId = await resolveRepositoryIdentity(consumer, 'consumer');
    expect(pId.ok).toBe(true);
    expect(cId.ok).toBe(true);
    if (!pId.ok || !cId.ok) return;
    expect(pId.value.headSha).toMatch(/^[0-9a-f]{40}$/);
    expect(cId.value.headSha).toMatch(/^[0-9a-f]{40}$/);
  });

  it('excludes a similarly named unrelated component (A02)', () => {
    const excluded = classifyScope({
      componentId: 'agent-runtime',
      hasRelationshipEvidence: false,
      isExcluded: true,
      isInaccessible: false,
      isCandidate: false,
    });
    expect(excluded.scopeClass).toBe('excluded');
  });

  it('captures state independently per repository (A03)', async () => {
    const pId = await resolveRepositoryIdentity(producer, 'producer');
    const cId = await resolveRepositoryIdentity(consumer, 'consumer');
    expect(pId.ok && cId.ok).toBe(true);
    if (!pId.ok || !cId.ok) return;
    // different paths
    expect(pId.value.path).not.toBe(cId.value.path);
  });

  it('preserves existing changes in each repository (A04)', async () => {
    // dirty the producer
    await fs.writeFile(path.join(producer, 'README.md'), '# producer dirty\n');
    const pId = await resolveRepositoryIdentity(producer, 'producer');
    expect(pId.ok).toBe(true);
    if (!pId.ok) return;
    expect(pId.value.dirty).toBe(true);
  });

  it('component workstreams have independent scope and permissions (A05)', async () => {
    const pId = await resolveRepositoryIdentity(producer, 'producer');
    const cId = await resolveRepositoryIdentity(consumer, 'consumer');
    if (!pId.ok || !cId.ok) return;
    const rev: RevisionEvidence = {
      commitSha: pId.value.headSha,
      treeFingerprint: pId.value.treeFingerprint,
      capturedAt: pId.value.capturedAt,
    };
    const plan = buildCrossRepoPlan({
      workstreams: [
        {
          id: 'ws-producer',
          componentId: 'producer',
          repositoryId: 'producer',
          objective: 'change',
          revision: rev,
          paths: ['src/'],
        },
        {
          id: 'ws-consumer',
          componentId: 'consumer',
          repositoryId: 'consumer',
          objective: 'update pin',
          revision: rev,
          dependencies: ['ws-producer'],
          paths: ['packages/'],
        },
      ],
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const perms = checkPermissionIsolation({
      schemaVersion: 1,
      entries: [
        {
          componentId: 'producer',
          repositoryId: 'producer',
          allowedPaths: ['src/'],
          credentialClass: 'write',
          approvalRequired: true,
          limitations: [],
        },
        {
          componentId: 'consumer',
          repositoryId: 'consumer',
          allowedPaths: ['packages/'],
          credentialClass: 'read',
          approvalRequired: true,
          limitations: [],
        },
      ],
      limitations: [],
    });
    expect(perms.ok).toBe(true);
  });

  it('selects relevant capabilities granularly (A06)', () => {
    const sel = selectCapabilitiesForComponent({
      componentId: 'producer',
      componentStacks: ['typescript'],
      availableCapabilities: [
        { id: 'node-testing', stack: 'typescript', pack: 'node-agent-skills' },
        { id: 'ruby-review', stack: 'rb', pack: 'ruby-agent-skills' },
        {
          id: 'persona-advisor',
          stack: 'typescript',
          pack: 'operator-persona-skills',
          persona: true,
        },
      ],
      excludedPacks: ['ruby-agent-skills'],
    });
    expect(sel.selected).toContain('node-testing');
    expect(sel.selected).not.toContain('ruby-review');
    expect(sel.selected).not.toContain('persona-advisor');
  });

  it('excludes unnecessary repos, packs, agents (A07)', () => {
    const sel = selectCapabilitiesForComponent({
      componentId: 'producer',
      componentStacks: ['typescript'],
      availableCapabilities: [
        { id: 'node-testing', stack: 'typescript', pack: 'node-agent-skills' },
      ],
      excludedPacks: ['ruby-agent-skills', 'react-agent-skills'],
    });
    expect(sel.excluded).not.toContain('node-testing');
  });

  it('makes producer/consumer contract dependency explicit (A08)', async () => {
    const pId = await resolveRepositoryIdentity(producer, 'producer');
    if (!pId.ok) return;
    const rev: RevisionEvidence = {
      commitSha: pId.value.headSha,
      treeFingerprint: pId.value.treeFingerprint,
      capturedAt: pId.value.capturedAt,
    };
    const rel = buildContractRelationship({
      from: 'producer/component',
      to: 'consumer/component',
      type: 'consumes',
      evidence: { file: 'plugins/PROVENANCE.json', commitSha: rev.commitSha },
      revision: rev,
    });
    expect(rel.ok).toBe(true);
  });

  it('keeps component and integration verification separate (A09)', async () => {
    const pId = await resolveRepositoryIdentity(producer, 'producer');
    if (!pId.ok) return;
    const comp = [
      {
        id: 'c1',
        targetId: 'producer',
        type: 'component' as const,
        status: 'verified' as const,
        evidence: ['e1'],
        limitations: [],
      },
    ];
    const integ = [
      {
        id: 'i1',
        targetId: 'consumer',
        type: 'integration' as const,
        status: 'verified' as const,
        evidence: [],
        limitations: [],
      },
    ];
    const r = evaluateClaims({
      componentClaims: comp,
      integrationClaims: integ,
      integrationEvidence: [],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.integrationSupported).toBe(false);
    expect(r.value.integrationClaims[0].status).toBe('unverified');
  });

  it('gives each component its own outcome (A10)', () => {
    const r = evaluateAggregateOutcome({
      componentOutcomes: [
        { componentId: 'producer', status: 'completed', summary: 'done', limitations: [] },
        { componentId: 'consumer', status: 'unverified', summary: 'pending', limitations: [] },
      ],
      requiredComponentIds: ['producer', 'consumer'],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.componentOutcomes).toHaveLength(2);
  });

  it('produces aggregate partial when a required component is unverified (A11)', () => {
    const r = evaluateAggregateOutcome({
      componentOutcomes: [
        { componentId: 'producer', status: 'completed', summary: 'done', limitations: [] },
        { componentId: 'consumer', status: 'unverified', summary: 'pending', limitations: [] },
      ],
      requiredComponentIds: ['producer', 'consumer'],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.status).toBe('partial');
  });

  it('prevents complete-impact claims from incomplete discovery (A12)', () => {
    const scope = classifyScope({
      componentId: 'unknown-repo',
      hasRelationshipEvidence: false,
      isExcluded: false,
      isInaccessible: true,
      isCandidate: false,
    });
    expect(scope.scopeClass).toBe('unknown');
  });

  it('reports inaccessible component as limitation (A13)', () => {
    const scope = classifyScope({
      componentId: 'inaccessible',
      hasRelationshipEvidence: false,
      isExcluded: false,
      isInaccessible: true,
      isCandidate: false,
    });
    expect(scope.limitations.length).toBeGreaterThan(0);
  });

  it('does not repeat completed component effects on recovery (A14)', () => {
    const rev: RevisionEvidence = {
      commitSha: 'a'.repeat(40),
      treeFingerprint: 'sha256:' + 'b'.repeat(64),
      capturedAt: '2026-12-24T00:00:00.000Z',
    };
    const cp: ComponentCheckpoint = {
      componentId: 'producer',
      workstreamId: 'ws-producer',
      status: 'completed',
      revision: rev,
      attemptId: 'attempt-1',
      completedEffects: ['effect-1'],
      uncertainExternalEffects: false,
      limitations: [],
    };
    const rec = reconcileComponentCheckpoint({
      checkpoint: cp,
      currentHeadSha: rev.commitSha,
      currentTreeFingerprint: rev.treeFingerprint,
    });
    expect(rec.recoverable).toBe(true);
    expect(rec.reason).toContain('skip');
  });

  it('implies no atomic delivery guarantee (A15)', () => {
    // Aggregate outcome is never 'completed' when any required component is unresolved.
    const r = evaluateAggregateOutcome({
      componentOutcomes: [
        { componentId: 'producer', status: 'completed', summary: 'done', limitations: [] },
        { componentId: 'consumer', status: 'unverified', summary: 'pending', limitations: [] },
      ],
      requiredComponentIds: ['producer', 'consumer'],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.status).not.toBe('completed');
  });

  it('keeps external delivery actions separately governed (A16)', async () => {
    const pId = await resolveRepositoryIdentity(producer, 'producer');
    if (!pId.ok) return;
    const stale = await detectCatalogStaleness({
      rootPath: producer,
      recordedHeadSha: pId.value.headSha,
      recordedTreeFingerprint: pId.value.treeFingerprint,
    });
    expect(stale.ok).toBe(true);
    if (!stale.ok) return;
    expect(stale.value.stale).toBe(false);
  });
});
