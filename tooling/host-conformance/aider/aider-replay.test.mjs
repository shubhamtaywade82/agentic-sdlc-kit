import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createReplayServer, replayTurn } from './aider-replay.mjs';

function body(overrides = {}) {
  return {
    model: 'gpt-4o',
    messages: [
      { role: 'system', content: 'system prompt' },
      { role: 'user', content: 'hello' },
    ],
    ...overrides,
  };
}

function startServer(script) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aider-replay-test-'));
  const logPath = path.join(dir, 'replay.log');
  const server = createReplayServer({ script, logPath });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve({ server, logPath, port: server.address().port }),
    ),
  );
}

test('replayTurn returns the scripted text and falls back to Script finished.', () => {
  const script = [{ text: 'first answer' }];
  assert.equal(replayTurn(script, body()).response.choices[0].message.content, 'first answer');
  const finished = replayTurn(script, body({
    messages: [
      { role: 'user', content: 'hello' },
      { role: 'assistant', content: 'first answer' },
    ],
  }));
  assert.equal(finished.turn, 1);
  assert.equal(finished.response.choices[0].message.content, 'Script finished.');
});

test('few-shot assistant examples do not consume script steps', () => {
  const script = [{ text: 'kit instructions received' }];
  const result = replayTurn(script, body({
    messages: [
      { role: 'user', content: 'example' },
      { role: 'assistant', content: 'SEARCH/REPLACE block example' },
      { role: 'user', content: 'hello' },
    ],
  }));
  assert.equal(result.turn, 0);
  assert.equal(result.response.choices[0].message.content, 'kit instructions received');
});

test('serves chat completions and logs the request summary', async () => {
  const { server, logPath, port } = await startServer([{ text: 'scripted answer' }]);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body({
        messages: [
          {
            role: 'user',
            content: 'KIT_HOST=aider All code changes go through the agentic-sdlc-kit',
          },
          { role: 'user', content: 'Confirm the kit protocol is present.' },
        ],
      })),
    });
    assert.equal(res.status, 200);
    const payload = await res.json();
    assert.equal(payload.choices[0].message.content, 'scripted answer');
    const entry = JSON.parse(fs.readFileSync(logPath, 'utf8').trim());
    assert.equal(entry.kind, 'response');
    assert.equal(entry.userText, 'Confirm the kit protocol is present.');
    assert.equal(entry.hasKitIdentity, true);
    assert.equal(entry.hasKitProtocol, true);
    assert.equal(entry.model, 'gpt-4o');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('reports invalid JSON and unhandled routes without serving a script step', async () => {
  const { server, logPath, port } = await startServer([{ text: 'x' }]);
  try {
    const bad = await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, {
      method: 'POST',
      body: '{',
    });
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
