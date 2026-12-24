import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createReplayServer, replayCandidate, replayTurn } from './gemini-replay.mjs';

const MODEL = 'gemini-test';
const TOOL = { tool: 'mcp_kit_kit_work_route', args: { text: 'fix bug' } };
const BODY = {
  contents: [{ role: 'user', parts: [{ text: 'go' }] }],
  generationConfig: { responseMimeType: 'text/plain' },
};

function parseSse(text) {
  return text
    .trim()
    .split('\n\n')
    .filter(Boolean)
    .map((chunk) => JSON.parse(chunk.replace(/^data: /, '')));
}

async function startReplay(t, script) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gemini-replay-'));
  const logPath = path.join(dir, 'log.jsonl');
  const server = createReplayServer({ script, logPath });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(dir, { recursive: true, force: true });
  });
  return { baseUrl, logPath };
}

async function readEntries(logPath) {
  const lines = (await fs.readFile(logPath, 'utf8')).trim().split('\n').filter(Boolean);
  return lines.map((line) => {
    const { t: stamp, ...entry } = JSON.parse(line);
    assert.equal(Number.isNaN(Date.parse(stamp)), false);
    return entry;
  });
}

function postJson(url, body) {
  return fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('replayTurn picks the step by the number of model turns in contents', () => {
  const script = [{ text: 'zero' }, { ...TOOL }];
  const body = {
    contents: [
      { role: 'user', parts: [{ text: 'start' }] },
      { role: 'model', parts: [{ text: 'first' }] },
      { role: 'user', parts: [{ text: 'next' }] },
    ],
  };
  const result = replayTurn(script, body);
  assert.equal(result.turn, 1);
  assert.deepEqual(result.step, script[1]);
});

test('replayCandidate answers a function call step and the trailing FINISHED text', () => {
  const call = replayCandidate([TOOL], BODY, MODEL);
  assert.deepEqual(call.response.candidates[0].content.parts, [
    { functionCall: { name: TOOL.tool, args: TOOL.args } },
  ]);
  const finishedBody = {
    contents: [
      { role: 'user', parts: [{ text: 'go' }] },
      { role: 'model', parts: [{ functionCall: { name: TOOL.tool, args: TOOL.args } }] },
    ],
    generationConfig: BODY.generationConfig,
  };
  const finished = replayCandidate([TOOL], finishedBody, MODEL);
  assert.deepEqual(finished.response.candidates[0].content.parts, [{ text: 'Script finished.' }]);
});

test('replayTurn answers the router classifier without consuming a script step', () => {
  const body = {
    contents: [{ role: 'user', parts: [{ text: 'score me' }] }],
    generationConfig: { responseMimeType: 'application/json' },
  };
  const result = replayTurn(SCRIPT, body);
  assert.equal(result.classifier, true);
  assert.equal(result.turn, -1);
  assert.deepEqual(result.step, { classifier: true });
});

const SCRIPT = [{ ...TOOL }, { text: 'Script finished.' }];

test('should stream a function call over SSE', async (t) => {
  const { baseUrl } = await startReplay(t, SCRIPT);
  const res = await postJson(
    `${baseUrl}/v1beta/models/${MODEL}:streamGenerateContent?alt=sse`,
    BODY,
  );
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^text\/event-stream\b/);
  const frames = parseSse(await res.text());
  assert.deepEqual(frames[0].candidates[0].content.parts, [
    { functionCall: { name: TOOL.tool, args: TOOL.args } },
  ]);
});

test('should answer the router classifier as JSON text', async (t) => {
  const { baseUrl, logPath } = await startReplay(t, SCRIPT);
  const body = { ...BODY, generationConfig: { responseMimeType: 'application/json' } };
  const res = await postJson(`${baseUrl}/v1beta/models/${MODEL}:generateContent`, body);
  assert.equal(res.status, 200);
  const json = await res.json();
  const score = JSON.parse(json.candidates[0].content.parts[0].text);
  assert.equal(typeof score.complexity_score, 'number');
  assert.deepEqual(await readEntries(logPath), [
    {
      kind: 'classifier',
      method: 'POST',
      path: `/v1beta/models/${MODEL}:generateContent`,
      model: MODEL,
      stream: false,
    },
  ]);
});

test('should log each turn with tools, tool results, markers and user text', async (t) => {
  const { baseUrl, logPath } = await startReplay(t, SCRIPT);
  const body = {
    systemInstruction: {
      parts: [{ text: 'KIT_HOST=gemini All code changes go through the agentic-sdlc-kit' }],
    },
    contents: [
      { role: 'user', parts: [{ text: 'first prompt' }] },
      {
        role: 'model',
        parts: [{ functionCall: { name: TOOL.tool, args: TOOL.args } }],
      },
      {
        role: 'user',
        parts: [
          { functionResponse: { name: TOOL.tool, response: { output: '{"governedRun":"fix"}' } } },
          { text: 'carry on' },
        ],
      },
    ],
    tools: [{ functionDeclarations: [{ name: 'mcp_kit_kit_next' }, { name: TOOL.tool }] }],
  };
  const res = await postJson(`${baseUrl}/v1beta/models/${MODEL}:generateContent`, body);
  assert.equal(res.status, 200);
  assert.deepEqual(await (await res.json()).candidates[0].content.parts, [
    { text: 'Script finished.' },
  ]);
  const [entry] = await readEntries(logPath);
  assert.equal(entry.kind, 'turn');
  assert.equal(entry.turn, 1);
  assert.equal(entry.stream, false);
  assert.equal(entry.hasKitHostGemini, true);
  assert.equal(entry.hasKitProtocol, true);
  assert.equal(entry.userText, 'carry on');
  assert.deepEqual(entry.tools, ['mcp_kit_kit_next', TOOL.tool]);
  assert.deepEqual(entry.toolResults, [
    { name: TOOL.tool, isError: false, output: '{"governedRun":"fix"}' },
  ]);
});

test('should answer countTokens and log it', async (t) => {
  const { baseUrl, logPath } = await startReplay(t, []);
  const res = await postJson(`${baseUrl}/v1beta/models/${MODEL}:countTokens`, {
    contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
  });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { totalTokens: 42 });
  assert.deepEqual(await readEntries(logPath), [
    { kind: 'count_tokens', method: 'POST', path: `/v1beta/models/${MODEL}:countTokens` },
  ]);
});

test('should answer an unknown route with 404 and log it as unhandled', async (t) => {
  const { baseUrl, logPath } = await startReplay(t, []);
  const res = await postJson(`${baseUrl}/v1beta/unknown`, {});
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error.status, 'NOT_FOUND');
  assert.deepEqual(await readEntries(logPath), [
    { kind: 'unhandled', method: 'POST', path: '/v1beta/unknown' },
  ]);
});

test('should answer a body that is not JSON with 400 and log it as invalid-json', async (t) => {
  const { baseUrl, logPath } = await startReplay(t, []);
  const res = await fetch(`${baseUrl}/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{not json',
  });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error.status, 'INVALID_ARGUMENT');
  assert.deepEqual(await readEntries(logPath), [
    { kind: 'invalid-json', method: 'POST', path: `/v1beta/models/${MODEL}:generateContent` },
  ]);
});
