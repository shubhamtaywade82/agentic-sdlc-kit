// KIT-028 / KIT-029: the in-session human approval bridge.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { featureRunsDir, reviewRunPath } from '@agentic-sdlc-kit/core';
import { makeTempDir, type TempDir } from '@agentic-sdlc-kit/testing';
import {
  runKitAcceptChanges,
  runKitApproveRedException,
  runKitElicit,
  runKitReviewWaive,
} from './human-approval-tools.js';
import {
  runKitAdminAction,
  runKitElicitExempt,
  runKitSubmitApproval,
} from './extra-approval-tools.js';
import { resolveHostName } from './elicitation-bridge.js';

/** A feature run whose only task is TASK-001, so a write path gets past loading the run. */
async function seedFeatureRun(root: string): Promise<void> {
  const state = {
    schemaVersion: 2,
    featureId: 'FEATURE-001',
    createdAt: '2026-12-11T10:00:00.000Z',
    updatedAt: '2026-12-11T10:00:00.000Z',
    tasks: { 'TASK-001': { taskId: 'TASK-001', phase: 'red', records: [] } },
  };
  await fs.mkdir(featureRunsDir(root), { recursive: true });
  await fs.writeFile(path.join(featureRunsDir(root), 'FEATURE-001.json'), JSON.stringify(state));
}

/** A review run with no findings, so a waiver gets past loading the run. */
async function seedReviewRun(root: string): Promise<void> {
  const state = {
    schemaVersion: 1,
    runId: 'RUN-001',
    stage: 'resolve',
    baseRef: 'main',
    headRef: 'HEAD',
    revision: 'abc123',
    files: [],
    createdAt: '2026-12-11T10:00:00.000Z',
    updatedAt: '2026-12-11T10:00:00.000Z',
  };
  await fs.mkdir(path.dirname(reviewRunPath(root, 'RUN-001')), { recursive: true });
  await fs.writeFile(reviewRunPath(root, 'RUN-001'), JSON.stringify(state));
}

const recordFile = (root: string) =>
  path.join(root, 'docs', 'specifications', 'features', 'FEATURE-001', 'ELICITATION.json');

/** A host whose elicitation form returns `content` as an accepted answer. */
function acceptingHost(content: Record<string, unknown>) {
  let asked = 0;
  return {
    get asked() {
      return asked;
    },
    ctx: {
      mcpReq: {
        elicitInput: async () => {
          asked += 1;
          return { action: 'accept', content };
        },
      },
    },
  };
}

/** A host that records each elicitation prompt and declines it. */
function decliningHost() {
  const messages: string[] = [];
  return {
    messages,
    ctx: {
      mcpReq: {
        elicitInput: async (form: unknown) => {
          messages.push((form as { message: string }).message);
          return { action: 'decline' };
        },
      },
    },
  };
}

describe('runKitElicit', () => {
  let dir: TempDir;

  beforeEach(async () => {
    dir = await makeTempDir('kit-approval-elicit-');
    await fs.mkdir(path.join(dir.path, '.ai-kit'), { recursive: true });
    await fs.writeFile(
      path.join(dir.path, '.ai-kit', 'project.yml'),
      'schemaVersion: 1\nname: shop\nstack:\n  - node-typescript\ncommands: {}\n',
    );
  });
  afterEach(async () => dir.cleanup());

  it('records an accepted answer as the user’s when no record exists', async () => {
    const host = acceptingHost({ users: 'Merchants' });
    const r = await runKitElicit({ featureId: 'FEATURE-001' }, host.ctx, dir.path);
    expect(r).toMatchObject({ ok: true });
    const saved = JSON.parse(await fs.readFile(recordFile(dir.path), 'utf8')) as {
      answers: Array<{ questionId: string; source: string }>;
    };
    expect(saved.answers).toEqual([expect.objectContaining({ questionId: 'users', source: 'user' })]);
  });

  it('KIT-029: refuses a corrupt record without asking the human or overwriting it', async () => {
    const corrupt = '{ "schemaVersion": 1, "featureId": "FEATURE-001", "answers": [ {';
    await fs.mkdir(path.dirname(recordFile(dir.path)), { recursive: true });
    await fs.writeFile(recordFile(dir.path), corrupt);

    const host = acceptingHost({ users: 'Merchants' });
    const r = await runKitElicit({ featureId: 'FEATURE-001' }, host.ctx, dir.path);
    expect(r).toMatchObject({ ok: false });
    if ('error' in r) expect(r.error).toMatch(/not valid JSON/);
    expect(host.asked).toBe(0);
    expect(await fs.readFile(recordFile(dir.path), 'utf8')).toBe(corrupt);
  });

  it('refuses a feature id that is not a plain identifier, before asking the human', async () => {
    const host = acceptingHost({ users: 'Merchants' });
    const r = await runKitElicit({ featureId: 'FEATURE-777\nWEIRD' }, host.ctx, dir.path);
    expect(r).toMatchObject({ ok: false });
    expect(host.asked).toBe(0);
    await expect(fs.access(path.join(dir.path, 'docs'))).rejects.toThrow();
  });
});

