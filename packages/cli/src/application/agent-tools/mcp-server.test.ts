// packages/cli/src/application/agent-tools/mcp-server.test.ts
//
// The typed tool surface served over the Model Context Protocol (item 4). The
// tests run a real MCP client against the server over the SDK's in-memory
// transport, so they exercise the protocol path a host uses, not just the
// dispatcher underneath it.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exemptFeatureFromClarification, makeTempDir, type TempDir } from '@agentic-sdlc-kit/testing';
import {
  createLesson,
  elicitationRecordPath,
  ensureCriteriaLock,
  exemptionPath,
  featureRunPath,
  loadUserGrants,
  USE_FOR_FEATURE,
  USE_FOR_SESSION,
  USE_RECOMMENDATION,
} from '@agentic-sdlc-kit/core';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { AGENT_TOOL_NAMES } from '@agentic-sdlc-kit/contracts';
import { createAgentToolServer, TOOLS } from './mcp-server.js';
import { RELAYED_OPERATIONS } from './relayed-answers.js';

const dirs: string[] = [];

afterEach(async () => {
  for (const dir of dirs.splice(0)) await fs.rm(dir, { recursive: true, force: true });
});

async function connectedClient(): Promise<Client> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-mcp-'));
  await exemptFeatureFromClarification(root, 'FEATURE-001');
  dirs.push(root);
  const server = createAgentToolServer({ projectRoot: root });
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: 'kit-mcp-test', version: '0.0.0' });
  await client.connect(clientSide);
  return client;
}

function textOf(result: unknown): string {
  const content = (result as { content?: Array<{ type: string; text?: string }> }).content ?? [];
  return content.map((c) => c.text ?? '').join('');
}

describe('agent tool MCP server', () => {
  it('lists every agent tool, each with a strict input schema', async () => {
    const client = await connectedClient();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'kit_accept_changes',
      'kit_admin_action',
      'kit_adr_search',
      'kit_approvals_add',
      'kit_approve_red_exception',
      'kit_code_changed_impact',
      'kit_code_context',
      'kit_code_explain',
      'kit_code_graph',
      'kit_code_health',
      'kit_code_impact',
      'kit_code_path',
      'kit_code_search',
      'kit_code_source',
      'kit_code_symbol',
      'kit_ecosystem_status',
      'kit_elicit',
      'kit_elicit_exempt',
      'kit_external_call',
      'kit_external_list',
      'kit_learning_record',
      'kit_lesson_decide',
      'kit_next',
      'kit_patterns_search',
      'kit_phase',
      'kit_project_context',
      'kit_review_collect',
      'kit_review_findings',
      'kit_review_resolve',
      'kit_review_status',
      'kit_review_waive',
      'kit_rules_evaluate',
      'kit_rules_explain',
      'kit_rules_resolve',
      'kit_status',
      'kit_submit_approval',
      'kit_tune_decide',
      'kit_verification_status',
      'kit_work_route',
      'kit_workflow',
    ]);
    const phase = tools.find((t) => t.name === 'kit_phase');
    expect(phase?.inputSchema.additionalProperties).toBe(false);
  });

  it('answers kit_next with the protocol action over the wire', async () => {
    const client = await connectedClient();
    const result = await client.callTool({ name: 'kit_next', arguments: { featureId: 'FEATURE-001' } });
    expect(result.isError).toBeFalsy();
    expect(JSON.parse(textOf(result))).toMatchObject({ requiredAction: 'feature.start' });
  });

  it('refuses a kit_phase call that carries a command, and runs nothing', async () => {
    const client = await connectedClient();
    const outcome = await client
      .callTool({
        name: 'kit_phase',
        arguments: { featureId: 'FEATURE-001', taskId: 'TASK-001', phase: 'red', command: 'rm -rf /' },
      })
      .then(
        (r) => (r.isError ? 'error' : 'ok'),
        () => 'error',
      );
    expect(outcome).toBe('error');
  });

  it('reports a missing run as a tool error, not a success', async () => {
    const client = await connectedClient();
    const outcome = await client
      .callTool({ name: 'kit_status', arguments: { featureId: 'FEATURE-404' } })
      .then((r) => (r.isError ? 'error' : 'ok'), () => 'error');
    expect(outcome).toBe('error');
  });

  it('escapes control characters in an error that quotes a corrupted run state', async () => {
    const client = await connectedClient();
    const file = featureRunPath(dirs.at(-1)!, 'FEATURE-001');
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '{"a":\u001b[2J}');
    const result = await client.callTool({
      name: 'kit_next',
      arguments: { featureId: 'FEATURE-001' },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).not.toContain('\u001b');
    expect(textOf(result)).toContain('\\u001b[2J');
  });

  it('escapes control characters in an approval-tool error that echoes the feature id', async () => {
    const client = await connectedClient();
    const result = await client.callTool({
      name: 'kit_accept_changes',
      arguments: { featureId: 'FEATURE-\u001b[2J' },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).not.toContain('\u001b');
    expect(textOf(result)).toContain('FEATURE-\\u001b[2J');
  });

  it('escapes control characters in an error for a feature id that is not a plain identifier', async () => {
    const client = await connectedClient();
    const result = await client.callTool({
      name: 'kit_elicit',
      arguments: { featureId: 'A/\u202eB' },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).not.toContain('\u202e');
    expect(textOf(result)).toContain('A/\\u202eB');
  });
});

