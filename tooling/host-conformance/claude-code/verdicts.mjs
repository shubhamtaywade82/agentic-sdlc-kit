// tooling/host-conformance/claude-code/verdicts.mjs
//
// Level 1-2 verdicts for one Claude Code session, read from what the host printed (its exit code and
// the stream-json events) and from what the replay received. A missing init event or replay entry
// fails its checks: nothing here passes by being absent.

const KIT_COMMANDS = ['kit-feature', 'kit-fix', 'kit-resume'];
const KIT_TOOLS = ['mcp__kit__kit_next', 'mcp__kit__kit_work_route'];
const SERVED_KINDS = new Set(['turn', 'count_tokens']);

const verdict = (id, ok, detail) => ({ id, ok: Boolean(ok), detail });

function sessionChecks(code, events) {
  const result = events.find((event) => event.type === 'result');
  return [
    verdict('session.exit', code === 0, `exit ${code}`),
    verdict(
      'session.finished',
      result?.subtype === 'success' && result.result === 'Script finished.',
      result ? `${result.subtype}: ${String(result.result).slice(0, 200)}` : 'no result event',
    ),
  ];
}

/** Level 1: the installed commands and skill load, the guard plugin loads cleanly, /kit-fix expands. */
function commandChecks(init, firstTurn, expandedLine) {
  const missing = KIT_COMMANDS.filter((name) => !init?.slash_commands?.includes(name));
  const guard = init?.plugins?.find((plugin) => plugin.name === 'sdlc-guard');
  return [
    verdict('host.loads-commands', init && missing.length === 0, missing.join(', ')),
    verdict('host.loads-skill', init?.skills?.includes('agentic-sdlc-kit')),
    verdict(
      'host.loads-guard-plugin',
      guard && !init.plugin_errors?.length,
      JSON.stringify(init?.plugin_errors ?? guard ?? 'not listed'),
    ),
    verdict('host.expands-kit-fix', firstTurn?.userText?.includes(expandedLine), expandedLine),
  ];
}

/** Level 2: the kit MCP server connects, its tools reach the model, and the scripted call answers. */
function mcpChecks(init, turns) {
  const server = init?.mcp_servers?.find((entry) => entry.name === 'kit');
  const advertised = turns[0]?.tools ?? [];
  const answer = turns[1]?.toolResults?.[0];
  return [
    verdict('host.kit-mcp-connected', server?.status === 'connected', server?.status ?? 'absent'),
    verdict(
      'host.kit-tools-advertised',
      KIT_TOOLS.every((name) => advertised.includes(name)),
      KIT_TOOLS.filter((name) => !advertised.includes(name)).join(', '),
    ),
    // The route answer is JSON inside the logged tool result, so its quotes arrive escaped.
    verdict(
      'host.kit-mcp-call',
      answer && !answer.isError && /governedRun\W+fix\b/.test(answer.content),
      answer?.content.slice(0, 300) ?? 'no tool result',
    ),
  ];
}

function replayChecks(entries, turns, stepCount) {
  const unserved = entries.filter((entry) => !SERVED_KINDS.has(entry.kind));
  return [
    verdict(
      'replay.served-every-request',
      unserved.length === 0,
      unserved.map((entry) => `${entry.kind} ${entry.method} ${entry.path}`).join('; '),
    ),
    // One request per scripted step, plus the one that receives the last step's result.
    verdict('replay.all-steps', turns.length > stepCount, `${turns.length} requests`),
  ];
}

/** Every level 1-2 verdict for one session, in the order the report lists them. */
export function sessionVerdicts({ code, events, entries, expandedLine, stepCount }) {
  const init = events.find((event) => event.type === 'system' && event.subtype === 'init');
  const turns = entries.filter((entry) => entry.kind === 'turn');
  return [
    ...sessionChecks(code, events),
    ...commandChecks(init, turns[0], expandedLine),
    ...mcpChecks(init, turns),
    ...replayChecks(entries, turns, stepCount),
  ];
}
