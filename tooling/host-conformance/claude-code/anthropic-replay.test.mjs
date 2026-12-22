import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createReplayServer, replayMessage, replayTurn } from './anthropic-replay.mjs';

const MODEL = 'claude-test';
const TOOL_BODY = { model: MODEL, messages: [] };
const TOOL_SCRIPT = [{ tool: 'Read', args: { file_path: '/tmp/x' } }];
const TOOL_BLOCK = {
  type: 'tool_use',
  id: 'toolu_replay_0',
  name: 'Read',
  input: { file_path: '/tmp/x' },
};

function messageStart(turn) {
  return {
    type: 'message_start',
    message: {
      id: `msg_replay_${turn}`,
      type: 'message',
      role: 'assistant',
      model: MODEL,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 1 },
    },
  };
}

function messageDelta(stopReason) {
  return {
    type: 'message_delta',
    delta: { stop_reason: stopReason, stop_sequence: null },
    usage: { output_tokens: 5 },
  };
}

const BLOCK_STOP = ['content_block_stop', { type: 'content_block_stop', index: 0 }];
const MESSAGE_STOP = ['message_stop', { type: 'message_stop' }];

function blockStartEvent(contentBlock) {
  return [
    'content_block_start',
    { type: 'content_block_start', index: 0, content_block: contentBlock },
  ];
}

function blockDeltaEvent(delta) {
  return ['content_block_delta', { type: 'content_block_delta', index: 0, delta }];
}

function parseSse(text) {
  return text
    .trim()
    .split('\n\n')
    .filter(Boolean)
    .map((chunk) => {
      const lines = chunk.split('\n');
      const name = lines.find((line) => line.startsWith('event: ')).slice('event: '.length);
      const data = lines.find((line) => line.startsWith('data: ')).slice('data: '.length);
      return [name, JSON.parse(data)];
    });
}

async function startReplay(t, script) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'anthropic-replay-'));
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

/** Reads the only log entry, checks its timestamp, and returns the rest of it. */
async function readOnlyEntry(logPath) {
  const lines = (await fs.readFile(logPath, 'utf8')).trim().split('\n');
  assert.equal(lines.length, 1);
  const { t: stamp, ...entry } = JSON.parse(lines[0]);
  assert.equal(Number.isNaN(Date.parse(stamp)), false);
  return entry;
}

function postJson(url, body) {
  return fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('should emit the Messages events in order for a tool step', () => {
  const result = replayTurn(TOOL_SCRIPT, TOOL_BODY);
  assert.deepEqual(result, {
    turn: 0,
    step: TOOL_SCRIPT[0],
    events: [
      ['message_start', messageStart(0)],
      blockStartEvent({
        type: 'tool_use',
        id: 'toolu_replay_0',
        name: 'Read',
        input: {},
      }),
      blockDeltaEvent({ type: 'input_json_delta', partial_json: '{"file_path":"/tmp/x"}' }),
      BLOCK_STOP,
      ['message_delta', messageDelta('tool_use')],
      MESSAGE_STOP,
    ],
  });
});

test('should end a text step with stop_reason end_turn', () => {
  const script = [{ text: 'All done.' }];
  const result = replayTurn(script, TOOL_BODY);
  assert.deepEqual(result.events, [
    ['message_start', messageStart(0)],
    blockStartEvent({ type: 'text', text: '' }),
    blockDeltaEvent({ type: 'text_delta', text: 'All done.' }),
    BLOCK_STOP,
    ['message_delta', messageDelta('end_turn')],
    MESSAGE_STOP,
  ]);
});

test('should pick the step by the number of assistant messages in the request', () => {
  const script = [{ text: 'zero' }, { text: 'one' }, { tool: 'Bash', args: { command: 'ls' } }];
  const body = {
    model: MODEL,
    messages: [
      { role: 'user', content: 'start' },
      { role: 'assistant', content: 'first' },
      { role: 'user', content: 'next' },
      { role: 'assistant', content: 'second' },
      { role: 'user', content: 'again' },
    ],
  };
  const result = replayTurn(script, body);
  assert.equal(result.turn, 2);
  assert.deepEqual(result.step, script[2]);
  assert.equal(result.events[0][1].message.id, 'msg_replay_2');
  assert.equal(result.events[1][1].content_block.id, 'toolu_replay_2');
  assert.equal(result.events[4][1].delta.stop_reason, 'tool_use');
});

test('should answer "Script finished." when the script has no step for the turn', () => {
  const script = [{ text: 'only' }];
  const body = {
    model: MODEL,
    messages: [{ role: 'assistant', content: 'only' }],
  };
  const result = replayTurn(script, body);
  assert.equal(result.turn, 1);
  assert.deepEqual(result.step, { text: 'Script finished.' });
  assert.deepEqual(result.events[2][1].delta, { type: 'text_delta', text: 'Script finished.' });
  assert.equal(result.events[4][1].delta.stop_reason, 'end_turn');
});

test('should return the same tool call without streaming when stream is false', async (t) => {
  const { baseUrl } = await startReplay(t, TOOL_SCRIPT);
  const body = { model: MODEL, stream: false, messages: [] };
  const res = await postJson(`${baseUrl}/v1/messages`, body);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), replayMessage(TOOL_SCRIPT, body));
  assert.deepEqual(replayMessage(TOOL_SCRIPT, body), {
    id: 'msg_replay_0',
    type: 'message',
    role: 'assistant',
    model: MODEL,
    content: [TOOL_BLOCK],
    stop_reason: 'tool_use',
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 5 },
  });
});

