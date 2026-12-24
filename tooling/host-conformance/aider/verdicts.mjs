// tooling/host-conformance/aider/verdicts.mjs
//
// Instruction-level verdicts for one Aider session, read from what the host printed (its exit code
// and output) and from what the replay received. A missing replay entry or kit marker fails its
// checks: nothing here passes by being absent. Aider has no kit-installed commands, skills, guard
// hook or MCP config, so there are no command, MCP or guard checks.

const KIT_IDENTITY = 'KIT_HOST=aider';
const KIT_PROTOCOL = 'All code changes go through the agentic-sdlc-kit';
export const PROMPT = 'Confirm the kit protocol is present.';
export const SCRIPT = [{ text: 'kit instructions received' }];

const verdict = (id, ok, detail) => ({ id, ok: Boolean(ok), detail });

function replayChecks(turns, entries, prefix) {
  const unhandled = entries.filter((entry) => entry.kind !== 'response' && entry.kind !== 'models');
  return [
    verdict(
      `${prefix}replay.served-every-request`,
      unhandled.length === 0,
      unhandled.map((entry) => `${entry.kind} ${entry.method} ${entry.path}`).join('; '),
    ),
    verdict(`${prefix}replay.one-request`, turns.length === 1, `${turns.length} requests`),
  ];
}

/** Every verdict for one session. `baseline` is the run without `kit host install aider`. */
export function sessionVerdicts({ code, stdout, entries, baseline = false }) {
  const prefix = baseline ? 'baseline.' : '';
  const turns = entries.filter((entry) => entry.kind === 'response');
  const first = turns[0];
  const checks = [
    verdict(`${prefix}session.exit`, code === 0, `exit ${code}`),
    verdict(
      `${prefix}session.answer`,
      String(stdout).includes(SCRIPT[0].text),
      String(stdout).includes(SCRIPT[0].text) ? SCRIPT[0].text : 'scripted answer not printed',
    ),
    verdict(`${prefix}host.prompt-delivered`, Boolean(first?.userText?.includes(PROMPT)), PROMPT),
    ...replayChecks(turns, entries, prefix),
  ];
  if (baseline) {
    checks.push(
      verdict(
        'baseline.no-instructions',
        turns.length > 0 && first.hasKitIdentity === false && first.hasKitProtocol === false,
        'KIT_HOST=aider absent without kit host install',
      ),
    );
  } else {
    checks.push(
      verdict('host.loads-instructions', Boolean(first?.hasKitIdentity), KIT_IDENTITY),
      verdict('host.loads-protocol', Boolean(first?.hasKitProtocol), KIT_PROTOCOL),
    );
  }
  return checks;
}
