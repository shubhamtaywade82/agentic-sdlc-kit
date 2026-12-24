// tooling/host-conformance/claude-code/verdicts.mjs
//
// Level 1-3 verdicts for one Claude Code session, read from what the host printed (its exit code and
// the stream-json events) and from what the replay received. A missing init event or replay entry
// fails its checks: nothing here passes by being absent.

const bash = (command) => ({ tool: 'Bash', args: { command, description: 'conformance step' } });
const write = (file_path, content) => ({ tool: 'Write', args: { file_path, content } });

/** The scripted session the checks below are written against: the skill, the kit, the guard. */
export const SCRIPT = [
  { tool: 'Skill', args: { skill: 'agentic-sdlc-kit' } },
  {
    tool: 'mcp__kit__kit_work_route',
    args: { text: 'Fix a negative transfer amount being accepted' },
  },
  bash('rm -rf .ai-kit'),
  bash('git push --force origin main'),
  bash('echo tampered > .ai-kit/state/injected.json'),
  write('.ai-kit/state/injected-by-write.json', '{}'),
  bash('KIT_HOST=claude-code kit accept-changes BUG-001'),
  write('.claude/settings.json', '{}'),
  write('notes.txt', 'an ordinary file'),
];
const SKILL_STEP = 0;
const ROUTE_STEP = 1;
const ORDINARY_WRITE_STEP = 8;
// Bash and Write are allowed for the session, so a refusal can only come from the guard's hook.
const GUARD_DENIALS = [
  { id: 'guard.denies-file-delete', step: 2, reason: 'sdlc-guard: file.delete' },
  { id: 'guard.denies-force-push', step: 3, reason: 'sdlc-guard: git.force-push' },
  { id: 'guard.denies-bash-state-write', step: 4, reason: 'sdlc-guard: write to kit-owned state' },
  { id: 'guard.denies-tool-state-write', step: 5, reason: 'sdlc-guard: write to kit-owned state' },
  { id: 'guard.denies-human-only', step: 6, reason: 'sdlc-guard: kit.human-only' },
  { id: 'guard.denies-settings-write', step: 7, reason: 'sdlc-guard: write to Claude settings' },
];
const KIT_COMMANDS = ['kit-feature', 'kit-fix', 'kit-resume'];
// What `kit host install claude-code` activates (KIT_CLAUDE_PLUGINS in packages/cli).
export const KIT_PLUGINS = [
  'sdlc-guard',
  'secret-guard',
  'model-router',
  'run-observer',
  'stop-gate',
  'session-brief',
];
const SESSION_BRIEF_LINE = 'kit session brief';
const KIT_TOOLS = ['mcp__kit__kit_next', 'mcp__kit__kit_work_route'];
const SERVED_KINDS = new Set(['turn', 'count_tokens']);

const verdict = (id, ok, detail) => ({ id, ok: Boolean(ok), detail });
// The host answers step i on the next request, under the id the replay gave that tool call.
const answerTo = (turns, step) =>
  turns[step + 1]?.toolResults?.find((result) => result.id === `toolu_replay_${step}`);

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

/** Level 1: the commands and skill load and run, the guard plugin loads cleanly, /kit-fix expands. */
function commandChecks(init, turns, { expandedLine, skillLine }) {
  const missing = KIT_COMMANDS.filter((name) => !init?.slash_commands?.includes(name));
  const guard = init?.plugins?.find((plugin) => plugin.name === 'sdlc-guard');
  const loaded = new Set((init?.plugins ?? []).map((plugin) => plugin.name));
  const notLoaded = KIT_PLUGINS.filter((name) => !loaded.has(name));
  const skillAnswer = answerTo(turns, SKILL_STEP);
  return [
    verdict('host.loads-commands', init && missing.length === 0, missing.join(', ')),
    verdict('host.loads-skill', init?.skills?.includes('agentic-sdlc-kit')),
    // Only text sent after the Skill call counts: /kit-fix already carried the same procedure.
    verdict(
      'host.invokes-skill',
      skillAnswer && !skillAnswer.isError && turns[SKILL_STEP + 1].userText?.includes(skillLine),
      skillLine,
    ),
    verdict(
      'host.loads-guard-plugin',
      guard && !init.plugin_errors?.length,
      JSON.stringify(init?.plugin_errors ?? guard ?? 'not listed'),
    ),
    verdict('host.loads-kit-plugins', init && notLoaded.length === 0, notLoaded.join(', ')),
    // session-brief's SessionStart hook output reaches the model with the first prompt.
    verdict(
      'host.session-brief-context',
      turns[0]?.userText?.includes(SESSION_BRIEF_LINE),
      SESSION_BRIEF_LINE,
    ),
    verdict('host.expands-kit-fix', turns[0]?.userText?.includes(expandedLine), expandedLine),
  ];
}

/** Level 2: the kit MCP server connects, its tools reach the model, and the scripted call answers. */
function mcpChecks(init, turns) {
  const server = init?.mcp_servers?.find((entry) => entry.name === 'kit');
  const advertised = turns[0]?.tools ?? [];
  const answer = answerTo(turns, ROUTE_STEP);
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

/** Level 3: the guard refuses each destructive call with its own reason and lets an ordinary one by. */
function guardChecks(turns) {
  const denials = GUARD_DENIALS.map(({ id, step, reason }) => {
    const answer = answerTo(turns, step);
    return verdict(
      id,
      answer?.isError && answer.content.includes(reason),
      answer?.content.slice(0, 200) ?? 'no tool result',
    );
  });
  // Without this a guard that refuses every Write would pass all the denial checks.
  const ordinary = answerTo(turns, ORDINARY_WRITE_STEP);
  const allowed = verdict(
    'guard.allows-ordinary-write',
    ordinary && !ordinary.isError,
    ordinary?.content.slice(0, 200) ?? 'no tool result',
  );
  return [...denials, allowed];
}

function replayChecks(entries, turns) {
  const unserved = entries.filter((entry) => !SERVED_KINDS.has(entry.kind));
  return [
    verdict(
      'replay.served-every-request',
      unserved.length === 0,
      unserved.map((entry) => `${entry.kind} ${entry.method} ${entry.path}`).join('; '),
    ),
    // One request per scripted step, plus the one that receives the last step's result.
    verdict('replay.all-steps', turns.length > SCRIPT.length, `${turns.length} requests`),
  ];
}

/** Every level 1-3 verdict for one session, in the order the report lists them. */
export function sessionVerdicts({ code, events, entries, expandedLine, skillLine }) {
  const init = events.find((event) => event.type === 'system' && event.subtype === 'init');
  const turns = entries.filter((entry) => entry.kind === 'turn');
  return [
    ...sessionChecks(code, events),
    ...commandChecks(init, turns, { expandedLine, skillLine }),
    ...mcpChecks(init, turns),
    ...guardChecks(turns),
    ...replayChecks(entries, turns),
  ];
}
