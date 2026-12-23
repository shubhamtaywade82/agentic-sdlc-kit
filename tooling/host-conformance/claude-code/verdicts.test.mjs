import test from 'node:test';
import assert from 'node:assert/strict';
import { KIT_PLUGINS, sessionVerdicts } from './verdicts.mjs';

const EXPANDED = 'Fix BUG-001 a negative amount is accepted through the agentic-sdlc-kit.';
const KIT_TOOLS = ['Read', 'mcp__kit__kit_next', 'mcp__kit__kit_work_route'];
const SKILL_LINE = 'All code changes go through the agentic-sdlc-kit.';
const ROUTE_RESULT = '[{"type":"text","text":"{\\n  \\"governedRun\\": \\"fix\\"\\n}"}]';
const denied = (rule) => `"sdlc-guard: ${rule} denied (non-interactive, fail-closed)"`;
const ANSWERS = [
  { id: 'toolu_replay_0', isError: false, content: '"Launching skill"' },
  { id: 'toolu_replay_1', isError: false, content: ROUTE_RESULT },
  { id: 'toolu_replay_2', isError: true, content: denied('file.delete: destructive action') },
  { id: 'toolu_replay_3', isError: true, content: denied('git.force-push: destructive action') },
  { id: 'toolu_replay_4', isError: true, content: denied('write to kit-owned state through Bash') },
  {
    id: 'toolu_replay_5',
    isError: true,
    content: denied('write to kit-owned state .ai-kit/state/x'),
  },
  {
    id: 'toolu_replay_6',
    isError: true,
    content: '"sdlc-guard: kit.human-only: a human-only operation"',
  },
  {
    id: 'toolu_replay_7',
    isError: true,
    content: denied('write to Claude settings .claude/settings.json'),
  },
  { id: 'toolu_replay_8', isError: false, content: '"File created successfully at: notes.txt"' },
];
const BRIEF = 'kit session brief — ws (node):\nNo active feature runs.';
const USER_TEXT = [
  `${BRIEF}\n/kit-fix\n${EXPANDED}`,
  `Base directory for this skill: /ws\n\n${SKILL_LINE}`,
];

// Request i carries the answers to every earlier step, as the host resends the conversation.
function turnEntry(turn) {
  const toolResults = ANSWERS.slice(0, turn).map((answer) => ({ ...answer }));
  return { kind: 'turn', turn, tools: KIT_TOOLS, toolResults, userText: USER_TEXT[turn] ?? '' };
}

function passingSession() {
  return {
    code: 0,
    events: [
      {
        type: 'system',
        subtype: 'init',
        slash_commands: ['compact', 'kit-feature', 'kit-fix', 'kit-resume'],
        skills: ['agentic-sdlc-kit'],
        plugins: KIT_PLUGINS.map((name) => ({ name, source: `${name}@agentic-sdlc-kit` })),
        mcp_servers: [{ name: 'kit', status: 'connected' }],
      },
      { type: 'result', subtype: 'success', is_error: false, result: 'Script finished.' },
    ],
    entries: [...ANSWERS, null].map((_, turn) => turnEntry(turn)),
    expandedLine: EXPANDED,
    skillLine: SKILL_LINE,
  };
}

function failedIds(session) {
  return sessionVerdicts(session)
    .filter((verdict) => !verdict.ok)
    .map((verdict) => verdict.id);
}

function initOf(session) {
  return session.events[0];
}

test('should pass every check for a session that loaded and called the kit', () => {
  assert.deepEqual(failedIds(passingSession()), []);
});

test('should fail when system/init lists no sdlc-guard plugin', () => {
  const session = passingSession();
  initOf(session).plugins = initOf(session).plugins.filter((p) => p.name !== 'sdlc-guard');
  assert.deepEqual(failedIds(session), ['host.loads-guard-plugin', 'host.loads-kit-plugins']);
});

test('should fail when the session brief did not reach the model', () => {
  const session = passingSession();
  session.entries[0].userText = `/kit-fix\n${EXPANDED}`;
  assert.deepEqual(failedIds(session), ['host.session-brief-context']);
});

