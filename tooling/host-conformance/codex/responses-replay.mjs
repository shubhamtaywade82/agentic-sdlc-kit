// tooling/host-conformance/codex/responses-replay.mjs
//
// Deterministic OpenAI Responses API replay server for Codex host conformance runs. It REPLAYS a
// fixed script of text replies and decides nothing: the host (Codex CLI) and the kit are real, the
// model is not. Every step is selected by the number of assistant messages in the request, so the
// script advances one turn at a time; past the end it answers "Script finished.".
// Each request is logged as one JSON line (a summary, not the body) for the conformance runner.
import http from 'node:http';
import fs from 'node:fs';

const FINISHED = { text: 'Script finished.' };

function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter((part) => part && typeof part.text === 'string')
    .map((part) => part.text)
    .join('\n');
}

function turnOf(body) {
  const items = Array.isArray(body.input) ? body.input : [];
  return items.filter((item) => item?.role === 'assistant').length;
}

function lastUserText(body) {
  const items = Array.isArray(body.input) ? body.input : [];
  const users = items.filter((item) => item?.role === 'user');
  return textOf(users.at(-1)?.content).slice(0, 2000);
}

/** The scripted answer for this request: turn number, step and the response object. */
export function replayTurn(script, body) {
  const turn = turnOf(body);
  const step = script[turn] ?? FINISHED;
  const model = typeof body.model === 'string' ? body.model : 'scripted';
  return { turn, step, model };
}

function messageItem(id, text, status) {
  return {
    id,
    type: 'message',
    status,
    role: 'assistant',
    content: status === 'completed' ? [{ type: 'output_text', text, annotations: [] }] : [],
  };
}

/** A complete Responses API object for the scripted step, and the SSE events that stream it. */
export function replayResponse(script, body) {
  const { turn, step, model } = replayTurn(script, body);
  const text = typeof step.text === 'string' ? step.text : '';
  const responseId = `resp_replay_${turn}`;
  const messageId = `msg_replay_${turn}`;
  const usage = {
    input_tokens: 10,
    input_tokens_details: { cached_tokens: 0 },
    output_tokens: 5,
    output_tokens_details: { reasoning_tokens: 0 },
    total_tokens: 15,
  };
  const message = messageItem(messageId, text, 'completed');
  const response = {
    id: responseId,
    object: 'response',
    created_at: 0,
    status: 'completed',
    model,
    output: [message],
    usage,
  };
  const events = [
    {
      type: 'response.created',
      response: { ...response, status: 'in_progress', output: [], usage: null },
    },
    { type: 'response.output_item.added', output_index: 0, item: messageItem(messageId, text, 'in_progress') },
    {
      type: 'response.content_part.added',
      item_id: messageId,
      output_index: 0,
      content_index: 0,
      part: { type: 'output_text', text: '', annotations: [] },
    },
    {
      type: 'response.output_text.delta',
      item_id: messageId,
      output_index: 0,
      content_index: 0,
      delta: text,
    },
    { type: 'response.output_text.done', item_id: messageId, output_index: 0, content_index: 0, text },
    {
      type: 'response.content_part.done',
      item_id: messageId,
      output_index: 0,
      content_index: 0,
      part: { type: 'output_text', text, annotations: [] },
    },
    { type: 'response.output_item.done', output_index: 0, item: message },
    { type: 'response.completed', response },
  ];
  return { turn, step, response, events };
}

function logEntry(logPath, entry) {
  fs.appendFileSync(logPath, `${JSON.stringify({ t: new Date().toISOString(), ...entry })}\n`);
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function sendEvents(res, events) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
  for (const event of events) res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  res.end();
}

function handleResponse({ script, logPath, res, body, path }) {
  const { turn, step, response, events } = replayResponse(script, body);
  logEntry(logPath, {
    kind: 'response',
    method: 'POST',
    path,
    turn,
    model: body.model ?? null,
    stream: body.stream === true,
    userText: lastUserText(body),
    hasKitHostCodex: JSON.stringify(body).includes('KIT_HOST=codex'),
    hasKitProtocol: JSON.stringify(body).includes('All code changes go through the agentic-sdlc-kit'),
    outputText: response.output[0]?.content?.[0]?.text ?? '',
    step: { text: step.text },
  });
  if (body.stream === true) return sendEvents(res, events);
  return sendJson(res, 200, response);
}

function handleRequest({ script, logPath, req, res, raw }) {
  const path = new URL(req.url, 'http://127.0.0.1').pathname;
  let body;
  try {
    body = raw.trim() === '' ? {} : JSON.parse(raw);
  } catch {
    logEntry(logPath, { kind: 'invalid-json', method: req.method, path });
    return sendJson(res, 400, { error: { message: 'codex-replay: body is not JSON', type: 'invalid_request_error' } });
  }
  if (req.method === 'GET' && (path === '/v1/models' || path === '/models')) {
    logEntry(logPath, { kind: 'models', method: req.method, path });
    return sendJson(res, 200, { object: 'list', data: [{ id: 'scripted', object: 'model' }] });
  }
  if (req.method === 'POST' && (path === '/v1/responses' || path === '/responses')) {
    return handleResponse({ script, logPath, res, body, path });
  }
  logEntry(logPath, { kind: 'unhandled', method: req.method, path });
  return sendJson(res, 404, { error: { message: 'codex-replay: unhandled route', type: 'not_found_error' } });
}

export function createReplayServer({ script, logPath }) {
  return http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => handleRequest({ script, logPath, req, res, raw }));
  });
}