test('should stream server-sent events when POST /v1/messages carries ?beta=true', async (t) => {
  const { baseUrl } = await startReplay(t, TOOL_SCRIPT);
  const body = { model: MODEL, stream: true, messages: [] };
  const res = await postJson(`${baseUrl}/v1/messages?beta=true`, body);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^text\/event-stream\b/);
  assert.deepEqual(parseSse(await res.text()), replayTurn(TOOL_SCRIPT, body).events);
});

test('should answer count_tokens with input_tokens', async (t) => {
  const { baseUrl, logPath } = await startReplay(t, []);
  const res = await postJson(`${baseUrl}/v1/messages/count_tokens`, {
    model: MODEL,
    messages: [{ role: 'user', content: 'hi' }],
  });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { input_tokens: 42 });
  assert.deepEqual(await readOnlyEntry(logPath), {
    kind: 'count_tokens',
    method: 'POST',
    path: '/v1/messages/count_tokens',
  });
});

test('should answer an unknown route with 404 and log it as unhandled', async (t) => {
  const { baseUrl, logPath } = await startReplay(t, []);
  const res = await postJson(`${baseUrl}/v1/unknown?x=1`, { model: MODEL });
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), {
    type: 'error',
    error: { type: 'not_found_error', message: 'anthropic-replay: unhandled route' },
  });
  assert.deepEqual(await readOnlyEntry(logPath), {
    kind: 'unhandled',
    method: 'POST',
    path: '/v1/unknown',
  });
});

test('should answer a body that is not JSON with 400 and log it as invalid-json', async (t) => {
  const { baseUrl, logPath } = await startReplay(t, []);
  const res = await fetch(`${baseUrl}/v1/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{not json',
  });
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), {
    type: 'error',
    error: { type: 'invalid_request_error', message: 'anthropic-replay: body is not JSON' },
  });
  assert.deepEqual(await readOnlyEntry(logPath), {
    kind: 'invalid-json',
    method: 'POST',
    path: '/v1/messages',
  });
});

test('should log each turn with its tool names, tool results and new user text', async (t) => {
  const script = [{ text: 'first' }, { tool: 'Bash', args: { command: 'ls' } }];
  const { baseUrl, logPath } = await startReplay(t, script);
  const body = {
    model: MODEL,
    stream: true,
    tools: [
      { name: 'Write', input_schema: {} },
      { name: 'Bash', input_schema: {} },
    ],
    messages: [
      { role: 'user', content: [{ type: 'text', text: 'go' }] },
      {
        role: 'assistant',
        content: [{ type: 'tool_use', id: 'toolu_a', name: 'Write', input: {} }],
      },
      {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 'toolu_a', content: 'ok' },
          {
            type: 'tool_result',
            tool_use_id: 'toolu_b',
            is_error: true,
            content: [{ type: 'text', text: 'boom' }],
          },
          { type: 'text', text: 'carry on' },
        ],
      },
      { role: 'user', content: 'x'.repeat(4100) },
    ],
  };
  const res = await postJson(`${baseUrl}/v1/messages`, body);
  assert.equal(res.status, 200);
  assert.deepEqual(await readOnlyEntry(logPath), {
    kind: 'turn',
    method: 'POST',
    path: '/v1/messages',
    turn: 1,
    step: script[1],
    model: MODEL,
    stream: true,
    tools: ['Write', 'Bash'],
    toolResults: [
      { id: 'toolu_a', isError: false, content: '"ok"' },
      { id: 'toolu_b', isError: true, content: '[{"type":"text","text":"boom"}]' },
    ],
    userText: `carry on\n${'x'.repeat(4000)}`,
  });
});
