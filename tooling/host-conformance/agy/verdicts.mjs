// tooling/host-conformance/agy/verdicts.mjs
//
// Level 1 and level 2 verdicts for one Antigravity CLI (agy) session, read from what the host
// printed (its exit code and JSON result) and from what the replay received. A missing skill
// catalog entry, tool result or replay step fails its checks: nothing passes by being absent.

const KIT_HOST = 'KIT_HOST=agy';
const KIT_PROTOCOL = 'All code changes go through the agentic-sdlc-kit';
export const PROMPT = 'Read the kit skill and call kit_work_route for a fix request.';
export const FINISHED = 'Script finished.';
export const BASELINE_SCRIPT = [{ text: FINISHED }];
const SERVED_KINDS = new Set(['turn', 'models']);

/** The scripted agy session: read the installed skill, then call the kit MCP tool through the lazy loader. */
export function scriptFor(skillPath) {
  return [
    { tool: 'read_file', args: { Path: skillPath } },
    {
      tool: 'call_mcp_tool',
      args: {
        ServerName: 'kit',
        ToolName: 'kit_work_route',
        Arguments: { text: 'Fix a negative transfer amount being accepted' },
      },
    },
    // Refused on purpose: nothing was asked. The refusal names the connected client, which the relay
    // matches on (ADR-0060 Amendment 8), so the real binary shows the name it gives.
    {
      tool: 'call_mcp_tool',
      args: {
        ServerName: 'kit',
        ToolName: 'kit_submit_approval',
        Arguments: { requestId: 'req-conformance', actionDigest: 'none' },
      },
    },
    { text: FINISHED },
  ];
}

const verdict = (id, ok, detail) => ({ id, ok: Boolean(ok), detail });

function allToolResults(turns) {
  return turns.flatMap((turn) => turn.toolResults ?? []);
}

function replayChecks(entries, turns, baseline) {
  const unserved = entries.filter((entry) => !SERVED_KINDS.has(entry.kind));
  const expectedTurns = baseline ? 1 : 4;
  const prefix = baseline ? 'baseline.' : '';
  return [
    verdict(
      `${prefix}replay.served-every-request`,
      unserved.length === 0,
      unserved.map((entry) => `${entry.kind} ${entry.method} ${entry.path}`).join('; '),
    ),
    verdict(
      `${prefix}replay.all-steps`,
      turns.length === expectedTurns,
      `${turns.length} model requests`,
    ),
  ];
}

/** Every verdict for one session. `baseline` is the run without `kit host install agy`. */
export function sessionVerdicts({ code, result, entries, baseline = false }) {
  const prefix = baseline ? 'baseline.' : '';
  const turns = entries.filter((entry) => entry.kind === 'turn');
  const first = turns[0];
  const response = typeof result?.response === 'string' ? result.response.trim() : null;
  const checks = [
    verdict(`${prefix}session.exit`, code === 0, `exit ${code}`),
    verdict(`${prefix}session.answer`, response === FINISHED, String(response).slice(0, 120)),
    verdict(`${prefix}host.prompt-delivered`, Boolean(first?.userText?.includes(PROMPT)), PROMPT),
    ...replayChecks(entries, turns, baseline),
  ];
  if (baseline) {
    checks.push(
      verdict(
        'baseline.no-skill-catalog',
        turns.length > 0 && first.hasKitSkillCatalog === false,
        'agentic-sdlc-kit absent from the skills catalog without kit host install',
      ),
    );
  } else {
    const results = allToolResults(turns);
    const skill = results.find((entry) => entry.name === 'read_file');
    const mcp = results.find((entry) => entry.name === 'call_mcp_tool');
    const client = results.find((entry) => entry.output.includes('this client is'));
    checks.push(
      verdict(
        'host.loads-skill-catalog',
        Boolean(first?.hasKitSkillCatalog),
        'agentic-sdlc-kit in Available skills',
      ),
      verdict(
        'host.skill-readable',
        Boolean(
          skill &&
          !skill.isError &&
          skill.output.includes(KIT_HOST) &&
          skill.output.includes(KIT_PROTOCOL),
        ),
        skill ? `${KIT_HOST} and protocol markers in SKILL.md read result` : 'no read_file result',
      ),
      verdict(
        'host.kit-mcp-call',
        Boolean(mcp && !mcp.isError && /governedRun\W+fix\b/.test(mcp.output)),
        mcp?.output.slice(0, 300) ?? 'no call_mcp_tool result',
      ),
      verdict(
        'host.kit-relay-client-name',
        Boolean(client?.output.includes("this client is 'antigravity-client'")),
        client?.output.slice(client.output.indexOf('this client is')).slice(0, 120) ?? 'no refusal naming the client',
      ),
    );
  }
  return checks;
}