describe('approval prompts spell out ids that carry control characters', () => {
  let dir: TempDir;

  beforeEach(async () => {
    dir = await makeTempDir('kit-approval-prompt-');
  });
  afterEach(async () => dir.cleanup());

  it('asks about a task the run has', async () => {
    await seedFeatureRun(dir.path);
    const host = decliningHost();
    const r = await runKitApproveRedException({ featureId: 'FEATURE-001', taskId: 'TASK-001' }, host.ctx, dir.path);
    expect(r).toMatchObject({ needsHuman: true });
    expect(host.messages).toEqual(['Approve a Red exception for FEATURE-001/TASK-001?']);
  });

  it('refuses a Red exception for a task the run does not have, before asking, with its id spelled out', async () => {
    await seedFeatureRun(dir.path);
    const host = decliningHost();
    const r = await runKitApproveRedException(
      { featureId: 'FEATURE-001', taskId: 'TASK-\u202e001' },
      host.ctx,
      dir.path,
    );
    expect(r).toEqual({ ok: false, error: "Unknown task 'TASK-\\u202e001' in feature run FEATURE-001" });
    expect(host.messages).toEqual([]);
  });

  it('refuses a Red exception for a feature id that is not a plain identifier, before asking', async () => {
    const host = decliningHost();
    const r = await runKitApproveRedException(
      { featureId: 'A/B', taskId: 'TASK-001' },
      host.ctx,
      dir.path,
    );
    expect(r).toMatchObject({ ok: false });
    expect(host.messages).toEqual([]);
  });

  it('spells out control characters in a review waiver finding id', async () => {
    const host = decliningHost();
    const r = await runKitReviewWaive(
      { runId: 'RUN-001', findingId: 'F-1\u202e' },
      host.ctx,
      dir.path,
    );
    expect(r).toMatchObject({ needsHuman: true });
    expect(host.messages).toEqual(['Waive review finding F-1\\u202e in run RUN-001?']);
  });

  it('refuses a review waiver for a run id that is not a plain identifier, before asking', async () => {
    const host = decliningHost();
    const r = await runKitReviewWaive({ runId: 'RUN\u2028', findingId: 'F-1' }, host.ctx, dir.path);
    expect(r).toMatchObject({ ok: false });
    expect(host.messages).toEqual([]);
  });
});

