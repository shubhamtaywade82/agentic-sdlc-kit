import test from 'node:test';
import assert from 'node:assert/strict';
import { KIT_TOOLS, PROMPT, SCRIPT, sessionVerdicts } from './verdicts.mjs';

function installedEntries() {
  return [
    {
      kind: 'turn',
      method: 'POST',
      path: '/v1beta/models/gemini:streamGenerateContent',
      turn: 0,
      tools: [...KIT_TOOLS, 'read_file'],
      toolResults: [],
      userText: PROMPT,
      hasKitHostGemini: true,
      hasKitProtocol: true,
    },
    {
      kind: 'turn',
      method: 'POST',
      path: '/v1beta/models/gemini:streamGenerateContent',
      turn: 1,
      tools: [...KIT_TOOLS, 'read_file'],
      toolResults: [
        { name: 'mcp_kit_kit_work_route', isError: false, output: '{"governedRun":"fix"}' },
      ],
      userText: PROMPT,
      hasKitHostGemini: true,
      hasKitProtocol: true,
    },
    { kind: 'classifier', method: 'POST', path: '/v1beta/models/x:generateContent' },
  ];
}

function baselineEntries() {
  return [
    {
      kind: 'turn',
      method: 'POST',
      path: '/v1beta/models/gemini:streamGenerateContent',
      turn: 0,
      tools: ['read_file'],
      toolResults: [],
      userText: PROMPT,
      hasKitHostGemini: false,
      hasKitProtocol: false,
    },
  ];
}

test('sessionVerdicts passes when instructions and the kit MCP call reach the model', () => {
  const verdicts = sessionVerdicts({
    code: 0,
    result: { response: 'Script finished.' },
    entries: installedEntries(),
  });
  assert.ok(
    verdicts.every((v) => v.ok),
    verdicts
      .filter((v) => !v.ok)
      .map((v) => `${v.id}: ${v.detail}`)
      .join('\n'),
  );
  assert.ok(verdicts.some((v) => v.id === 'host.loads-instructions'));
  assert.ok(verdicts.some((v) => v.id === 'host.kit-tools-advertised'));
  assert.ok(verdicts.some((v) => v.id === 'host.kit-mcp-call'));
});

test('sessionVerdicts fails when the kit identity is missing from the request', () => {
  const entries = installedEntries();
  entries[0].hasKitHostGemini = false;
  const verdicts = sessionVerdicts({ code: 0, result: { response: 'Script finished.' }, entries });
  assert.equal(verdicts.find((v) => v.id === 'host.loads-instructions').ok, false);
});

test('sessionVerdicts fails when the kit MCP tool is not advertised', () => {
  const entries = installedEntries();
  entries[0].tools = ['read_file'];
  const verdicts = sessionVerdicts({ code: 0, result: { response: 'Script finished.' }, entries });
  assert.equal(verdicts.find((v) => v.id === 'host.kit-tools-advertised').ok, false);
});

test('sessionVerdicts fails when the kit MCP call returns no governed fix route', () => {
  const entries = installedEntries();
  entries[1].toolResults = [{ name: 'mcp_kit_kit_work_route', isError: false, output: '{}' }];
  const verdicts = sessionVerdicts({ code: 0, result: { response: 'Script finished.' }, entries });
  assert.equal(verdicts.find((v) => v.id === 'host.kit-mcp-call').ok, false);
});

test('sessionVerdicts fails when the replay sees an unhandled route', () => {
  const verdicts = sessionVerdicts({
    code: 0,
    result: { response: 'Script finished.' },
    entries: [...installedEntries(), { kind: 'unhandled', method: 'POST', path: '/v1beta/other' }],
  });
  assert.equal(verdicts.find((v) => v.id === 'replay.served-every-request').ok, false);
});

test('sessionVerdicts passes the baseline only when the install is absent', () => {
  const verdicts = sessionVerdicts({
    code: 0,
    result: { response: 'Script finished.' },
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
  assert.ok(verdicts.some((v) => v.id === 'baseline.no-instructions'));
  assert.ok(verdicts.some((v) => v.id === 'baseline.no-kit-tools'));
});

test('sessionVerdicts fails the baseline when the install leaked into it', () => {
  const verdicts = sessionVerdicts({
    code: 0,
    result: { response: 'Script finished.' },
    entries: installedEntries(),
    baseline: true,
  });
  assert.equal(verdicts.find((v) => v.id === 'baseline.no-instructions').ok, false);
  assert.equal(verdicts.find((v) => v.id === 'baseline.no-kit-tools').ok, false);
});

test('SCRIPT starts with the kit route tool call', () => {
  assert.equal(SCRIPT[0].tool, 'mcp_kit_kit_work_route');
});
