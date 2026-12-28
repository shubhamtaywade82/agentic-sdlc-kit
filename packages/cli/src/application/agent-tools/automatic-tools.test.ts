// Autonomous mode: plain approvals are decided on cited evidence and logged as automatic; doubt still asks.
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  featureRunsDir,
  recordRedException,
  resolveReviewFinding,
  reviewRunPath,
  tuningProposalsPath,
} from '@agentic-sdlc-kit/core';
// Not an entry point of core, on purpose. The same built module that core itself loads.
import { overrideAutonomySourceForTests } from '../../../../core/dist/approval/autonomy-policy.js';
import { runKitApproveRedException, runKitElicit, runKitReviewWaive } from './human-approval-tools.js';
import { runKitAdminAction, runKitElicitExempt, runKitTuneDecide } from './extra-approval-tools.js';
import type { ApprovalToolResult, ToolContextLike } from './elicitation-bridge.js';

const uid = process.getuid?.() ?? 0;
const basis = { sources: ['docs/adr/ADR-1.md'], reason: 'ADR-1 covers this change' };

let trusted: string;
let repo: string;

const git = (...args: string[]) =>
  execFileSync('git', ['-c', 'user.email=t@example.invalid', '-c', 'user.name=t', ...args], { cwd: repo });

async function put(rel: string, body: string): Promise<void> {
  await fs.mkdir(path.dirname(path.join(repo, rel)), { recursive: true });
  await fs.writeFile(path.join(repo, rel), body);
}

async function turnOn(): Promise<void> {
  const file = path.join(trusted, 'autonomy.json');
  const entry = { path: repo, base: pathToFileURL(path.join(trusted, 'origin.git')).href };
  await fs.writeFile(file, JSON.stringify({ schemaVersion: 1, repositories: [entry] }));
  await fs.chmod(file, 0o644);
}

async function seedRun(records: unknown[] = []): Promise<void> {
  const state = {
    schemaVersion: 2,
    featureId: 'FEATURE-001',
    createdAt: '2026-12-11T10:00:00.000Z',
    updatedAt: '2026-12-11T10:00:00.000Z',
    tasks: { 'TASK-001': { taskId: 'TASK-001', phase: 'red', records } },
  };
  await fs.mkdir(featureRunsDir(repo), { recursive: true });
  await fs.writeFile(path.join(featureRunsDir(repo), 'FEATURE-001.json'), JSON.stringify(state));
}

const runFile = async (): Promise<string> =>
  fs.readFile(path.join(featureRunsDir(repo), 'FEATURE-001.json'), 'utf8');

/** A host that can show forms. Nothing is answered: a first call returns the question, if Kit asks one. */
const host = (): ToolContextLike => ({ canElicit: true, asked: new Map(), declined: new Set(), clientName: 'agy' });

const redException = (input: { basis?: typeof basis | { sources: string[]; reason: string } }, ctx = host()) =>
  runKitApproveRedException({ featureId: 'FEATURE-001', taskId: 'TASK-001', ...input }, ctx, repo);

const asks = (result: ApprovalToolResult): string => {
  if (!('inputRequired' in result)) throw new Error(`Kit did not ask: ${JSON.stringify(result)}`);
  return result.inputRequired.message;
};