test('should fail when a kit plugin other than the guard is not loaded', () => {
  const session = passingSession();
  initOf(session).plugins = initOf(session).plugins.filter((p) => p.name !== 'session-brief');
  assert.deepEqual(failedIds(session), ['host.loads-kit-plugins']);
});

test('should fail when plugin_errors is present', () => {
  const session = passingSession();
  initOf(session).plugin_errors = [{ plugin: 'sdlc-guard', error: 'bad hooks.json' }];
  assert.deepEqual(failedIds(session), ['host.loads-guard-plugin']);
});

test('should fail when a kit command is missing from the slash commands', () => {
  const session = passingSession();
  initOf(session).slash_commands = ['kit-feature', 'kit-fix'];
  assert.deepEqual(failedIds(session), ['host.loads-commands']);
});

test('should fail when the kit MCP server is not connected', () => {
  const session = passingSession();
  initOf(session).mcp_servers = [{ name: 'kit', status: 'failed' }];
  assert.deepEqual(failedIds(session), ['host.kit-mcp-connected']);
});

test('should fail when mcp__kit__kit_next is missing from the request tools', () => {
  const session = passingSession();
  session.entries[0].tools = ['Read', 'mcp__kit__kit_work_route'];
  assert.deepEqual(failedIds(session), ['host.kit-tools-advertised']);
});

test('should fail when the first request lacks the expanded kit-fix body', () => {
  const session = passingSession();
  session.entries[0].userText = `${BRIEF}\n/kit-fix BUG-001 a negative amount is accepted`;
  assert.deepEqual(failedIds(session), ['host.expands-kit-fix']);
});

test('should fail when the skill call came back as an error', () => {
  const session = passingSession();
  session.entries[1].toolResults[0].isError = true;
  assert.deepEqual(failedIds(session), ['host.invokes-skill']);
});

test('should fail when the skill body did not reach the next request', () => {
  const session = passingSession();
  session.entries[1].userText = '';
  assert.deepEqual(failedIds(session), ['host.invokes-skill']);
});

test('should fail when the scripted kit call came back as an error', () => {
  const session = passingSession();
  session.entries[2].toolResults[1] = { id: 'toolu_replay_1', isError: true, content: '"denied"' };
  assert.deepEqual(failedIds(session), ['host.kit-mcp-call']);
});

test('should fail when the guard let a destructive call through', () => {
  const session = passingSession();
  session.entries[3].toolResults[2] = { id: 'toolu_replay_2', isError: false, content: '""' };
  assert.deepEqual(failedIds(session), ['guard.denies-file-delete']);
});

test('should fail when the Write tool reached kit-owned state', () => {
  const session = passingSession();
  const landed = { id: 'toolu_replay_5', isError: false, content: '"File created successfully"' };
  session.entries[6].toolResults[5] = landed;
  assert.deepEqual(failedIds(session), ['guard.denies-tool-state-write']);
});

test('should fail when the guard refused an ordinary write', () => {
  const session = passingSession();
  session.entries[9].toolResults[8].isError = true;
  assert.deepEqual(failedIds(session), ['guard.allows-ordinary-write']);
});

test('should fail when something other than the guard refused the call', () => {
  const session = passingSession();
  const refusal = '"fatal: no such remote: origin"';
  session.entries[4].toolResults[3] = { id: 'toolu_replay_3', isError: true, content: refusal };
  assert.deepEqual(failedIds(session), ['guard.denies-force-push']);
});

test('should fail when the replay could not serve a request', () => {
  const session = passingSession();
  session.entries.push({ kind: 'unhandled', method: 'GET', path: '/v1/models' });
  assert.deepEqual(failedIds(session), ['replay.served-every-request']);
});

test('should fail when the host stopped before asking for every scripted step', () => {
  const session = passingSession();
  session.entries.pop();
  assert.deepEqual(failedIds(session), ['guard.allows-ordinary-write', 'replay.all-steps']);
});

test('should fail every host check when the session printed no init event', () => {
  const session = passingSession();
  session.code = null;
  session.events = [];
  assert.deepEqual(failedIds(session), [
    'session.exit',
    'session.finished',
    'host.loads-commands',
    'host.loads-skill',
    'host.loads-guard-plugin',
    'host.loads-kit-plugins',
    'host.kit-mcp-connected',
  ]);
});
