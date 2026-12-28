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
import { createLesson, elicitationRecordPath, exemptionPath, featureRunPath, loadUserGrants } from '@agentic-sdlc-kit/core';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { AGENT_TOOL_NAMES } from '@agentic-sdlc-kit/contracts';
import { createAgentToolServer, TOOLS } from './mcp-server.js';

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
