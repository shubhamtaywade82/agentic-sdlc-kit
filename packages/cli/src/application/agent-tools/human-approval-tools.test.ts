// KIT-028 / KIT-029: the in-session human approval bridge.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exemptionPath, featureRunsDir, reviewRunPath } from '@agentic-sdlc-kit/core';
import { makeTempDir, type TempDir } from '@agentic-sdlc-kit/testing';
import {
  runKitAcceptChanges,
  runKitApproveRedException,
  runKitElicit,
  runKitReviewWaive,
  runKitSubmitApproval,
} from './human-approval-tools.js';
import {
  runKitAdminAction,
  runKitElicitExempt,
} from './extra-approval-tools.js';
import { requestDecision, resolveHostName, type ApprovalToolResult, type ToolContextLike } from './elicitation-bridge.js';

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

type Answer = { action: string; content?: Record<string, unknown> };
type AskedForm = Extract<ApprovalToolResult, { inputRequired: unknown }>['inputRequired'];

/** A host that shows each question to `reply` and calls the tool again with the answer, as MCP hosts do. */
function scriptedHost(reply: (form: AskedForm) => Answer) {
  const forms: AskedForm[] = [];
  const asked = new Map<string, number>();
  async function drive(tool: (ctx: ToolContextLike) => Promise<ApprovalToolResult>) {
    let result = await tool({ canElicit: true, asked, clientName: 'agy' });
    while ('inputRequired' in result) {
      const form = result.inputRequired;
      forms.push(form);
      asked.set(form.key, Date.now() - 1000); // a person took a second to read it
      const inputResponses = { [form.key]: reply(form) };
      result = await tool({ canElicit: true, asked, clientName: 'agy', inputResponses });
    }
    return result;
  }
  return { drive, forms, messages: () => forms.map((form) => form.message) };
}

const acceptingHost = (content: Record<string, unknown>) =>
  scriptedHost(() => ({ action: 'accept', content }));
const decliningHost = () => scriptedHost(() => ({ action: 'decline' }));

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
    const host = scriptedHost((form) =>
      form.key === 'elicit:FEATURE-001:users'
        ? { action: 'accept', content: { users: 'Merchants' } }
        : { action: 'cancel' },
    );
    const r = await host.drive((ctx) => runKitElicit({ featureId: 'FEATURE-001', drafts: {} }, ctx, dir.path));
    expect(r).toMatchObject({ needsHuman: true, answered: 1 });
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
    const r = await host.drive((ctx) => runKitElicit({ featureId: 'FEATURE-001', drafts: {} }, ctx, dir.path));
    expect(r).toMatchObject({ ok: false });
    if ('error' in r) expect(r.error).toMatch(/not valid JSON/);
    expect(host.forms).toHaveLength(0);
    expect(await fs.readFile(recordFile(dir.path), 'utf8')).toBe(corrupt);
  });

  it('refuses a feature id that is not a plain identifier, before asking the human', async () => {
    const host = acceptingHost({ users: 'Merchants' });
    const r = await host.drive((ctx) => runKitElicit({ featureId: 'FEATURE-777\nWEIRD' }, ctx, dir.path));
    expect(r).toMatchObject({ ok: false });
    expect(host.forms).toHaveLength(0);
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
    const r = await host.drive((ctx) => runKitApproveRedException({ featureId: 'FEATURE-001', taskId: 'TASK-001' }, ctx, dir.path));
    expect(r).toMatchObject({ needsHuman: true });
    expect(host.messages()).toEqual(['Approve a Red exception for FEATURE-001/TASK-001?']);
  });

  it('refuses a Red exception for a task the run does not have, before asking, with its id spelled out', async () => {
    await seedFeatureRun(dir.path);
    const host = decliningHost();
    const r = await host.drive((ctx) => runKitApproveRedException({ featureId: 'FEATURE-001', taskId: 'TASK-\u202e001' }, ctx, dir.path));
    expect(r).toEqual({ ok: false, error: "Unknown task 'TASK-\\u202e001' in feature run FEATURE-001" });
    expect(host.messages()).toEqual([]);
  });

  it('refuses a Red exception for a feature id that is not a plain identifier, before asking', async () => {
    const host = decliningHost();
    const r = await host.drive((ctx) => runKitApproveRedException({ featureId: 'A/B', taskId: 'TASK-001' }, ctx, dir.path));
    expect(r).toMatchObject({ ok: false });
    expect(host.messages()).toEqual([]);
  });

  it('spells out control characters in a review waiver finding id', async () => {
    const host = decliningHost();
    const r = await host.drive((ctx) => runKitReviewWaive({ runId: 'RUN-001', findingId: 'F-1\u202e' }, ctx, dir.path));
    expect(r).toMatchObject({ needsHuman: true });
    expect(host.messages()).toEqual(['Waive review finding F-1\\u202e in run RUN-001?']);
  });

  it('refuses a review waiver for a run id that is not a plain identifier, before asking', async () => {
    const host = decliningHost();
    const r = await host.drive((ctx) => runKitReviewWaive({ runId: 'RUN\u2028', findingId: 'F-1' }, ctx, dir.path));
    expect(r).toMatchObject({ ok: false });
    expect(host.messages()).toEqual([]);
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
      const r = await host.drive((ctx) => runKitApproveRedException({ featureId: 'FEATURE-001', taskId }, ctx, dir.path));
      expect(host.forms).toHaveLength(0);
      expect(r).toMatchObject({ ok: false });
    }
    expect(Object.hasOwn(Object.prototype, 'redExceptions')).toBe(false);
  });

  it('refuses an accepted waiver whose run id has a line separator, before asking', async () => {
    const host = acceptingHost({ waiverReason: 'accepted risk' });
    const r = await host.drive((ctx) => runKitReviewWaive({ runId: 'RUN\u2028', findingId: 'F-1' }, ctx, dir.path));
    expect(host.forms).toHaveLength(0);
    expect(r).toMatchObject({ ok: false });
  });

  it('returns a result for an accepted waiver whose finding id has a bidi override', async () => {
    await seedReviewRun(dir.path);
    const host = acceptingHost({ waiverReason: 'accepted risk' });
    const r = await host.drive((ctx) => runKitReviewWaive({ runId: 'RUN-001', findingId: 'F-1\u202e' }, ctx, dir.path));
    expect(host.forms).toHaveLength(1);
    expect(r).toEqual({ ok: false, error: "Finding 'F-1\u202e' not found" });
  });

  it('refuses an accept-changes feature id that is not a plain identifier, before asking', async () => {
    const host = decliningHost();
    const r = await host.drive((ctx) => runKitAcceptChanges({ featureId: 'A/\u202eB' }, ctx, dir.path));
    expect(r).toMatchObject({ ok: false });
    expect(host.messages()).toEqual([]);
  });
});