describe('approval tools with hostile ids return results, not throws', () => {
  let dir: TempDir;

  beforeEach(async () => {
    dir = await makeTempDir('kit-approval-hostile-');
  });
  afterEach(async () => dir.cleanup());

  it('refuses a Red exception for a hostile or inherited task id before asking, and writes nothing', async () => {
    await seedFeatureRun(dir.path);
    for (const taskId of ['A/\u202eB', '__proto__', 'constructor']) {
      const host = acceptingHost({ approvedBy: 'Ana', reason: 'legacy fixture' });
      const r = await runKitApproveRedException({ featureId: 'FEATURE-001', taskId }, host.ctx, dir.path);
      expect(host.asked).toBe(0);
      expect(r).toMatchObject({ ok: false });
    }
    expect(Object.hasOwn(Object.prototype, 'redExceptions')).toBe(false);
  });

  it('refuses an accepted waiver whose run id has a line separator, before asking', async () => {
    const host = acceptingHost({ waiverReason: 'accepted risk' });
    const r = await runKitReviewWaive({ runId: 'RUN\u2028', findingId: 'F-1' }, host.ctx, dir.path);
    expect(host.asked).toBe(0);
    expect(r).toMatchObject({ ok: false });
  });

  it('returns a result for an accepted waiver whose finding id has a bidi override', async () => {
    await seedReviewRun(dir.path);
    const host = acceptingHost({ waiverReason: 'accepted risk' });
    const r = await runKitReviewWaive(
      { runId: 'RUN-001', findingId: 'F-1\u202e' },
      host.ctx,
      dir.path,
    );
    expect(host.asked).toBe(1);
    expect(r).toEqual({ ok: false, error: "Finding 'F-1\u202e' not found" });
  });

  it('refuses an accept-changes feature id that is not a plain identifier, before asking', async () => {
    const host = decliningHost();
    const r = await runKitAcceptChanges({ featureId: 'A/\u202eB' }, host.ctx, dir.path);
    expect(r).toMatchObject({ ok: false });
    expect(host.messages).toEqual([]);
  });
});

describe('APPR-001 TASK-002: dual-era bridge, enum schemas, dynamic host, and relay', () => {
  let dir: TempDir;

  beforeEach(async () => {
    dir = await makeTempDir('kit-appr-002-');
    await fs.mkdir(path.join(dir.path, '.ai-kit'), { recursive: true });
    await fs.writeFile(
      path.join(dir.path, '.ai-kit', 'project.yml'),
      'schemaVersion: 1\nname: shop\nstack:\n  - node-typescript\ncommands: {}\n',
    );
  });
  afterEach(async () => dir.cleanup());

  it('derives host from clientName instead of hardcoding claude-code', () => {
    expect(resolveHostName({ clientName: 'agy' })).toBe('agy');
  });

  it('emits enum options, marks optional questions non-required, and rejects invalid options loudly', async () => {
    let seenSchema: Record<string, unknown> | undefined;
    const ctx = {
      clientName: 'agy',
      mcpReq: {
        elicitInput: async (form: unknown) => {
          seenSchema = (form as { requestedSchema: Record<string, unknown> }).requestedSchema;
          return { action: 'accept', content: { 'data-sensitivity': 'gossip' } };
        },
      },
    };
    const r = await runKitElicit({ featureId: 'FEATURE-001' }, ctx, dir.path);
    const props = (seenSchema?.properties ?? {}) as Record<string, { enum?: string[] }>;
    expect(props['data-sensitivity']?.enum).toContain('credentials');
    expect((seenSchema?.required as string[]) ?? []).not.toContain('api-compat');
    expect(r).toMatchObject({ ok: false });
  });

  it('returns inputRequired payload on 2026-07-28 MRTR era and consumes inputResponses on retry', async () => {
    const first = await runKitElicit({ featureId: 'FEATURE-001' }, { protocolEra: '2026-07-28', clientName: 'agy' }, dir.path);
    expect('inputRequired' in first).toBe(true);
  });

  it('requires typed confirm phrase for high-impact exempt and admin actions', async () => {
    const wrongHost = acceptingHost({ confirmPhrase: 'yes' });
    const badExempt = await runKitElicitExempt(
      { featureId: 'FEATURE-001', reason: 'legacy spec' },
      wrongHost.ctx,
      dir.path,
    );
    expect(badExempt).toMatchObject({ ok: false });

    const badAdmin = await runKitAdminAction({ action: 'verdict-key-rotate' }, wrongHost.ctx, dir.path);
    expect(badAdmin).toMatchObject({ ok: false });
  });

  it('fails closed on kit_submit_approval when allowAgentRelayed is empty', async () => {
    const r = await runKitSubmitApproval(
      { requestId: 'req-missing', actionDigest: 'abc' },
      { clientName: 'aider' },
      dir.path,
    );
    expect(r).toMatchObject({ ok: false });
    if ('error' in r) expect(r.error).toMatch(/allowAgentRelayed/);
  });
});
