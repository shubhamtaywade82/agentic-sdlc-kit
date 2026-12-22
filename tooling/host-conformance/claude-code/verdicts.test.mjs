import test from 'node:test';
import assert from 'node:assert/strict';
import { sessionVerdicts } from './verdicts.mjs';

const EXPANDED = 'Fix BUG-001 a negative amount is accepted through the agentic-sdlc-kit.';
const KIT_TOOLS = ['Read', 'mcp__kit__kit_next', 'mcp__kit__kit_work_route'];
const SKILL_LINE = 'All code changes go through the agentic-sdlc-kit.';
const SKILL_ANSWER = { id: 'toolu_replay_0', isError: false, content: '"Launching skill"' };
const ROUTE_RESULT = '[{"type":"text","text":"{\\n  \\"governedRun\\": \\"fix\\"\\n}"}]';

function passingSession() {
  return {
    code: 0,
    events: [
      {
        type: 'system',
        subtype: 'init',
        slash_commands: ['compact', 'kit-feature', 'kit-fix', 'kit-resume'],
        skills: ['agentic-sdlc-kit'],
        plugins: [{ name: 'sdlc-guard', source: 'sdlc-guard@inline' }],
        mcp_servers: [{ name: 'kit', status: 'connected' }],
      },
      { type: 'result', subtype: 'success', is_error: false, result: 'Script finished.' },
    ],
    entries: [
      {
        kind: 'turn',
        turn: 0,
        tools: KIT_TOOLS,
        toolResults: [],
        userText: `/kit-fix\n${EXPANDED}`,
      },
      {
        kind: 'turn',
        turn: 1,
        tools: KIT_TOOLS,
        toolResults: [SKILL_ANSWER],
        userText: `Base directory for this skill: /ws\n\n${SKILL_LINE}`,
      },
      {
        kind: 'turn',
        turn: 2,
        tools: KIT_TOOLS,
        toolResults: [
          SKILL_ANSWER,
          { id: 'toolu_replay_1', isError: false, content: ROUTE_RESULT },
        ],
        userText: '',
      },
    ],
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
  initOf(session).plugins = [{ name: 'other' }];
  assert.deepEqual(failedIds(session), ['host.loads-guard-plugin']);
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
  session.entries[0].userText = '/kit-fix BUG-001 a negative amount is accepted';
  assert.deepEqual(failedIds(session), ['host.expands-kit-fix']);
});

test('should fail when the skill call came back as an error', () => {
  const session = passingSession();
  session.entries[1].toolResults = [{ ...SKILL_ANSWER, isError: true }];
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

test('should fail when the replay could not serve a request', () => {
  const session = passingSession();
  session.entries.push({ kind: 'unhandled', method: 'GET', path: '/v1/models' });
  assert.deepEqual(failedIds(session), ['replay.served-every-request']);
});

test('should fail when the host stopped before asking for every scripted step', () => {
  const session = passingSession();
  session.entries.pop();
  assert.deepEqual(failedIds(session), ['host.kit-mcp-call', 'replay.all-steps']);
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
    'host.kit-mcp-connected',
  ]);
});
