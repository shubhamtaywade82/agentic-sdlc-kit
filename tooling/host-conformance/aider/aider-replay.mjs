// tooling/host-conformance/aider/aider-replay.mjs
//
// Deterministic OpenAI Chat Completions replay server for Aider host conformance runs. It REPLAYS
// a fixed script of text replies and decides nothing: the host (Aider) and the kit are real, the
// model is not. The script advances only past text the host has already sent back, so chat
// few-shot examples in Aider's request do not consume script steps. Past the end it answers
// "Script finished.". Each request is logged as one JSON line (a summary, not the body).
import http from 'node:http';
import fs from 'node:fs';

const FINISHED = { text: 'Script finished.' };

function contentText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter((part) => part && typeof part.text === 'string')
    .map((part) => part.text)
    .join('\n');
}

function messagesOf(body) {
  return Array.isArray(body.messages) ? body.messages : [];
}

function turnOf(script, body) {
  const assistant = messagesOf(body)
    .filter((message) => message?.role === 'assistant')
    .map((message) => contentText(message.content));
  let turn = 0;
  while (
    turn < script.length &&
    typeof script[turn].text === 'string' &&
    assistant.includes(script[turn].text)
  ) {
    turn += 1;
  }
  return turn;
}

function lastUserText(body) {
  const users = messagesOf(body).filter((message) => message?.role === 'user');
  return contentText(users.at(-1)?.content).slice(0, 2000);
}

/** The scripted answer for this request: turn number, step and the response object. */
export function replayTurn(script, body) {
  const turn = turnOf(script, body);
  const step = script[turn] ?? FINISHED;
  const model = typeof body.model === 'string' ? body.model : 'scripted';
  const text = typeof step.text === 'string' ? step.text : '';
  const response = {
    id: `chatcmpl-replay-${turn}`,
    object: 'chat.completion',
    created: 0,
    model,
    choices: [
      {
        index: 0,
        message: { role: 'assistant', content: text },
        finish_reason: 'stop',
      },
    ],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  };
  return { turn, step, model, response };
}

function logEntry(logPath, entry) {
  fs.appendFileSync(logPath, `${JSON.stringify({ t: new Date().toISOString(), ...entry })}\n`);
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function handleCompletion({ script, logPath, res, body, path }) {
  const { turn, step, response } = replayTurn(script, body);
  const serialized = JSON.stringify(body);
  logEntry(logPath, {
    kind: 'response',
    method: 'POST',
    path,
    turn,
    model: body.model ?? null,
    stream: body.stream === true,
    userText: lastUserText(body),
    hasKitIdentity: serialized.includes('KIT_HOST=aider'),
    hasKitProtocol: serialized.includes('All code changes go through the agentic-sdlc-kit'),
    outputText: response.choices[0].message.content,
    step: { text: step.text },
  });
  return sendJson(res, 200, response);
}

function handleRequest({ script, logPath, req, res, raw }) {
  const path = new URL(req.url, 'http://127.0.0.1').pathname;
  if (req.method === 'GET' && (path === '/v1/models' || path === '/models')) {
    logEntry(logPath, { kind: 'models', method: req.method, path });
    return sendJson(res, 200, { object: 'list', data: [{ id: 'scripted', object: 'model' }] });
  }
  let body;
  try {
    body = raw.trim() === '' ? {} : JSON.parse(raw);
  } catch {
    logEntry(logPath, { kind: 'invalid-json', method: req.method, path });
    return sendJson(res, 400, {
      error: { message: 'aider-replay: body is not JSON', type: 'invalid_request_error' },
    });
  }
  if (
    req.method === 'POST' &&
    (path === '/v1/chat/completions' || path === '/chat/completions')
  ) {
    return handleCompletion({ script, logPath, res, body, path });
  }
  logEntry(logPath, { kind: 'unhandled', method: req.method, path });
  return sendJson(res, 404, {
    error: { message: 'aider-replay: unhandled route', type: 'not_found_error' },
  });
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
