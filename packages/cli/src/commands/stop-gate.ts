// packages/cli/src/commands/stop-gate.ts
//
// `kit stop-gate [--stop-hook] [--json]`.
//
// PORT-2 (cursor-kit synthesis; ADR-0034): the stop-hook quality gate.
// Runs the project's test/lint/typecheck commands (build opt-in via the
// profile's stopGate.build), digests failure output so a DIFFERENT
// failure counts as progress and an identical one does not, and skips
// entirely when the tree+commands fingerprint is unchanged and the
// outcome was already recorded.
//
// `--stop-hook` is the host contract mode: the command emits the
// Claude Code Stop-hook JSON — `{"decision":"block","reason":...}` on
// stdout with exit 0 while checks fail, and nothing (exit 0) when they
// pass or the gate is skipped. The exit code stays 0 either way so the
// hook never surfaces as a host error; the DECISION is the protocol.
//
// Without --stop-hook the command is an ordinary report: the verdict,
// the progress note, and the capped feedback on stdout; exit 0 on
// passed/skipped, 1 on failed.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  parseProfileYaml,
  recordSessionRuns,
  recordStopGateSessionStart,
  runIdsInToolCall,
  runStopGate,
  stopContinuationReason,
} from '@agentic-sdlc-kit/core';
import type { Command, CommandContext, CommandResult } from './types.js';
import { readProcessStdin, type StdinReader } from './work.js';

/** The fields of the host's hook JSON that say whose stop or start this is. */
interface HookSession {
  readonly sessionId?: string;
  readonly source?: string;
}

/**
 * PostToolUse: note which run this session worked on (ADR-0066). Silent and
 * always exit 0: a hook that fails only means the stop is not held.
 */
async function recordToolUse(targetRoot: string, raw: string): Promise<CommandResult> {
  try {
    const call = JSON.parse(raw) as {
      session_id?: unknown;
      tool_name?: unknown;
      tool_input?: unknown;
    };
    if (typeof call.session_id === 'string' && call.session_id !== '') {
      const ids = runIdsInToolCall(String(call.tool_name), call.tool_input);
      if (ids.length > 0) await recordSessionRuns(targetRoot, call.session_id, ids);
    }
  } catch {
    return { exitCode: 0 };
  }
  return { exitCode: 0 };
}

/** Anything unreadable is an unknown session: no baseline is recorded or trusted. */
function parseHookSession(raw: string): HookSession {
  try {
    const parsed = JSON.parse(raw) as { session_id?: unknown; source?: unknown } | null;
    const id = parsed?.session_id;
    const source = parsed?.source;
    return {
      ...(typeof id === 'string' && id !== '' ? { sessionId: id } : {}),
      ...(typeof source === 'string' ? { source } : {}),
    };
  } catch {
    return {};
  }
}

