// Multiple choice, recommendations and "don't ask again" (ADR-0060 Amendment 8), through a real client,
// because the host's name and its form support reach Kit only there.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeTempDir, type TempDir } from '@agentic-sdlc-kit/testing';
import {
  elicitationRecordPath,
  USE_FOR_FEATURE,
  USE_FOR_SESSION,
  USE_RECOMMENDATION,
} from '@agentic-sdlc-kit/core';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createAgentToolServer } from './mcp-server.js';

const ask = (id: string, options: string[], extra: Record<string, unknown> = {}) => ({
  id,
  prompt: `${id}?`,
  options,
  blocking: true,
  rationale: 'it changes the design',
  evidence: ['spec:1'],
  ...extra,
});
const QUESTIONS = [
  ask('data-kinds', ['personal', 'payment', 'logs'], { multiSelect: true, proposedAnswer: 'logs' }),
  ask('rollout', ['flag', 'all-at-once'], { proposedAnswer: 'flag' }),
  ask('owner', []),
];

interface Asked {
  requestId: string;
  actionDigest: string;
  questions: Array<{ id: string; options: string[]; multiSelect?: boolean; freeText?: boolean }>;
}
type Form = { requestedSchema: { properties: Record<string, { type: string }>; required?: string[] } };
type Reply = { action: 'accept' | 'decline' | 'cancel'; content?: Record<string, string | boolean> };
type Saved = { questionId: string; value: string; relayedBy?: string; fromRecommendation?: string };