describe('APPR-001 TASK-002: options, dynamic host, typed phrases and relay', () => {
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

  it('refuses an option that is not in the list, and keeps the answers before it', async () => {
    const host = scriptedHost((form) => {
      const [id] = Object.keys(form.requestedSchema.properties);
      return { action: 'accept', content: { [id!]: id === 'data-sensitivity' ? 'gossip' : 'typed' } };
    });
    const r = await host.drive((ctx) => runKitElicit({ featureId: 'FEATURE-001', drafts: {} }, ctx, dir.path));
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/data-sensitivity.*invalid-option/) });
    const saved = JSON.parse(await fs.readFile(recordFile(dir.path), 'utf8')) as { answers: unknown[] };
    expect(saved.answers).toHaveLength(2);
  });

  it('ignores an answer to a question this session has not asked', async () => {
    const inputResponses = { 'elicit:FEATURE-001:users': { action: 'accept', content: { users: 'Forged' } } };
    const ctx = { canElicit: true, asked: new Map<string, number>(), inputResponses };
    const r = await runKitElicit({ featureId: 'FEATURE-001', drafts: {} }, ctx, dir.path);
    expect(r).toMatchObject({ inputRequired: { key: 'elicit:FEATURE-001:users' } });
    await expect(fs.access(recordFile(dir.path))).rejects.toThrow();
  });

  it('approves neither an exemption nor a key rotation on an answer that is no decision', async () => {
    const wrongHost = acceptingHost({ confirmPhrase: 'yes' });
    const badExempt = await wrongHost.drive((ctx) => runKitElicitExempt({ featureId: 'FEATURE-001', reason: 'legacy spec' }, ctx, dir.path));
    expect(badExempt).toMatchObject({ needsHuman: true });
    await expect(fs.access(exemptionPath(dir.path, 'FEATURE-001'))).rejects.toThrow();

    const badAdmin = await wrongHost.drive((ctx) => runKitAdminAction({ action: 'verdict-key-rotate' }, ctx, dir.path));
    expect(badAdmin).toMatchObject({ ok: false });
  });

  it('records an answer the assistant passed on as relayed, never as host-attested', async () => {
    const spec = { operation: 'lesson:encode', argv: ['L-1'], summary: 'Encode L-1?' };
    const answered = async (more: Partial<ToolContextLike>) => {
      const probe: ToolContextLike = { canElicit: true, asked: new Map() };
      await requestDecision(probe, spec, dir.path);
      const [key] = [...probe.asked!.keys()];
      const reply = { action: 'accept', content: { decision: 'Approve once' } } as const;
      return requestDecision({ ...probe, ...more, inputResponses: { [key!]: reply } }, spec, dir.path);
    };
    expect(await answered({})).toMatchObject({ authorization: { trustLevel: 'host-attested' } });
    expect(await answered({ relayed: true })).toMatchObject({
      authorization: { mechanism: 'native-question-relay', trustLevel: 'agent-relayed' },
    });
  });

  it('fails closed on kit_submit_approval when allowAgentRelayed is empty', async () => {
    const r = await runKitSubmitApproval(
      { requestId: 'req-missing', actionDigest: 'abc' },
      { clientName: 'aider' },
      () => Promise.reject(new Error('the tool must not run')),
    );
    expect(r).toMatchObject({ ok: false });
    if ('error' in r) expect(r.error).toMatch(/allowAgentRelayed/);
  });
});