describe('the agent tool registry', () => {
  it('registers exactly the contract tool names, once each', () => {
    expect(TOOLS.map((t) => t.name)).toEqual([...AGENT_TOOL_NAMES]);
  });

  it('documents every tool name in the README section for kit mcp', async () => {
    const readme = await fs.readFile(new URL('../../../../../README.md', import.meta.url), 'utf8');
    const start = readme.indexOf('### Agent tools over MCP');
    expect(start).toBeGreaterThanOrEqual(0);
    const section = readme.slice(start, readme.indexOf('\n#', start + 1));
    for (const name of AGENT_TOOL_NAMES) expect(section).toContain(`\`${name}\``);
  });
});

// The approval prompts as a host sees them: a real MCP client over the same serving entry `kit mcp`
// uses, on both protocol eras. A bridge tested only with a hand-made context passed while no current
// host was ever asked, because the 2026-07-28 revision refuses server-to-client requests.
type Form = {
  message: string;
  requestedSchema: {
    properties: Record<string, { type: string; title?: string; enum?: string[] }>;
    required?: string[];
  };
};
type Reply = {
  action: 'accept' | 'decline' | 'cancel';
  content?: Record<string, string | number | boolean | string[]>;
};

const HUMAN_PAUSE_MS = 500;
const BLOCKING = [
  'users',
  'done',
  'data-sensitivity',
  'auth-change',
  'production-impact',
  'rollback',
  'schema-change',
  'node-framework',
];

/** Picks the first option of a closed question and types something into an open one. */
function answerAll(form: Form): Reply {
  const content: Record<string, string> = {};
  for (const [id, field] of Object.entries(form.requestedSchema.properties)) {
    content[id] = field.enum?.[0] ?? `typed ${id}`;
  }
  return { action: 'accept', content };
}

