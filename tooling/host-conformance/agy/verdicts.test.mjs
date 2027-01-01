import test from 'node:test';
import assert from 'node:assert/strict';
import { FINISHED, PROMPT, scriptFor, sessionVerdicts } from './verdicts.mjs';

const SKILL_PATH = '/scratch/home/.gemini/skills/agentic-sdlc-kit/SKILL.md';

function installedEntries() {
  const read = {
    name: 'read_file',
    isError: false,
    output: 'All code changes go through the agentic-sdlc-kit. KIT_HOST=agy',
  };
  const mcp = { name: 'call_mcp_tool', isError: false, output: '{"governedRun": "fix"}' };
  const named = {
    name: 'call_mcp_tool',
    isError: true,
    output: "this session has no open question; this client is 'antigravity-client', forms: yes",
  };
  return [
    {
      kind: 'models',
      method: 'GET',
      path: '/v1beta/models',
    },
    {
      kind: 'turn',
      method: 'POST',
      path: '/v1beta/models/gemini:streamGenerateContent',
      turn: 0,
      tools: ['read_file', 'call_mcp_tool'],
      toolResults: [],
      userText: PROMPT,
      hasKitSkillCatalog: true,
    },
    {
      kind: 'turn',
      method: 'POST',
      path: '/v1beta/models/gemini:streamGenerateContent',
      turn: 1,
      tools: ['read_file', 'call_mcp_tool'],
      toolResults: [read],
      userText: PROMPT,
      hasKitSkillCatalog: true,
    },
    {
      kind: 'turn',
      method: 'POST',
      path: '/v1beta/models/gemini:streamGenerateContent',
      turn: 2,
      tools: ['read_file', 'call_mcp_tool'],
      toolResults: [read, mcp],
      userText: PROMPT,
      hasKitSkillCatalog: true,
    },
    {
      kind: 'turn',
      method: 'POST',
      path: '/v1beta/models/gemini:streamGenerateContent',
      turn: 3,
      tools: ['read_file', 'call_mcp_tool'],
      toolResults: [read, mcp, named],
      userText: PROMPT,
      hasKitSkillCatalog: true,
    },
  ];
}

function baselineEntries() {
  return [
    {
      kind: 'models',
      method: 'GET',
      path: '/v1beta/models',
    },
    {
      kind: 'turn',
      method: 'POST',
      path: '/v1beta/models/gemini:streamGenerateContent',
      turn: 0,
      tools: ['read_file', 'call_mcp_tool'],
      toolResults: [],
      userText: PROMPT,
      hasKitSkillCatalog: false,
    },
  ];
}

const result = { response: `${FINISHED}\n` };

test('sessionVerdicts passes when the skill is catalogued, readable and the kit MCP call works', () => {
  const verdicts = sessionVerdicts({ code: 0, result, entries: installedEntries() });
  assert.ok(
    verdicts.every((v) => v.ok),
    verdicts
      .filter((v) => !v.ok)
      .map((v) => `${v.id}: ${v.detail}`)
      .join('\n'),
  );
  assert.ok(verdicts.some((v) => v.id === 'host.loads-skill-catalog'));
  assert.ok(verdicts.some((v) => v.id === 'host.skill-readable'));
  assert.ok(verdicts.some((v) => v.id === 'host.kit-mcp-call'));
  assert.ok(verdicts.some((v) => v.id === 'host.kit-relay-client-name'));
});

test('sessionVerdicts fails when the skill catalog entry is missing', () => {
  const entries = installedEntries();
  entries[1].hasKitSkillCatalog = false;
  const verdicts = sessionVerdicts({ code: 0, result, entries });
  assert.equal(verdicts.find((v) => v.id === 'host.loads-skill-catalog').ok, false);
});

test('sessionVerdicts fails when the read SKILL.md result lacks the kit markers', () => {
  const entries = installedEntries();
  entries[1].toolResults = [{ name: 'read_file', isError: false, output: 'not the skill' }];
  const verdicts = sessionVerdicts({ code: 0, result, entries });
  assert.equal(verdicts.find((v) => v.id === 'host.skill-readable').ok, false);
});

test('sessionVerdicts fails when the kit MCP call returns no governed fix route', () => {
  const entries = installedEntries();
  entries[2].toolResults = [
    entries[2].toolResults[0],
    { name: 'call_mcp_tool', isError: false, output: '{}' },
  ];
  const verdicts = sessionVerdicts({ code: 0, result, entries });
  assert.equal(verdicts.find((v) => v.id === 'host.kit-mcp-call').ok, false);
});

test('sessionVerdicts fails when the replay sees an unhandled route', () => {
  const verdicts = sessionVerdicts({
    code: 0,
    result,
    entries: [...installedEntries(), { kind: 'unhandled', method: 'POST', path: '/v1beta/other' }],
  });
  assert.equal(verdicts.find((v) => v.id === 'replay.served-every-request').ok, false);
});

test('sessionVerdicts passes the baseline only when the install is absent', () => {
  const verdicts = sessionVerdicts({
    code: 0,
    result,
    entries: baselineEntries(),
    baseline: true,
  });
  assert.ok(
    verdicts.every((v) => v.ok),
    verdicts
      .filter((v) => !v.ok)
      .map((v) => `${v.id}: ${v.detail}`)
      .join('\n'),
  );
  assert.ok(verdicts.some((v) => v.id === 'baseline.no-skill-catalog'));
});

test('sessionVerdicts fails the baseline when the install leaked into it', () => {
  const verdicts = sessionVerdicts({
    code: 0,
    result,
    entries: installedEntries(),
    baseline: true,
  });
  assert.equal(verdicts.find((v) => v.id === 'baseline.no-skill-catalog').ok, false);
  assert.equal(verdicts.find((v) => v.id === 'baseline.replay.all-steps')?.ok, false);
});

test('scriptFor reads the installed skill then calls the kit MCP tool lazily', () => {
  const script = scriptFor(SKILL_PATH);
  assert.deepEqual(script[0], { tool: 'read_file', args: { Path: SKILL_PATH } });
  assert.equal(script[1].tool, 'call_mcp_tool');
  assert.equal(script[1].args.ServerName, 'kit');
  assert.equal(script[1].args.ToolName, 'kit_work_route');
  assert.equal(script[2].args.ToolName, 'kit_submit_approval');
  assert.equal(script[3].text, FINISHED);
});
