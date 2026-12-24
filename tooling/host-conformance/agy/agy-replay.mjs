// tooling/host-conformance/agy/agy-replay.mjs
//
// Deterministic Gemini-format gateway replay for Antigravity CLI (agy) host conformance runs.
// It REPLAYS a fixed script of tool calls and text replies and decides nothing: the host
// (agy) and the kit are real, the model is not. The agent loop sends the whole conversation
// each turn, so the step is selected by the number of model turns in the request; past the
// end it answers "Script finished.". Model-list requests are logged and answered with a
// small fixed catalog. Each request is logged as one JSON line (a summary, not the body).
import http from 'node:http';
import fs from 'node:fs';

const FINISHED = { text: 'Script finished.' };
const MODELS = [
  'gemini-3.1-pro-preview',
  'gemini-3.1-flash-lite',
  'gemini-2.5-pro',
  'gemini-2.5-flash',
];

function textOfParts(parts) {
  if (!Array.isArray(parts)) return '';
  return parts
    .filter((part) => typeof part?.text === 'string')
    .map((part) => part.text)
    .join('\n');
}

function modelTurnsOf(body) {
  const contents = Array.isArray(body.contents) ? body.contents : [];
  return contents.filter((content) => content?.role === 'model').length;
}

function lastUserText(body) {
  const contents = Array.isArray(body.contents) ? body.contents : [];
  const users = contents.filter((content) => content?.role === 'user');
  for (const content of users.reverse()) {
    const text = textOfParts(content?.parts);
    if (text !== '') return text.slice(0, 4000);
  }
  return '';
}

function collectToolNames(body) {
  const names = [];
  for (const tool of Array.isArray(body.tools) ? body.tools : []) {
    for (const declaration of Array.isArray(tool?.functionDeclarations)
      ? tool.functionDeclarations
      : []) {
      if (typeof declaration?.name === 'string') names.push(declaration.name);
    }
  }
  return names;
}

function collectToolResults(body) {
  const contents = Array.isArray(body.contents) ? body.contents : [];
  const seen = new Map();
  for (const content of contents) {
    for (const part of Array.isArray(content?.parts) ? content.parts : []) {
      if (!part?.functionResponse) continue;
      const { name, response } = part.functionResponse;
      const output =
        typeof response?.output === 'string' ? response.output : JSON.stringify(response ?? null);
      seen.set(`${name}:${output}`, {
        name: String(name ?? ''),
        isError: Boolean(response?.error),
        output: output.slice(0, 4000),
      });
    }
  }
  return [...seen.values()];
}

/** The scripted answer for this request: turn number and step. */
export function replayTurn(script, body) {
  const turn = modelTurnsOf(body);
  return { turn, step: script[turn] ?? FINISHED };
}

/** A complete Gemini API response object for the scripted step. */
export function replayCandidate(script, body, model) {
  const { turn, step } = replayTurn(script, body);
  const parts =
    typeof step.tool === 'string'
      ? [{ functionCall: { name: step.tool, args: step.args } }]
      : [{ text: typeof step.text === 'string' ? step.text : '' }];
  const response = {
    candidates: [{ content: { role: 'model', parts }, finishReason: 'STOP', index: 0 }],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 },
    modelVersion: model,
  };
  return { turn, step, response };
}

function logEntry(logPath, entry) {
  fs.appendFileSync(logPath, `${JSON.stringify({ t: new Date().toISOString(), ...entry })}\n`);
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function sendSse(res, payload) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
  res.end();
}

function modelOf(path) {
  const match = /\/models\/([^:]+):/.exec(path);
  return match?.[1] ?? 'scripted';
}

function handleModels(logPath, path) {
  logEntry(logPath, { kind: 'models', method: 'GET', path });
  if (path === '/v1/models') return { data: MODELS.map((id) => ({ id })) };
  return {
    models: MODELS.map((name) => ({
      name: `models/${name}`,
      displayName: name,
      supportedGenerationMethods: ['generateContent', 'streamGenerateContent'],
    })),
  };
}

function handleGenerate({ script, logPath, req, res, body, path }) {
  const model = typeof body.model === 'string' ? body.model : modelOf(path);
  const { turn, step, response } = replayCandidate(script, body, model);
  const stream = path.includes('streamGenerateContent');
  const serialized = JSON.stringify(body);
  logEntry(logPath, {
    kind: 'turn',
    method: req.method,
    path,
    turn,
    model,
    stream,
    tools: collectToolNames(body),
    toolResults: collectToolResults(body),
    userText: lastUserText(body),
    hasKitSkillCatalog:
      serialized.includes('/skills/agentic-sdlc-kit/SKILL.md') &&
      serialized.includes('agentic-sdlc-kit ('),
    step,
  });
  return stream ? sendSse(res, response) : sendJson(res, 200, response);
}

function handleRequest({ script, logPath, req, res, raw }) {
  const path = new URL(req.url, 'http://127.0.0.1').pathname;
  if (req.method === 'GET' && (path === '/v1beta/models' || path === '/v1/models')) {
    return sendJson(res, 200, handleModels(logPath, path));
  }
  let body;
  try {
    body = raw.trim() === '' ? {} : JSON.parse(raw);
  } catch {
    logEntry(logPath, { kind: 'invalid-json', method: req.method, path });
    return sendJson(res, 400, {
      error: { code: 400, message: 'agy-replay: body is not JSON', status: 'INVALID_ARGUMENT' },
    });
  }
  if (
    req.method === 'POST' &&
    (path.endsWith(':generateContent') || path.endsWith(':streamGenerateContent'))
  ) {
    return handleGenerate({ script, logPath, req, res, body, path });
  }
  logEntry(logPath, { kind: 'unhandled', method: req.method, path });
  return sendJson(res, 404, {
    error: { code: 404, message: 'agy-replay: unhandled route', status: 'NOT_FOUND' },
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
