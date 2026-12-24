// tooling/host-conformance/gemini/verdicts.mjs
//
// Level 0 and level 2 verdicts for one Gemini CLI session, read from what the host printed
// (its exit code and JSON result) and from what the replay received. A missing replay entry
// or kit marker fails its checks: nothing here passes by being absent.

const KIT_IDENTITY = 'KIT_HOST=gemini';
const KIT_PROTOCOL = 'All code changes go through the agentic-sdlc-kit';
export const PROMPT =
  'Follow the kit instructions and call the kit_work_route tool for a fix request.';
export const KIT_TOOLS = ['mcp_kit_kit_next', 'mcp_kit_kit_work_route'];
export const SCRIPT = [
  {
    tool: 'mcp_kit_kit_work_route',
    args: { text: 'Fix a negative transfer amount being accepted' },
  },
  { text: 'Script finished.' },
];
export const BASELINE_SCRIPT = [{ text: 'Script finished.' }];
const SERVED_KINDS = new Set(['turn', 'classifier', 'count_tokens']);

const verdict = (id, ok, detail) => ({ id, ok: Boolean(ok), detail });

function replayChecks(entries, turns, baseline) {
  const unserved = entries.filter((entry) => !SERVED_KINDS.has(entry.kind));
  const expectedTurns = baseline ? BASELINE_SCRIPT.length : SCRIPT.length;
  return [
    verdict(
      'replay.served-every-request',
      unserved.length === 0,
      unserved.map((entry) => `${entry.kind} ${entry.method} ${entry.path}`).join('; '),
    ),
    verdict('replay.all-steps', turns.length === expectedTurns, `${turns.length} model requests`),
  ];
}

/** Every verdict for one session. `baseline` is the run without `kit host install gemini`. */
export function sessionVerdicts({ code, result, entries, baseline = false }) {
  const prefix = baseline ? 'baseline.' : '';
  const turns = entries.filter((entry) => entry.kind === 'turn');
  const first = turns[0];
  const response = typeof result?.response === 'string' ? result.response : null;
  const checks = [
    verdict(`${prefix}session.exit`, code === 0, `exit ${code}`),
    verdict(
      `${prefix}session.answer`,
      response === 'Script finished.',
      String(response).slice(0, 120),
    ),
    verdict(`${prefix}host.prompt-delivered`, Boolean(first?.userText?.includes(PROMPT)), PROMPT),
    ...replayChecks(entries, turns, baseline),
  ];
  if (baseline) {
    checks.push(
      verdict(
        'baseline.no-instructions',
        turns.length > 0 && first.hasKitHostGemini === false && first.hasKitProtocol === false,
        'KIT_HOST=gemini absent without kit host install',
      ),
      verdict(
        'baseline.no-kit-tools',
        turns.length > 0 && !(first.tools ?? []).some((name) => name.startsWith('mcp_kit_')),
        'no kit MCP tools without kit host install',
      ),
    );
  } else {
    const advertised = turns[0]?.tools ?? [];
    const answer = turns[1]?.toolResults?.find(
      (result) => result.name === 'mcp_kit_kit_work_route',
    );
    checks.push(
      verdict('host.loads-instructions', Boolean(first?.hasKitHostGemini), KIT_IDENTITY),
      verdict('host.loads-protocol', Boolean(first?.hasKitProtocol), KIT_PROTOCOL),
      verdict(
        'host.kit-tools-advertised',
        KIT_TOOLS.every((name) => advertised.includes(name)),
        KIT_TOOLS.filter((name) => !advertised.includes(name)).join(', '),
      ),
      verdict(
        'host.kit-mcp-call',
        answer && !answer.isError && /governedRun\W+fix\b/.test(answer.output),
        answer?.output.slice(0, 300) ?? 'no tool result',
      ),
    );
  }
  return checks;
}