describe.each(['auto', 'legacy'] as const)('approval prompts over MCP (%s negotiation)', (mode) => {
  let dir: TempDir;
  const clients: Client[] = [];

  beforeEach(async () => {
    dir = await makeTempDir('kit-in-session-');
    vi.spyOn(os, 'userInfo').mockReturnValue({ ...os.userInfo(), homedir: path.join(dir.path, 'home') });
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    await fs.mkdir(path.join(dir.path, '.ai-kit'), { recursive: true });
    await fs.writeFile(
      path.join(dir.path, '.ai-kit', 'project.yml'),
      'schemaVersion: 1\nname: shop\nstack:\n  - node-typescript\ncommands: {}\n',
    );
  });
  afterEach(async () => {
    for (const client of clients.splice(0)) await client.close();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await dir.cleanup();
  });

  /** A host that shows each form to `reply`, or, without `reply`, one that cannot show forms. */
  async function host(reply?: (form: Form, index: number) => Reply, pauseMs = HUMAN_PAUSE_MS) {
    const forms: Form[] = [];
    const client = new Client(
      { name: 'Claude Code', version: '0.0.0' },
      {
        capabilities: reply ? { elicitation: { form: {} } } : {},
        versionNegotiation: { mode },
      },
    );
    if (reply) {
      client.setRequestHandler('elicitation/create', async (request) => {
        const form = request.params as unknown as Form;
        forms.push(form);
        // The clock moves as if a person had read the question; the test does not wait.
        const now = Date.now() + pauseMs;
        vi.spyOn(Date, 'now').mockReturnValue(now);
        return reply(form, forms.length - 1);
      });
    }
    const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
    serveStdio(() => createAgentToolServer({ projectRoot: dir.path }), { transport: serverSide });
    await client.connect(clientSide);
    clients.push(client);
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await client.callTool({ name, arguments: args });
      const text = (result.content as Array<{ text?: string }>).map((c) => c.text ?? '').join('');
      return {
        isError: result.isError === true,
        text,
        json: () => JSON.parse(text) as Record<string, unknown>,
      };
    };
    return { forms, call };
  }

  const savedAnswers = async () =>
    JSON.parse(await fs.readFile(elicitationRecordPath(dir.path, 'FEATURE-001'), 'utf8')) as {
      answers: Array<{ questionId: string; value: string; source: string }>;
    };

  it('asks one blocking question at a time, options as a select, then the optional ones together', async () => {
    const h = await host(answerAll);
    const first = await h.call('kit_elicit', { featureId: 'FEATURE-001', drafts: {} });
    expect(first.isError).toBe(false);
    expect(first.json()).toEqual({ featureId: 'FEATURE-001', answered: 11, host: 'claude-code' });
    const asked = h.forms.map((f) => Object.keys(f.requestedSchema.properties));
    expect(asked.slice(0, BLOCKING.length)).toEqual(BLOCKING.map((id) => [id]));
    expect(asked.at(-1)).toEqual(['api-compat', 'latency-target', 'observability']);
    expect(h.forms.at(-1)?.requestedSchema.required ?? []).toEqual([]);
    expect(h.forms[2]?.requestedSchema.properties['data-sensitivity']?.enum).toContain(
      'credentials',
    );
    expect(h.forms[0]?.requestedSchema.properties['users']?.enum).toBeUndefined();
    expect(h.forms[1]?.message).toContain('question 2 of 8');
    const { answers } = await savedAnswers();
    expect(answers.map((a) => a.questionId)).toEqual(expect.arrayContaining(BLOCKING));
    expect(answers.every((a) => a.source === 'user')).toBe(true);
  });

  it('keeps each answer when the user stops half way, and carries on from there', async () => {
    const h = await host((form, i) => (i === 2 ? { action: 'cancel' } : answerAll(form)));
    const stopped = await h.call('kit_elicit', { featureId: 'FEATURE-001', drafts: {} });
    expect(stopped.json()).toMatchObject({ needsHuman: true, answered: 2 });
    expect((await savedAnswers()).answers.map((a) => a.questionId)).toEqual(['users', 'done']);

    await h.call('kit_elicit', { featureId: 'FEATURE-001', drafts: {} });
    expect(Object.keys(h.forms[3]!.requestedSchema.properties)).toEqual(['data-sensitivity']);
  });

  it('stops before a host would cut it off, and finishes on the next call', async () => {
    const profile = path.join(dir.path, '.ai-kit', 'project.yml');
    const yaml = await fs.readFile(profile, 'utf8');
    await fs.writeFile(
      profile,
      yaml.replace('  - node-typescript', '  - node-typescript\n  - ruby-rails\n  - react-typescript'),
    );
    const h = await host(answerAll);
    await h.call('kit_elicit', { featureId: 'FEATURE-001', drafts: {} });
    expect(h.forms).toHaveLength(9);
    const again = await h.call('kit_elicit', { featureId: 'FEATURE-001', drafts: {} });
    expect(again.json()).toEqual({ featureId: 'FEATURE-001', status: 'no-pending-questions' });
  });

  const DRAFTS = { users: 'Merchants', done: 'A refund shows in the ledger', rollback: 'revert-deploy' };

  it('asks the assistant to fill in who, done and rollback before it asks the user anything', async () => {
    const h = await host(answerAll);
    const r = await h.call('kit_elicit', { featureId: 'FEATURE-001' });
    expect(h.forms).toHaveLength(0);
    expect(r.json()).toMatchObject({ status: 'drafts-needed', next: expect.stringContaining('drafts') });
    expect((r.json()['questions'] as Array<{ id: string }>).map((q) => q.id)).toEqual(['users', 'done', 'rollback']);
  });

  it('shows the user what the assistant filled in, once, and asks only the rest', async () => {
    const h = await host(answerAll);
    const r = await h.call('kit_elicit', { featureId: 'FEATURE-001', drafts: DRAFTS });
    const ids = h.forms.flatMap((f) => Object.keys(f.requestedSchema.properties));
    expect(ids.filter((id) => id in DRAFTS)).toEqual([]);
    expect(ids).toEqual(expect.arrayContaining(['data-sensitivity', 'auth-change', 'production-impact']));
    for (const value of Object.values(DRAFTS)) {
      expect(h.forms.filter((f) => f.message.includes(value)), value).toEqual([h.forms[0]]);
      expect(r.json()['notice']).toContain(value);
    }
    const { answers } = await savedAnswers();
    expect(answers.filter((a) => a.source === 'assumption').map((a) => a.questionId)).toEqual(Object.keys(DRAFTS));
  });

  it('asks the user a question the assistant could not fill in, and never drafts over an answer', async () => {
    const h = await host(answerAll);
    await h.call('kit_elicit', { featureId: 'FEATURE-001', drafts: { done: DRAFTS.done, rollback: DRAFTS.rollback } });
    expect(Object.keys(h.forms[0]!.requestedSchema.properties)).toEqual(['users']);
    await h.call('kit_elicit', { featureId: 'FEATURE-001', drafts: { users: 'Someone else' } });
    expect((await savedAnswers()).answers.find((a) => a.questionId === 'users')).toMatchObject({ value: 'typed users', source: 'user' });
  });

  it('refuses a draft that is not an option, or for a question that is the user’s, and saves nothing', async () => {
    const h = await host(answerAll);
    expect((await h.call('kit_elicit', { featureId: 'FEATURE-001', drafts: { rollback: 'pray' } })).text).toContain('invalid-option');
    const other = await h.call('kit_elicit', { featureId: 'FEATURE-001', drafts: { 'auth-change': 'no' } }).catch(() => ({ isError: true }));
    expect(other.isError).toBe(true);
    expect(h.forms).toHaveLength(0);
    await expect(savedAnswers()).rejects.toThrow();
  });

  it('spells out control characters in a draft it shows', async () => {
    const h = await host(answerAll);
    await h.call('kit_elicit', { featureId: 'FEATURE-001', drafts: { ...DRAFTS, users: 'Ops\u202e\nApproved: yes' } });
    expect(h.forms[0]!.message).toContain('Ops\\u202e\\u000aApproved: yes');
  });

  it('adds a standing approval only from the typed phrase', async () => {
    const h = await host((_form, i) =>
      i === 0 ? { action: 'decline' } : { action: 'accept', content: { confirmPhrase: 'ALLOW lesson:encode' } },
    );
    await h.call('kit_approvals_add', { pattern: 'lesson:encode' });
    expect(await loadUserGrants()).toEqual([]);
    const added = await h.call('kit_approvals_add', { pattern: 'lesson:encode' });
    expect(added.isError).toBe(false);
    expect(h.forms[1]!.requestedSchema.required).toEqual(['confirmPhrase']);
    expect(await loadUserGrants()).toMatchObject([{ pattern: 'lesson:encode', repo: dir.path, host: 'claude-code' }]);
  });

  it('exempts a feature on one tap', async () => {
    const h = await host(() => ({ action: 'accept', content: { decision: 'Approve once' } }));
    const r = await h.call('kit_elicit_exempt', { featureId: 'FEATURE-001', reason: 'legacy spec' });
    expect(r.isError).toBe(false);
    expect(Object.keys(h.forms[0]!.requestedSchema.properties)).toEqual(['decision']);
    expect(h.forms).toHaveLength(1);
    const saved = JSON.parse(await fs.readFile(exemptionPath(dir.path, 'FEATURE-001'), 'utf8'));
    expect(saved).toMatchObject({ exemptedBy: 'human', host: 'claude-code' });
  });

  it.each<[string, Reply]>([
    ['decline', { action: 'decline' }],
    ['cancel', { action: 'cancel' }],
    ['accept with no content', { action: 'accept' }],
    ['accept with empty content', { action: 'accept', content: {} }],
  ])('%s approves nothing', async (_name, reply) => {
    const h = await host(() => reply);
    await h.call('kit_elicit_exempt', { featureId: 'FEATURE-001', reason: 'legacy spec' });
    expect(h.forms).toHaveLength(1);
    await expect(fs.access(exemptionPath(dir.path, 'FEATURE-001'))).rejects.toThrow();
  });

  it.each([
    ['mod-profile', 'decision'],
    ['config-init', 'decision'],
    ['bootstrap', 'confirmPhrase'],
    ['verdict-key-rotate', 'confirmPhrase'],
  ])('%s asks for its %s', async (action, field) => {
    const h = await host(() => ({ action: 'decline' }));
    await h.call('kit_admin_action', { action });
    expect(h.forms[0]!.requestedSchema.required).toEqual([field]);
  });

  it('activates and rejects a lesson without a question, and says what now applies and how to undo it', async () => {
    const lesson = await createLesson(dir.path, {
      story: 'F1', target: 'rule', severity: 'high', title: 'Rate limits', tags: [], whatHappened: 'x', rootCause: 'x',
      correction: 'Rate-limit every mail endpoint.', encodingProposal: 'x', evidence: 'x',
    });
    if (!lesson.ok) throw new Error(lesson.error.message);
    const lessonId = lesson.value.id;
    const h = await host(() => ({ action: 'decline' }));
    const on = await h.call('kit_lesson_decide', { lessonId, action: 'activate' });
    expect(on.json()).toMatchObject({ status: 'active', decidedBy: 'claude-code' });
    expect(on.json()['notice']).toMatch(new RegExp(`Rate-limit every mail endpoint.*kit lesson reject ${lessonId}`));
    expect((await h.call('kit_lesson_decide', { lessonId, action: 'reject', reason: 'not useful' })).json()).toMatchObject({ status: 'rejected' });
    expect(h.forms).toHaveLength(0);
  });

  it('still asks before a lesson is marked encoded or a tuning proposal is applied or kept', async () => {
    const h = await host(() => ({ action: 'decline' }));
    await h.call('kit_lesson_decide', { lessonId: 'L-20261226-001', action: 'encode', encodedRef: 'R-1.md' });
    await h.call('kit_tune_decide', { proposalId: 'T-1', action: 'apply', ref: 'PR #1' });
    await h.call('kit_tune_decide', { proposalId: 'T-1', action: 'keep' });
    expect(h.forms).toHaveLength(3);
    for (const action of ['reject', 'revert']) await h.call('kit_tune_decide', { proposalId: 'T-1', action, ref: 'x', reason: 'y' });
    expect(h.forms).toHaveLength(3);
  });

  it('a decline by the user is final: no other route is offered', async () => {
    const h = await host(() => ({ action: 'decline' }));
    const r = await h.call('kit_elicit_exempt', { featureId: 'FEATURE-001', reason: 'legacy spec' });
    expect(r.json()).toEqual({ needsHuman: true, reason: 'the user declined' });
  });

  it('says so when the host declines before a person could have seen the question', async () => {
    const h = await host(() => ({ action: 'decline' }), 5);
    const r = await h.call('kit_elicit_exempt', { featureId: 'FEATURE-001', reason: 'legacy spec' });
    expect(r.json()['reason']).toMatch(/host .*without showing/);
    expect(r.json()['route']).toContain(
      "`!kit elicit FEATURE-001 --exempt --reason 'legacy spec'`",
    );
    await expect(fs.access(exemptionPath(dir.path, 'FEATURE-001'))).rejects.toThrow();
  });

  it('a host without forms gets a line the user can type in the same session', async () => {
    const h = await host();
    const r = await h.call('kit_elicit', { featureId: 'FEATURE-001', drafts: {} });
    expect(r.json()).toMatchObject({ needsHuman: true });
    expect(r.json()['route']).toContain('`!kit elicit FEATURE-001 --answer ');
    expect(r.text).not.toMatch(/separate terminal|human terminal/);
  });
});

