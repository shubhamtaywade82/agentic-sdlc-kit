// tooling/host-conformance/gemini/gemini-replay.mjs
//
// Deterministic Gemini API replay server for Gemini CLI host conformance runs. It REPLAYS a
// fixed script of function calls and text replies and decides nothing: the host (Gemini CLI)
// and the kit are real, the model is not. Every step is selected by the number of model turns
// in the request, so the script advances one turn at a time; past the end it answers
// "Script finished.". The CLI's model router asks a separate generateJson classifier first:
// that request is answered with a fixed complexity score and does not consume a script step.
// Each request is logged as one JSON line (a summary, not the body) for the conformance runner.
import http from 'node:http';
import fs from 'node:fs';

const FINISHED = { text: 'Script finished.' };
const CLASSIFIER_ANSWER = JSON.stringify({
  complexity_reasoning: 'scripted',
  complexity_score: 10,
});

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
  return contents.flatMap((content) =>
    (Array.isArray(content?.parts) ? content.parts : [])
      .filter((part) => part?.functionResponse)
      .map((part) => {
        const { name, response } = part.functionResponse;
        const output =
          typeof response?.output === 'string' ? response.output : JSON.stringify(response ?? null);
        return {
          name: String(name ?? ''),
          isError: Boolean(response?.error),
          output: output.slice(0, 4000),
        };
      }),
  );
}

function isClassifier(body) {
  return body.generationConfig?.responseMimeType === 'application/json';
}

/** The scripted answer for this request: turn number, step and whether it is the router classifier. */
export function replayTurn(script, body) {
  const classifier = isClassifier(body);
  const turn = classifier ? -1 : modelTurnsOf(body);
  const step = classifier ? { classifier: true } : (script[turn] ?? FINISHED);
  return { turn, step, classifier };
}

/** A complete Gemini API response object and the SSE frame that streams it. */
export function replayCandidate(script, body, model) {
  const { turn, step, classifier } = replayTurn(script, body);
  const parts = classifier
    ? [{ text: CLASSIFIER_ANSWER }]
    : typeof step.tool === 'string'
      ? [{ functionCall: { name: step.tool, args: step.args } }]
      : [{ text: typeof step.text === 'string' ? step.text : '' }];
  const response = {
    candidates: [{ content: { role: 'model', parts }, finishReason: 'STOP', index: 0 }],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 },
    modelVersion: model,
  };
  return { turn, step, classifier, response };
}

function logEntry(logPath, entry) {
  const line = JSON.stringify({ t: new Date().toISOString(), ...entry });
  fs.appendFileSync(logPath, `${line}\n`);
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

function handleGenerate({ script, logPath, req, res, body, path }) {
  const model = typeof body.model === 'string' ? body.model : modelOf(path);
  const { turn, step, classifier, response } = replayCandidate(script, body, model);
  const stream = path.includes('streamGenerateContent');
  if (classifier) {
    logEntry(logPath, { kind: 'classifier', method: req.method, path, model, stream });
  } else {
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
      hasKitHostGemini: JSON.stringify(body).includes('KIT_HOST=gemini'),
      hasKitProtocol: JSON.stringify(body).includes(
        'All code changes go through the agentic-sdlc-kit',
      ),
      step,
    });
  }
  if (stream) return sendSse(res, response);
  return sendJson(res, 200, response);
}

function handleRequest({ script, logPath, req, res, raw }) {
  const path = new URL(req.url, 'http://127.0.0.1').pathname;
  let body;
  try {
    body = raw.trim() === '' ? {} : JSON.parse(raw);
  } catch {
    logEntry(logPath, { kind: 'invalid-json', method: req.method, path });
    return sendJson(res, 400, {
      error: { code: 400, message: 'gemini-replay: body is not JSON', status: 'INVALID_ARGUMENT' },
    });
  }
  if (req.method === 'POST' && path.endsWith(':countTokens')) {
    logEntry(logPath, { kind: 'count_tokens', method: req.method, path });
    return sendJson(res, 200, { totalTokens: 42 });
  }
  if (
    req.method === 'POST' &&
    (path.endsWith(':generateContent') || path.endsWith(':streamGenerateContent'))
  ) {
    return handleGenerate({ script, logPath, req, res, body, path });
  }
  logEntry(logPath, { kind: 'unhandled', method: req.method, path });
  return sendJson(res, 404, {
    error: { code: 404, message: 'gemini-replay: unhandled route', status: 'NOT_FOUND' },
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