beforeEach(async () => {
  trusted = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-tools-etc-'));
  repo = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-tools-repo-'));
  const file = path.join(trusted, 'autonomy.json');
  overrideAutonomySourceForTests({ file, ownerUid: uid, runningUid: uid + 1, allowFileBase: true });
  git('init', '-q', '-b', 'main');
  await put('docs/adr/ADR-1.md', 'config-only changes need no failing test\n');
  await put('.gitignore', '.ai-kit/\n');
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  const remote = path.join(trusted, 'origin.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
  git('push', '-q', remote, 'main');
});
afterEach(async () => {
  overrideAutonomySourceForTests(null);
  await fs.rm(trusted, { recursive: true, force: true });
  await fs.rm(repo, { recursive: true, force: true });
});

describe('a Red exception', () => {
  beforeEach(async () => seedRun());

  it('asks as before while the mode is off, evidence or not', async () => {
    asks(await redException({ basis }));
  });

  it('asks the assistant for its evidence first', async () => {
    await turnOn();
    const result = await redException({});
    expect(result).toMatchObject({ ok: true, value: { status: 'evidence-needed' } });
    expect(await runFile()).not.toContain('redExceptions');
  });

  it('is recorded as automatic, with what it relied on, and never as a person', async () => {
    await turnOn();
    const result = await redException({ basis });
    expect(result).toMatchObject({ ok: true, value: { automatic: true } });
    const saved = JSON.parse(await runFile()) as {
      tasks: Record<string, { redExceptions: Array<{ approvedBy: string; reason: string }> }>;
    };
    expect(saved.tasks['TASK-001']!.redExceptions).toEqual([
      expect.objectContaining({ approvedBy: 'automatic (autonomous mode)', reason: basis.reason }),
    ]);
  });

  it('asks the user, saying why, when no source holds', async () => {
    await turnOn();
    const message = asks(await redException({ basis: { sources: [], reason: 'trust me' } }));
    expect(message).toContain('no source');
    expect(message).toContain('trust me');
  });

  it('asks when the last Red attempt did not pass its check', async () => {
    await turnOn();
    await seedRun([{ phase: 'red', status: 'passed', result: 'PASS', timestamp: '2026-12-11T10:00:00.000Z' }]);
    expect(asks(await redException({ basis }))).toContain('check');
  });

  it('does not decide again what the user declined', async () => {
    await turnOn();
    const ctx = host();
    const first = await redException({ basis: { sources: [], reason: 'trust me' } }, ctx);
    if (!('inputRequired' in first)) throw new Error('Kit did not ask');
    ctx.asked!.set(first.inputRequired.key, Date.now() - 1000);
    const declined = await redException(
      { basis: { sources: [], reason: 'trust me' } },
      { ...ctx, inputResponses: { [first.inputRequired.key]: { action: 'decline' } } },
    );
    expect(declined).toMatchObject({ needsHuman: true });
    asks(await redException({ basis }, ctx));
  });

  it('cannot be recorded by a caller that only says it is the kit', async () => {
    await turnOn();
    const result = await recordRedException({
      projectRoot: repo,
      featureId: 'FEATURE-001',
      taskId: 'TASK-001',
      approvedBy: 'x',
      reason: 'y',
      actor: { kind: 'kit' },
    });
    expect(result.ok).toBe(false);
  });
});

describe('a review waiver', () => {
  const finding = (tool: string, severity: string) => ({
    id: 'F-001',
    severity,
    axis: 'standards',
    classification: 'style',
    adjudication: 'confirmed',
    disposition: 'open',
    tool,
    location: { path: 'docs/adr/ADR-1.md' },
    title: 't',
    scenario: 's',
    impact: 'i',
    evidence: 'e',
    evidenceRefs: [],
    action: 'a',
  });

  async function seedReview(found: unknown, scannerRuns: unknown[] = []): Promise<void> {
    const { computeReviewContentFingerprint } = await import('@agentic-sdlc-kit/core');
    const revision = git('rev-parse', 'HEAD').toString().trim();
    const fingerprint = await computeReviewContentFingerprint(repo, revision);
    if (!fingerprint.ok) throw new Error(fingerprint.error.message);
    const state = {
      schemaVersion: 1,
      runId: 'RUN-001',
      stage: 'resolve',
      baseRef: 'main',
      headRef: 'HEAD',
      revision,
      files: [],
      scannerRuns,
      contentFingerprint: fingerprint.value,
      findings: [found],
      createdAt: '2026-12-11T10:00:00.000Z',
      updatedAt: '2026-12-11T10:00:00.000Z',
    };
    await fs.mkdir(path.dirname(reviewRunPath(repo, 'RUN-001')), { recursive: true });
    await fs.writeFile(reviewRunPath(repo, 'RUN-001'), JSON.stringify(state));
  }
  const waive = () => runKitReviewWaive({ runId: 'RUN-001', findingId: 'F-001', basis }, host(), repo);
  const saved = async (): Promise<string> => fs.readFile(reviewRunPath(repo, 'RUN-001'), 'utf8');

  it('of an assistant’s own finding is automatic and says so', async () => {
    await turnOn();
    await seedReview(finding('agent', 'P1'));
    expect(await waive()).toMatchObject({ ok: true, value: { automatic: true } });
    expect(await saved()).toContain('"waivedBy": "automatic"');
  });

  it('asks for a blocking finding a tool reported', async () => {
    await turnOn();
    await seedReview(finding('eslint', 'P1'));
    asks(await waive());
  });

  it('asks for a blocking security finding, whoever reported it', async () => {
    await turnOn();
    await seedReview({ ...finding('agent', 'P0'), classification: 'security' });
    asks(await waive());
  });

  it('asks when a required scanner did not run', async () => {
    await turnOn();
    await seedReview(finding('agent', 'P2'), [{ scannerId: 'eslint', status: 'skipped', findingCount: 0 }]);
    asks(await waive());
  });

  it('asks when the reviewed content has changed since', async () => {
    await turnOn();
    await seedReview(finding('agent', 'P2'));
    await put('src.txt', 'new\n');
    asks(await waive());
  });

  it('cannot be recorded by a caller that only says it is the kit', async () => {
    await turnOn();
    await seedReview(finding('agent', 'P2'));
    const result = await resolveReviewFinding({
      projectRoot: repo,
      runId: 'RUN-001',
      findingId: 'F-001',
      disposition: 'waived',
      waiverReason: 'because',
      actor: { kind: 'kit' },
    });
    expect(result.ok).toBe(false);
  });
});

describe('keeping a tuning change', () => {
  async function seedProposal(verdict: string): Promise<void> {
    const proposal = {
      schemaVersion: 1,
      id: 'T-20261228-001',
      rule: 'r',
      title: 't',
      metric: 'first_pass_rate',
      severity: 'low',
      target: 'x',
      action: 'y',
      evidence: [],
      status: 'applied',
      createdAt: '2026-12-11T10:00:00.000Z',
      baseline: {},
      evaluation: { at: '2026-12-12T10:00:00.000Z', runsAfter: 5, needed: 5, verdict, recommendation: 'judge manually', guardrailBreaches: [] },
    };
    await fs.mkdir(path.dirname(tuningProposalsPath(repo)), { recursive: true });
    await fs.writeFile(tuningProposalsPath(repo), JSON.stringify([proposal]));
  }
  const keep = () => runKitTuneDecide({ proposalId: 'T-20261228-001', action: 'keep', basis }, host(), repo);

  it('is automatic when its evaluation held', async () => {
    await turnOn();
    await seedProposal('improved');
    expect(await keep()).toMatchObject({ ok: true, value: { status: 'kept', automatic: true } });
  });

  it('asks when the evaluation shows a regression', async () => {
    await turnOn();
    await seedProposal('regressed quality');
    expect(asks(await keep())).toContain('evaluation');
  });
});

describe('what stays a question', () => {
  beforeEach(async () => {
    await put('.ai-kit/project.yml', 'schemaVersion: 1\nname: shop\nstack:\n  - node-typescript\ncommands: {}\n');
    await turnOn();
  });

  it('asks a clarification question, with the assistant’s recommendation', async () => {
    const result = await runKitElicit(
      { featureId: 'FEATURE-001', drafts: { users: 'Merchants', done: 'x', rollback: 'revert-deploy' }, recommendations: { 'data-sensitivity': 'internal' } },
      host(),
      repo,
    );
    expect(asks(result)).toContain('Recommended: internal');
  });

  it('asks before a high-impact admin command', async () => {
    asks(await runKitAdminAction({ action: 'mod-profile', args: ['strict'] }, host(), repo));
  });

  it('asks before a feature skips its clarification questions', async () => {
    asks(await runKitElicitExempt({ featureId: 'FEATURE-001', reason: 'predates the gate' }, host(), repo));
  });
});