describe('clarification choices (ADR-0060 Amendment 8)', () => {
  let dir: TempDir;
  const clients: Client[] = [];

  beforeEach(async () => {
    dir = await makeTempDir('kit-choices-');
    vi.spyOn(os, 'userInfo').mockReturnValue({ ...os.userInfo(), homedir: path.join(dir.path, 'home') });
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    await fs.mkdir(path.join(dir.path, '.ai-kit'), { recursive: true });
    await fs.writeFile(
      path.join(dir.path, '.ai-kit', 'project.yml'),
      'schemaVersion: 1\nname: shop\nstack:\n  - go\ncommands: {}\n',
    );
  });
  afterEach(async () => {
    for (const client of clients.splice(0)) await client.close();
    vi.restoreAllMocks();
    await dir.cleanup();
  });

  /** One MCP session. Without `reply` the host declares no forms. */
  async function host(name: string, reply?: (form: Form) => Reply | Promise<Reply>) {
    const client = new Client({ name, version: '1.0.0' }, { capabilities: reply ? { elicitation: { form: {} } } : {} });
    const forms: Form[] = [];
    if (reply) {
      client.setRequestHandler('elicitation/create', async (request) => {
        const form = request.params as unknown as Form;
        forms.push(form);
        return reply(form);
      });
    }
    const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
    serveStdio(() => createAgentToolServer({ projectRoot: dir.path }), { transport: serverSide });
    await client.connect(clientSide);
    clients.push(client);
    const call = async (tool: string, args: Record<string, unknown>) => {
      const result = await client.callTool({ name: tool, arguments: args });
      const text = (result.content as Array<{ text?: string }>).map((c) => c.text ?? '').join('');
      const isError = result.isError === true;
      return { isError, text, json: isError ? {} : (JSON.parse(text) as Record<string, unknown>) };
    };
    const submit = (asked: Asked, answers: Record<string, string | string[]>) =>
      call('kit_submit_approval', { requestId: asked.requestId, actionDigest: asked.actionDigest, answers });
    /** Saves the agent's proposal, then asks. */
    const elicit = async (featureId = 'FEATURE-001', questions: unknown[] = QUESTIONS) => {
      await call('kit_elicit', { featureId, proposal: { questions, basis: ['spec'] } });
      return call('kit_elicit', { featureId });
    };
    return { call, submit, elicit, forms };
  }

  const asked = (r: { json: Record<string, unknown> }): Asked => {
    expect(r.json).toMatchObject({ needsHuman: true, mode: 'native-question-relay' });
    return r.json['interaction'] as Asked;
  };
  const saved = async (featureId = 'FEATURE-001'): Promise<Saved[]> => {
    const raw = await fs.readFile(elicitationRecordPath(dir.path, featureId), 'utf8');
    return (JSON.parse(raw) as { answers: Saved[] }).answers;
  };
  const values = (answers: Saved[]) => answers.map((a) => [a.questionId, a.value, a.fromRecommendation]);

  describe('in a form', () => {
    it('draws a multiple choice as a box per option and stores what was ticked', async () => {
      const replies: Reply['content'][] = [
        { 'data-kinds__1': true, 'data-kinds__0': true, 'data-kinds__2': false },
        { rollout: 'all-at-once' },
        { owner: 'payments team' },
      ];
      const h = await host('claude-code', () => ({ action: 'accept', content: replies.shift()! }));
      await h.elicit();
      const first = h.forms[0]!.requestedSchema;
      expect(first.properties['data-kinds__0']).toMatchObject({ type: 'boolean', title: 'personal' });
      expect(first.properties['data-kinds__r0']).toMatchObject({ type: 'boolean', title: USE_RECOMMENDATION });
      expect(first.required).toBeUndefined();
      expect(values(await saved())).toEqual([
        ['data-kinds', 'personal,payment', undefined],
        ['rollout', 'all-at-once', undefined],
        ['owner', 'payments team', undefined],
      ]);
    });

    it('records a picked recommendation as one, and offers none where there is none', async () => {
      const replies: Reply['content'][] = [
        { 'data-kinds__r0': true },
        { rollout: USE_RECOMMENDATION },
        { owner: 'me' },
      ];
      const h = await host('claude-code', () => ({ action: 'accept', content: replies.shift()! }));
      await h.elicit();
      expect(values(await saved())).toEqual([
        ['data-kinds', 'logs', 'picked'],
        ['rollout', 'flag', 'picked'],
        ['owner', 'me', undefined],
      ]);
      expect(Object.keys(h.forms[2]!.requestedSchema.properties)).toEqual(['owner']);
    });

    it('offers a shortcut beside a free-text answer', async () => {
      const h = await host('claude-code', () => ({ action: 'accept', content: { owner__r: USE_RECOMMENDATION } }));
      await h.elicit('FEATURE-001', [ask('owner', [], { proposedAnswer: 'payments team' })]);
      expect(Object.keys(h.forms[0]!.requestedSchema.properties)).toEqual(['owner', 'owner__r']);
      expect(values(await saved())).toEqual([['owner', 'payments team', 'picked']]);
    });

    it('stops asking for this feature, but not the next one', async () => {
      let picked = false;
      const h = await host('claude-code', () => {
        const content: Record<string, string | boolean> = picked ? { owner: 'me' } : { 'data-kinds__r1': true };
        picked = true;
        return { action: 'accept', content };
      });
      const done = await h.elicit();
      expect(h.forms).toHaveLength(2);
      expect(values(await saved())).toEqual([
        ['data-kinds', 'logs', 'picked'],
        ['rollout', 'flag', 'unasked'],
        ['owner', 'me', undefined],
      ]);
      expect(done.json['notice']).toContain('rollout = flag');
      await h.elicit('FEATURE-002', [ask('rollout', ['flag', 'all-at-once'], { proposedAnswer: 'flag' })]);
      expect(h.forms).toHaveLength(3);
    });

    it('stops asking for the whole session when that is picked', async () => {
      const h = await host('claude-code', () => ({ action: 'accept', content: { rollout: USE_FOR_SESSION } }));
      const one = [ask('rollout', ['flag', 'all-at-once'], { proposedAnswer: 'flag' })];
      await h.elicit('FEATURE-001', one);
      await h.elicit('FEATURE-002', one);
      expect(h.forms).toHaveLength(1);
      expect(values(await saved('FEATURE-002'))).toEqual([['rollout', 'flag', 'unasked']]);
    });
  });

  describe.each(['cursor-vscode', 'antigravity-client'])('relayed by %s', (name) => {
    it('asks with the assistant, takes a list, and records it as relayed', async () => {
      const h = await host(name);
      const open = asked(await h.elicit());
      expect(open.questions[0]).toMatchObject({
        multiSelect: true,
        options: ['personal', 'payment', 'logs', USE_RECOMMENDATION, USE_FOR_FEATURE, USE_FOR_SESSION],
      });
      asked(await h.submit(open, { 'data-kinds': ['payment', 'personal'] }));
      expect(await saved()).toMatchObject([{ value: 'personal,payment', relayedBy: name }]);
    });

    it('refuses a shortcut mixed with an option, and leaves the question open', async () => {
      const h = await host(name);
      const open = asked(await h.elicit());
      const mixed = await h.submit(open, { 'data-kinds': ['logs', USE_RECOMMENDATION] });
      expect(mixed).toMatchObject({ isError: true });
      expect(await saved()).toEqual([]);
      asked(await h.submit(open, { 'data-kinds': 'payment,logs' }));
    });

    it('applies "don’t ask again" to what has a recommendation, and still asks the rest', async () => {
      const h = await host(name);
      const next = await h.submit(asked(await h.elicit()), { 'data-kinds': USE_FOR_FEATURE });
      expect(asked(next).questions.map((q) => q.id)).toEqual(['owner']);
      expect(next.json['notice']).toContain('rollout = flag');
      expect(await saved()).toMatchObject([
        { value: 'logs', fromRecommendation: 'picked', relayedBy: name },
        { value: 'flag', fromRecommendation: 'unasked', relayedBy: name },
      ]);
    });

    it.each([
      ['kit_admin_action', { action: 'bootstrap' }],
      ['kit_approvals_add', { pattern: '*' }],
      ['kit_review_waive', { runId: 'RUN-1', findingId: 'F-1' }],
    ])('cannot relay %s', async (tool, args) => {
      const h = await host(name);
      expect((await h.call(tool, args)).json).not.toHaveProperty('interaction');
    });
  });

  describe('a form the host turns down unseen', () => {
    it.each([
      ['cursor-vscode', 'decline'],
      ['antigravity-client', 'cancel'],
    ] as const)('%s: the assistant asks instead, and no second form is sent', async (name, action) => {
      const h = await host(name, () => ({ action }));
      const open = asked(await h.elicit());
      asked(await h.submit(open, { 'data-kinds': ['logs'] }));
      expect(h.forms).toHaveLength(1);
    });

    it('a form the user had time to read and declined opens no relay', async () => {
      const h = await host('cursor-vscode', async () => {
        await new Promise((resolve) => setTimeout(resolve, 500));
        return { action: 'decline' };
      });
      const r = await h.elicit();
      expect(r.json).toEqual(expect.objectContaining({ needsHuman: true, reason: 'the user declined' }));
      expect(r.json).not.toHaveProperty('interaction');
    });

    it('does not open a relay for any other host', async () => {
      const h = await host('cursor-cli', () => ({ action: 'decline' }));
      expect((await h.elicit()).json).not.toHaveProperty('interaction');
    });
  });

  it('names the connection when it refuses, so a host that did not match can be reported', async () => {
    const h = await host('some-cursor');
    const refused = await h.call('kit_submit_approval', { requestId: 'req-1', actionDigest: 'abc' });
    expect(refused.text).toContain("this client is 'some-cursor', forms: no");
  });
});
