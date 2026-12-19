// tooling/host-conformance/opencode/scripted-model.mjs
//
// Deterministic OpenAI-compatible model stub for host conformance runs. It REPLAYS a fixed script of tool
// calls and decides nothing: the host (OpenCode) and the kit are real, the model is not. Requests without
// tools (session titles) get a fixed text and do not advance the script. Every turn is logged as JSON.
// usage: node scripted-model.mjs <script.json> <port> <log.jsonl>
import http from 'node:http';
import fs from 'node:fs';
const [scriptPath, portArg, logPath] = process.argv.slice(2);
const script = JSON.parse(fs.readFileSync(scriptPath, 'utf8'));
const log = (o) =>
  fs.appendFileSync(logPath, JSON.stringify({ t: new Date().toISOString(), ...o }) + '\n');
let callId = 0;
function sse(res, chunks) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
  for (const c of chunks) res.write(`data: ${JSON.stringify(c)}\n\n`);
  res.write('data: [DONE]\n\n');
  res.end();
}
const base = (delta, finish = null) => ({
  id: 'scripted',
  object: 'chat.completion.chunk',
  created: 0,
  model: 'scripted',
  choices: [{ index: 0, delta, finish_reason: finish }],
});
http
  .createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      if (req.url.endsWith('/models')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ data: [{ id: 'scripted', object: 'model' }] }));
      }
      let parsed;
      try {
        parsed = JSON.parse(body || '{}');
      } catch {
        parsed = {}; // a malformed request replays as an empty one
      }
      const msgs = parsed.messages ?? [];
      const hasTools = Array.isArray(parsed.tools) && parsed.tools.length > 0;
      const toolResults = msgs
        .filter((m) => m.role === 'tool')
        .map((m) =>
          (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)).slice(0, 4000),
        );
      if (!hasTools) {
        log({ kind: 'aux', note: 'request without tools (title/summary)' });
        return sse(res, [
          base({ role: 'assistant', content: 'Scripted session' }),
          base({}, 'stop'),
        ]);
      }
      const turn = msgs.filter((m) => m.role === 'assistant').length;
      const step = script[turn] ?? { text: 'Script finished.' };
      log({
        kind: 'turn',
        turn,
        toolNames: parsed.tools.map((t) => t.function?.name),
        lastToolResult: toolResults.at(-1) ?? null,
        step,
      });
      if (step.tool) {
        const id = `call_${++callId}`;
        return sse(res, [
          base({
            role: 'assistant',
            tool_calls: [
              { index: 0, id, type: 'function', function: { name: step.tool, arguments: '' } },
            ],
          }),
          base({ tool_calls: [{ index: 0, function: { arguments: JSON.stringify(step.args) } }] }),
          base({}, 'tool_calls'),
        ]);
      }
      return sse(res, [base({ role: 'assistant', content: step.text }), base({}, 'stop')]);
    });
  })
  .listen(Number(portArg), '127.0.0.1', () => log({ kind: 'listen', port: Number(portArg) }));