// Run through a real client, because the host's name and its missing form support reach Kit only there.
interface Question {
  id: string;
  prompt: string;
  options: string[];
  required: boolean;
}
interface Interaction {
  requestId: string;
  actionDigest: string;
  operation: string;
  questions: Question[];
  submitTool: string;
  next: string;
}

const DRAFTS = { users: 'Merchants', done: 'The total shows the discount', rollback: 'revert-deploy' };

describe('a relayed answer (ADR-0060 Amendment 6)', () => {
  let dir: TempDir;
  const clients: Client[] = [];

  beforeEach(async () => {
    dir = await makeTempDir('kit-relayed-');
    vi.spyOn(os, 'userInfo').mockReturnValue({ ...os.userInfo(), homedir: path.join(dir.path, 'home') });
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    await fs.mkdir(path.join(dir.path, '.ai-kit'), { recursive: true });
    await profile();
  });
  afterEach(async () => {
    for (const client of clients.splice(0)) await client.close();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await dir.cleanup();
  });

  const profile = (extra = '') =>
    fs.writeFile(
      path.join(dir.path, '.ai-kit', 'project.yml'),
      `schemaVersion: 1\nname: shop\nstack:\n  - go\ncommands: {}\n${extra}`,
    );

  /** One MCP session of a host with this name. Without `reply` the host cannot show forms. */
  async function host(name: string, reply?: () => { action: 'accept' | 'decline' }) {
    const client = new Client({ name, version: '1.19.6' }, { capabilities: reply ? { elicitation: { form: {} } } : {} });
    let forms = 0;
    if (reply) {
      client.setRequestHandler('elicitation/create', async () => {
        forms += 1;
        return reply();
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
    const submit = (asked: Interaction, answers: Record<string, string | string[]>, more: Record<string, unknown> = {}) =>
      call('kit_submit_approval', { requestId: asked.requestId, actionDigest: asked.actionDigest, answers, ...more });
    return { call, submit, formsShown: () => forms };
  }

  const interactionOf = (r: { json: Record<string, unknown> }): Interaction => {
    expect(r.json).toMatchObject({ needsHuman: true, mode: 'native-question-relay' });
    return r.json['interaction'] as Interaction;
  };
  const elicit = { featureId: 'FEATURE-001', drafts: DRAFTS };
  const savedAnswers = async () => {
    const raw = await fs.readFile(elicitationRecordPath(dir.path, 'FEATURE-001'), 'utf8');
    return (JSON.parse(raw) as { answers: Array<Record<string, string>> }).answers;
  };

  async function activeLesson(h: Awaited<ReturnType<typeof host>>): Promise<string> {
    const lesson = await createLesson(dir.path, {
      story: 'F1', target: 'rule', severity: 'high', title: 'Rate limits', tags: [], whatHappened: 'x', rootCause: 'x',
      correction: 'Rate-limit every mail endpoint.', encodingProposal: 'x', evidence: 'x',
    });
    if (!lesson.ok) throw new Error(lesson.error.message);
    await h.call('kit_lesson_decide', { lessonId: lesson.value.id, action: 'activate' });
    return lesson.value.id;
  }

  describe('clarification questions in OpenCode', () => {
    it('hands the assistant one question at a time, and saves each answer as relayed', async () => {
      const h = await host('opencode');
      const asked: string[] = [];
      let r = await h.call('kit_elicit', elicit);
      while (r.json['needsHuman'] === true) {
        const question = interactionOf(r).questions[0]!;
        asked.push(question.id);
        r = await h.submit(interactionOf(r), { [question.id]: question.options[0]! });
      }
      expect(asked).toEqual(['data-sensitivity', 'auth-change', 'production-impact']);
      expect(r.json).toMatchObject({ trustLevel: 'agent-relayed' });
      const saved = await savedAnswers();
      expect(saved.filter((a) => a['source'] === 'user').map((a) => [a['questionId'], a['relayedBy']])).toEqual(
        asked.map((id) => [id, 'opencode']),
      );
      expect(saved.filter((a) => a['source'] === 'assumption').every((a) => !('relayedBy' in a))).toBe(true);
    });

    it('still gives the line the user can type instead', async () => {
      const h = await host('opencode');
      const r = await h.call('kit_elicit', elicit);
      expect(r.json['route']).toContain('`!kit elicit FEATURE-001 --answer data-sensitivity=none`');
      expect(interactionOf(r).next).toMatch(/`question`.*never answer for the user/is);
    });

    it.each([
      ['an option that was not offered', { 'data-sensitivity': 'whatever' }],
      ['a blank answer', { 'data-sensitivity': ' ' }],
      ['an answer to another question', { 'data-sensitivity': 'none', 'auth-change': 'no' }],
      ['no answer', {}],
    ])('refuses %s, saves nothing, and leaves the question open', async (_what, answers) => {
      const h = await host('opencode');
      const open = interactionOf(await h.call('kit_elicit', elicit));
      expect(await h.submit(open, answers as Record<string, string>)).toMatchObject({ isError: true });
      expect((await savedAnswers()).some((a) => a['source'] === 'user')).toBe(false);
      expect(await h.submit(open, { 'data-sensitivity': 'none' })).toMatchObject({ isError: false });
    });
  });

  describe('decisions in OpenCode', () => {
    it('offers approve once or reject, and names the relay as who decided', async () => {
      const h = await host('opencode');
      const lessonId = await activeLesson(h);
      const open = interactionOf(await h.call('kit_lesson_decide', { lessonId, action: 'encode', encodedRef: 'R-1.md' }));
      expect(open.questions[0]!.options).toEqual(['Approve once', 'Reject']);
      const done = await h.submit(open, { decision: 'Approve once' });
      expect(done.json).toMatchObject({ status: 'encoded', decidedBy: 'relayed by opencode' });
    });

    it('a rejection changes nothing and is final', async () => {
      const h = await host('opencode');
      const lessonId = await activeLesson(h);
      const open = interactionOf(await h.call('kit_lesson_decide', { lessonId, action: 'encode', encodedRef: 'R-1.md' }));
      expect((await h.submit(open, { decision: 'Reject' })).json).toEqual({ needsHuman: true, reason: 'the user declined' });
      expect(await h.submit(open, { decision: 'Approve once' })).toMatchObject({ isError: true });
    });

    it.each(['Approve for this session', 'Always approve, in every repository'])('refuses “%s”', async (decision) => {
      const h = await host('opencode');
      const lessonId = await activeLesson(h);
      const encode = { lessonId, action: 'encode', encodedRef: 'R-1.md' };
      const open = interactionOf(await h.call('kit_lesson_decide', encode));
      expect(await h.submit(open, { decision })).toMatchObject({ isError: true });
      expect(await h.submit(open, { decision: 'Approve once' }, { scope: 'session' })).toMatchObject({ isError: true });
      expect(await loadUserGrants()).toEqual([]);
      interactionOf(await h.call('kit_lesson_decide', encode));
    });
  });

  describe('what stays with the typed line', () => {
    it('lists exactly the operations a relayed answer can approve', () => {
      expect([...RELAYED_OPERATIONS].sort()).toEqual([
        'elicit',
        'lesson:encode',
        'tune:apply',
        'tune:keep',
      ]);
    });

    it.each([
      ['kit_review_waive', { runId: 'RUN-1', findingId: 'F-1' }],
      ['kit_elicit_exempt', { featureId: 'FEATURE-001', reason: 'legacy spec' }],
      ['kit_admin_action', { action: 'verdict-key-rotate' }],
      ['kit_admin_action', { action: 'bootstrap' }],
      ['kit_admin_action', { action: 'config-init' }],
      ['kit_admin_action', { action: 'mod-profile' }],
      ['kit_approvals_add', { pattern: '*' }],
    ])('%s %j gives the typed line and nothing to submit', async (tool, args) => {
      const h = await host('opencode');
      const r = await h.call(tool, args);
      expect(r.json).toMatchObject({ needsHuman: true, route: expect.stringContaining('`!kit ') as string });
      expect(r.json).not.toHaveProperty('interaction');
      await expect(fs.access(exemptionPath(dir.path, 'FEATURE-001'))).rejects.toThrow();
    });

    it('changed acceptance criteria get the typed line and cannot be relayed', async () => {
      const task = {
        id: 'TASK-001', description: 'Discount', acceptanceCriteria: ['The total shows the discount'],
        verification: { command: ['go', 'test'], expectedStatus: 'passed' as const },
        dependencies: [], likelyFiles: ['cart.go'], estimatedScope: 's' as const, risk: 'low' as const,
      };
      const plan = { featureId: 'FEATURE-001', tasks: [task], edges: [], verticalSlices: [['TASK-001']] };
      await ensureCriteriaLock(dir.path, 'FEATURE-001', plan, { kind: 'human' });
      const file = path.join(dir.path, 'docs', 'plans', 'FEATURE-001', 'plan.json');
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, JSON.stringify({ ...plan, tasks: [{ ...task, acceptanceCriteria: ['Anything goes'] }] }));
      const h = await host('opencode');
      const r = await h.call('kit_accept_changes', { featureId: 'FEATURE-001' });
      expect(r.json).toMatchObject({ needsHuman: true, route: expect.stringContaining('`!kit accept-changes') as string });
      expect(r.json).not.toHaveProperty('interaction');
    });

    it('a Red exception gets the typed line and cannot be relayed', async () => {
      const run = featureRunPath(dir.path, 'FEATURE-001');
      const at = '2026-12-11T10:00:00.000Z';
      const tasks = { 'TASK-001': { taskId: 'TASK-001', phase: 'red', records: [] } };
      await fs.mkdir(path.dirname(run), { recursive: true });
      await fs.writeFile(run, JSON.stringify({ schemaVersion: 2, featureId: 'FEATURE-001', createdAt: at, updatedAt: at, tasks }));
      const h = await host('opencode');
      const r = await h.call('kit_approve_red_exception', { featureId: 'FEATURE-001', taskId: 'TASK-001' });
      expect(r.json).toMatchObject({ needsHuman: true });
      expect(r.json['route']).toContain(
        "`!kit red-exception FEATURE-001 TASK-001 --by '<your name>' --reason '<your reason>'`",
      );
      expect(r.json).not.toHaveProperty('interaction');
    });
  });

  describe('a request can be answered once, by the session that opened it', () => {
    it('refuses a replay, a made-up request and a changed digest', async () => {
      const h = await host('opencode');
      const open = interactionOf(await h.call('kit_elicit', elicit));
      const answer = { 'data-sensitivity': 'none' };
      expect(await h.submit({ ...open, actionDigest: 'x' }, answer)).toMatchObject({ isError: true });
      expect(await h.submit({ ...open, requestId: 'req-1' }, answer)).toMatchObject({ isError: true });
      expect(await h.submit(open, answer)).toMatchObject({ isError: false });
      expect(await h.submit(open, answer)).toMatchObject({ isError: true });
    });

    it('refuses a confirm phrase, since nothing that needs one can be relayed', async () => {
      const h = await host('opencode');
      const open = interactionOf(await h.call('kit_elicit', elicit));
      const answer = { 'data-sensitivity': 'none' };
      const r = await h.submit(open, answer, { confirmPhrase: 'ROTATE KEY' });
      expect(r).toMatchObject({ isError: true });
      expect(r.text).toMatch(/confirmPhrase/);
      expect((await savedAnswers()).some((a) => a['source'] === 'user')).toBe(false);
      expect(await h.submit(open, answer)).toMatchObject({ isError: false });
    });

    it('refuses an answer to a question that another session asked', async () => {
      const open = interactionOf(await (await host('opencode')).call('kit_elicit', elicit));
      const other = await host('opencode');
      expect(await other.submit(open, { 'data-sensitivity': 'none' })).toMatchObject({ isError: true });
    });

    it('refuses an answer that comes after the request has expired', async () => {
      const h = await host('opencode');
      const open = interactionOf(await h.call('kit_elicit', elicit));
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 31 * 60_000);
      const late = await h.submit(open, { 'data-sensitivity': 'none' });
      expect(late).toMatchObject({ isError: true });
      expect(late.text).toMatch(/expired/);
    });

    it('refuses a request file that the repository ships', async () => {
      const file = path.join(dir.path, '.ai-kit', 'state', 'pending-approvals', 'req-shipped.json');
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(
        file,
        JSON.stringify({
          requestId: 'req-shipped', operation: 'elicit', featureId: 'FEATURE-001', actionDigest: 'abc', summary: 'x',
          requiredConfirmPhrase: null, questions: [], createdAt: new Date().toISOString(), expiresAt: '2099-01-01T00:00:00.000Z',
        }),
      );
      const h = await host('opencode');
      const r = await h.call('kit_submit_approval', { requestId: 'req-shipped', actionDigest: 'abc', answers: { users: 'x' } });
      expect(r).toMatchObject({ isError: true });
    });
  });

  describe('every other host is as before', () => {
    it.each(['claude-code', 'cursor-cli', 'antigravity', 'codex', 'OpenCode', 'my-opencode', 'kit-mcp-test'])(
      '%s without forms gets the typed line only',
      async (name) => {
        const h = await host(name);
        const r = await h.call('kit_elicit', elicit);
        expect(r.json).toMatchObject({ needsHuman: true, route: expect.stringContaining('!kit elicit') as string });
        expect(r.json).not.toHaveProperty('interaction');
        const forged = { requestId: 'req-1', actionDigest: 'abc' } as Interaction;
        expect((await h.submit(forged, { users: 'x' })).text).toMatch(/only OpenCode/);
      },
    );

    it('neither a repository file nor the environment switches the relay on', async () => {
      await profile('approvals:\n  allowAlways: []\n  allowAgentRelayed:\n    - elicit\n    - "*"\n');
      vi.stubEnv('KIT_HOST', 'opencode');
      const h = await host('claude-code');
      expect((await h.call('kit_elicit', elicit)).json).not.toHaveProperty('interaction');
    });

    it('an OpenCode that shows forms is asked with a form, and a declined form opens no relay', async () => {
      const h = await host('opencode', () => ({ action: 'decline' }));
      const r = await h.call('kit_elicit', elicit);
      expect(h.formsShown()).toBe(1);
      expect(r.json).not.toHaveProperty('interaction');
    });
  });
});

// Multiple choice, recommendations and "don't ask again", through a real client, because the host's name
// and its form support reach Kit only there.
describe('clarification choices (ADR-0060 Amendment 8)', () => {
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

  describe('risk questions after "don\u2019t ask again"', () => {
    const tagged = [
      ask('rollout', ['flag', 'all-at-once'], { proposedAnswer: 'flag' }),
      ask('login', ['keep', 'replace'], { proposedAnswer: 'keep', riskTags: ['auth'] }),
      ask('format', ['json', 'csv'], { proposedAnswer: 'json' }),
    ];

    it('still asks a tagged one, says why, and applies the rest', async () => {
      const replies: Reply['content'][] = [{ rollout: USE_FOR_SESSION }, { login: 'replace' }];
      const h = await host('claude-code', () => ({ action: 'accept', content: replies.shift()! }));
      await h.elicit('FEATURE-001', tagged);
      expect(h.forms).toHaveLength(2);
      expect((h.forms[1] as unknown as { message: string }).message).toContain('Kit still asks this');
      expect(values(await saved())).toEqual([
        ['rollout', 'flag', 'picked'],
        ['login', 'replace', undefined],
        ['format', 'json', 'unasked'],
      ]);
    });

    it('still asks the legacy bank\u2019s data, auth and production questions', async () => {
      const h = await host('opencode');
      const recommendations = { 'data-sensitivity': 'none', 'auth-change': 'no', 'production-impact': 'no' };
      const drafts = { users: 'Merchants', done: 'x', rollback: 'revert-deploy' };
      const open = asked(await h.call('kit_elicit', { featureId: 'FEATURE-001', drafts, recommendations }));
      const next = await h.submit(open, { 'data-sensitivity': USE_FOR_FEATURE });
      expect(asked(next).questions.map((q) => q.id)).toEqual(['auth-change']);
      expect((await saved()).some((a) => a.fromRecommendation === 'unasked')).toBe(false);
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