async function runStopGateCommand(
  ctx: CommandContext,
  readStdin: StdinReader,
): Promise<CommandResult> {
  if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
    ctx.stdout(formatHelp());
    return { exitCode: 0 };
  }

  const isSessionStart = ctx.argv.includes('--session-start');
  // --session-start is a hook too: it must never fail a session start.
  const isHook = ctx.argv.includes('--stop-hook') || isSessionStart;
  const isJson = ctx.argv.includes('--json');
  const targetArg = ctx.argv.find((a) => !a.startsWith('-'));
  const targetRoot = path.resolve(ctx.cwd, targetArg ?? '.');
  if (ctx.argv.includes('--tool-use')) return recordToolUse(targetRoot, await readStdin());

  const profilePath = path.join(targetRoot, '.ai-kit', 'project.yml');
  let yamlContent: string;
  try {
    yamlContent = await fs.readFile(profilePath, 'utf8');
  } catch {
    // In hook mode a missing profile must never block the stop: the
    // host contract says exit 0 with no decision means "let it stop".
    if (isHook) return { exitCode: 0 };
    const msg = `Profile not found at ${profilePath}. Run 'kit init' first.`;
    ctx.stderr(`kit stop-gate: ${msg}\n`);
    return { exitCode: 1, message: msg };
  }

  const profileRes = parseProfileYaml(yamlContent);
  if (!profileRes.ok) {
    if (isHook) return { exitCode: 0 }; // never block on unreadable config
    const msg = profileRes.error.message;
    ctx.stderr(`kit stop-gate: ${msg}\n`);
    return { exitCode: 1, message: msg };
  }

  const session = isHook ? parseHookSession(await readStdin()) : {};
  const sessionId = session.sessionId === undefined ? {} : { sessionId: session.sessionId };

  if (isSessionStart) {
    // ADR-0052: record the tree this session starts on, silently. Only a new
    // session has one: after resume, clear or compaction the tree already
    // holds the agent's edits. Any error leaves no baseline, which is the
    // stricter direction for the gate.
    if (session.source !== 'startup') return { exitCode: 0 };
    await recordStopGateSessionStart(profileRes.value, targetRoot, {
      ...sessionId,
      runChecks: profileRes.value.stopGate?.baseline === 'checks',
    }).catch(() => undefined);
    return { exitCode: 0 };
  }

  const res = await runStopGate(profileRes.value, targetRoot, sessionId);
  if (!res.ok) {
    // An engine failure (unreadable record, unwritable state) is a
    // real error in report mode; in hook mode it must fail OPEN —
    // a broken gate never keeps the agent hostage.
    if (isHook) return { exitCode: 0 };
    const msg = res.error.message;
    ctx.stderr(`kit stop-gate: ${msg}\n`);
    return { exitCode: 1, message: msg };
  }
  const outcome = res.value;

  if (isHook) {
    // The Stop-hook contract (code.claude.com/docs/en/hooks): exit 0 +
    // {"decision":"block","reason"} on stdout continues the work; no
    // output + exit 0 lets the stop stand. Everything else (skipped,
    // passed, nothing configured, failures already present when the
    // session started — ADR-0052) is "let it stop".
    // With nothing failing, an unfinished run of this session still holds the
    // stop (ADR-0066). Any error there lets it stand, like the rest of the hook.
    const reason =
      outcome.verdict === 'failed'
        ? outcome.feedback
        : await stopContinuationReason(profileRes.value, targetRoot, sessionId).catch(() => null);
    if (reason !== null) ctx.stdout(`${JSON.stringify({ decision: 'block', reason })}\n`);
    return { exitCode: 0 };
  }

  // Report mode: checks that fail exit 1 even when they failed before the
  // session (preexisting); only the Stop hook treats them as non-blocking.
  const failing = outcome.verdict === 'failed' || outcome.verdict === 'preexisting';
  if (isJson) {
    ctx.stdout(JSON.stringify(outcome, null, 2) + '\n');
    return { exitCode: failing ? 1 : 0 };
  }

  if (outcome.verdict === 'skipped') {
    ctx.stdout(
      'kit stop-gate: skipped (no commands configured, or nothing changed since the recorded outcome)\n',
    );
  } else if (outcome.feedback) {
    ctx.stdout(`${outcome.feedback}\n`);
  }
  return { exitCode: failing ? 1 : 0 };
}

export function createStopGateCommand(readStdin: StdinReader = readProcessStdin): Command {
  return {
    name: 'stop-gate',
    summary: 'Stop-hook quality gate: verify the tree when the agent stops, feed failures back.',
    run: (ctx: CommandContext) => runStopGateCommand(ctx, readStdin),
  };
}

export const stopGateCommand: Command = createStopGateCommand();

function formatHelp(): string {
  return [
    'kit stop-gate — Stop-hook quality gate (PORT-2, ADR-0034).',
    '',
    'USAGE:',
    '  kit stop-gate [--stop-hook | --session-start | --tool-use] [--json] [path]',
    '',
    'Runs test/lint/typecheck (build opt-in via stopGate.build in the profile)',
    'when the agent stops. Failure output is digested: a DIFFERENT failure is',
    'progress, an identical one is stuck. An unchanged tree with a recorded',
    'outcome is skipped. Advisory evidence only — a pass here is NOT phase',
    'evidence and never gates a feature run.',
    '',
    'MODES:',
    '  (default)   Human/report mode: verdict + progress + capped feedback.',
    '  --stop-hook Claude Code Stop-hook mode: {"decision":"block","reason"}',
    '              JSON while checks fail, or while a feature run this session',
    '              worked on is unfinished (stopGate.continueRun); exit 0 always.',
    '  --session-start  SessionStart hook: record the starting tree, so failures',
    '              already present then are reported, not blocked',
    '              (stopGate.preexisting; ADR-0052). Silent; exit 0 always.',
    '',
    '  --tool-use  PostToolUse hook: note the feature run a tool call works on,',
    '              so only that session is held for it. Silent; exit 0 always.',
    '              The plugin passes --session-start too, so an older kit stays silent.',
    '',
    'The hook modes read the hook JSON on stdin. A starting tree is recorded',
    'only for source "startup", once per session_id, and trusted only by a stop',
    'of that session.',
    '  --json      Machine-readable outcome (report mode).',
    '',
    'Exit codes (report mode): 0 passed/skipped, 1 failed, 1 profile/engine',
    'error. Hook mode: always 0 — the decision field is the protocol.',
  ].join('\n');
}
