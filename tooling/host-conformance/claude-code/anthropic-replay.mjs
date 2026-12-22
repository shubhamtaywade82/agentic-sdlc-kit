// tooling/host-conformance/claude-code/anthropic-replay.mjs
//
// Deterministic Anthropic Messages replay server for Claude Code host conformance runs. It REPLAYS a
// fixed script of tool calls and text replies and decides nothing: the host (Claude Code) and the kit
// are real, the model is not. Every step is selected by the number of assistant messages in the
// request, so the script advances one turn at a time; past the end it answers "Script finished.".
// Each request is logged as one JSON line (a summary, not the body) for the conformance runner.
import http from 'node:http';
import fs from 'node:fs';

const FINISHED = { text: 'Script finished.' };

function pickTurn(script, body) {
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const turn = messages.filter((message) => message.role === 'assistant').length;
  return { turn, step: script[turn] ?? FINISHED };
}

// Both the streaming and non-streaming answers are derived here so they cannot drift.
function buildTurn(script, body) {
  const { turn, step } = pickTurn(script, body);
  const tool = typeof step.tool === 'string';
  const stopReason = tool ? 'tool_use' : 'end_turn';
  const contentBlock = tool
    ? { type: 'tool_use', id: `toolu_replay_${turn}`, name: step.tool, input: step.args }
    : { type: 'text', text: step.text };
  return { turn, step, tool, stopReason, contentBlock, model: body.model };
}

function messageHead(turn, model) {
  return {
    id: `msg_replay_${turn}`,
    type: 'message',
    role: 'assistant',
    model,
    content: [],
    stop_reason: null,
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 1 },
  };
}

function blockStart({ tool, contentBlock }) {
  return tool
    ? { type: 'tool_use', id: contentBlock.id, name: contentBlock.name, input: {} }
    : { type: 'text', text: '' };
}

function blockDelta({ tool, step }) {
  return tool
    ? { type: 'input_json_delta', partial_json: JSON.stringify(step.args) }
    : { type: 'text_delta', text: step.text };
}

export function replayTurn(script, body) {
  const built = buildTurn(script, body);
  const events = [
    ['message_start', { type: 'message_start', message: messageHead(built.turn, built.model) }],
    [
      'content_block_start',
      { type: 'content_block_start', index: 0, content_block: blockStart(built) },
    ],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: blockDelta(built) }],
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    [
      'message_delta',
      {
        type: 'message_delta',
        delta: { stop_reason: built.stopReason, stop_sequence: null },
        usage: { output_tokens: 5 },
      },
    ],
    ['message_stop', { type: 'message_stop' }],
  ];
  return { turn: built.turn, step: built.step, events };
}

export function replayMessage(script, body) {
  const { turn, stopReason, contentBlock, model } = buildTurn(script, body);
  return {
    id: `msg_replay_${turn}`,
    type: 'message',
    role: 'assistant',
    model,
    content: [contentBlock],
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 5 },
  };
}

function logEntry(logPath, entry) {
  const line = JSON.stringify({ t: new Date().toISOString(), ...entry });
  fs.appendFileSync(logPath, `${line}\n`);
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function sendError(res, status, type, message) {
  sendJson(res, status, { type: 'error', error: { type, message } });
}

function sendEvents(res, events) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
  for (const [name, data] of events) {
    res.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
  }
  res.end();
}

function collectToolNames(body) {
  return Array.isArray(body.tools) ? body.tools.map((tool) => tool.name) : [];
}

function collectToolResults(messages) {
  return (Array.isArray(messages) ? messages : [])
    .flatMap((message) => (Array.isArray(message.content) ? message.content : []))
    .filter((block) => block?.type === 'tool_result')
    .map((block) => ({
      id: block.tool_use_id,
      isError: block.is_error === true,
      content: (JSON.stringify(block.content) ?? '').slice(0, 4000),
    }));
}

function textBlocks(message) {
  if (typeof message.content === 'string') return [message.content];
  const blocks = Array.isArray(message.content) ? message.content : [];
  return blocks.filter((block) => block?.type === 'text').map((block) => block.text);
}

// Only the user messages after the last answer: on the first turn that is everything the host
// sent, such as a slash command's expanded body, without repeating it on every later turn.
function collectNewUserText(messages) {
  const list = Array.isArray(messages) ? messages : [];
  return list
    .slice(list.findLastIndex((message) => message.role === 'assistant') + 1)
    .filter((message) => message.role === 'user')
    .flatMap(textBlocks)
    .map((text) => text.slice(0, 4000))
    .join('\n');
}

function handleMessages({ script, logPath, req, res, body, path }) {
  const { turn, step } = buildTurn(script, body);
  const stream = body.stream === true;
  logEntry(logPath, {
    kind: 'turn',
    method: req.method,
    path,
    turn,
    step,
    model: body.model,
    stream,
    tools: collectToolNames(body),
    toolResults: collectToolResults(body.messages),
    userText: collectNewUserText(body.messages),
  });
  if (stream) return sendEvents(res, replayTurn(script, body).events);
  return sendJson(res, 200, replayMessage(script, body));
}

function handleRequest({ script, logPath, req, res, raw }) {
  const path = new URL(req.url, 'http://127.0.0.1').pathname;
  let body;
  try {
    body = raw.trim() === '' ? {} : JSON.parse(raw);
  } catch {
    logEntry(logPath, { kind: 'invalid-json', method: req.method, path });
    return sendError(res, 400, 'invalid_request_error', 'anthropic-replay: body is not JSON');
  }
  if (req.method === 'POST' && path === '/v1/messages/count_tokens') {
    logEntry(logPath, { kind: 'count_tokens', method: req.method, path });
    return sendJson(res, 200, { input_tokens: 42 });
  }
  if (req.method === 'POST' && path === '/v1/messages') {
    return handleMessages({ script, logPath, req, res, body, path });
  }
  logEntry(logPath, { kind: 'unhandled', method: req.method, path });
  return sendError(res, 404, 'not_found_error', 'anthropic-replay: unhandled route');
}

export function createReplayServer({ script, logPath }) {
  return http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      handleRequest({ script, logPath, req, res, raw });
    });
  });
}
