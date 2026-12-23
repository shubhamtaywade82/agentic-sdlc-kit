import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createReplayServer, replayResponse } from './responses-replay.mjs';

function body(overrides = {}) {
  return {
    model: 'scripted',
    stream: true,
    input: [
      {
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text: 'hello' }],
      },
    ],
    ...overrides,
  };
}

function startServer(script) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-replay-test-'));
  const logPath = path.join(dir, 'replay.log');
  const server = createReplayServer({ script, logPath });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve({ server, logPath, port: server.address().port }),
    ),
  );
}

test('replayResponse streams the scripted text as Responses API events', () => {
  const { events, response } = replayResponse([{ text: 'first answer' }], body());
  assert.equal(response.status, 'completed');
  assert.equal(response.output[0].content[0].text, 'first answer');
  const types = events.map((event) => event.type);
  assert.deepEqual(types, [
    'response.created',
    'response.output_item.added',
    'response.content_part.added',
    'response.output_text.delta',
    'response.output_text.done',
    'response.content_part.done',
    'response.output_item.done',
    'response.completed',
  ]);
  assert.equal(events.find((event) => event.type === 'response.output_text.delta').delta, 'first answer');
});

test('the script advances with the assistant turns in the request', () => {
  const script = [{ text: 'one' }, { text: 'two' }];
  const second = replayResponse(script, body({
    input: [
      ...body().input,
      { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'one' }] },
    ],
  }));
  assert.equal(second.turn, 1);
  assert.equal(second.step.text, 'two');
  assert.equal(replayResponse(script, body({ input: [] })).step.text, 'one');
});

test('serves SSE responses and logs the request summary', async () => {
  const { server, logPath, port } = await startServer([{ text: 'scripted answer' }]);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/v1/responses`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body({
        input: [
          {
            type: 'message',
            role: 'developer',
            content: [{ type: 'input_text', text: 'KIT_HOST=codex All code changes go through the agentic-sdlc-kit' }],
          },
          { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hello' }] },
        ],
      })),
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/event-stream/);
    const text = await res.text();
    assert.match(text, /"delta":"scripted answer"/);
    const entry = JSON.parse(fs.readFileSync(logPath, 'utf8').trim());
    assert.equal(entry.kind, 'response');
    assert.equal(entry.userText, 'hello');
    assert.equal(entry.hasKitHostCodex, true);
    assert.equal(entry.hasKitProtocol, true);
    assert.equal(entry.stream, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('reports invalid JSON and unhandled routes without serving a script step', async () => {
  const { server, logPath, port } = await startServer([{ text: 'x' }]);
  try {
    const bad = await fetch(`http://127.0.0.1:${port}/v1/responses`, { method: 'POST', body: '{' });
    assert.equal(bad.status, 400);
    const missing = await fetch(`http://127.0.0.1:${port}/v1/other`);
    assert.equal(missing.status, 404);
    const kinds = fs
      .readFileSync(logPath, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line).kind);
    assert.deepEqual(kinds, ['invalid-json', 'unhandled']);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
