// packages/cli/src/commands/verdict-key.ts
//
// `kit verdict-key [rotate]` (TK-02): the key that signs completion verdicts. `rotate` is human-only: an
// agent that could replace the key could decide which verdicts the gates believe.

import {
  accountConfigDir,
  ignoredVerdictKeysNote,
  loadVerdictSigner,
  NO_KEY_HOME,
  rotateVerdictKey,
  verdictKeyPath,
} from '@agentic-sdlc-kit/core';
import { refuseAgent, resolveDeclaredActor, withoutHost } from '../application/human-only.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const USAGE = `Usage: kit verdict-key [rotate]

  (no argument)   Print the signing key's id, its path and whether it is trusted.
  rotate          HUMAN-ONLY: create the key, or replace it. Only the new key is
                  trusted from then on; re-run verify in open runs.
`;

function fail(ctx: CommandContext, message: string, exitCode = 1): CommandResult {
  ctx.stderr(`kit verdict-key: ${message}\n`);
  return { exitCode, message };
}

function showKey(ctx: CommandContext, configDir: string): CommandResult {
  const signer = loadVerdictSigner(configDir);
  if (signer.status === 'refused') return fail(ctx, signer.reason);
  if (signer.status === 'not_configured') {
    return fail(ctx, 'no signing key; a human creates it with `kit verdict-key rotate`');
  }
  const isTrusted = signer.status === 'ready';
  ctx.stdout(
    `keyId: ${signer.keyId}\npath: ${verdictKeyPath(configDir)}\ntrusted: ${isTrusted ? 'yes' : 'no'}\n`,
  );
  if (isTrusted) return { exitCode: 0 };
  return fail(ctx, 'the key is not trusted; a human replaces it with `kit verdict-key rotate`');
}

function rotate(ctx: CommandContext, configDir: string): CommandResult {
  try {
    rotateVerdictKey(configDir);
  } catch (err) {
    return fail(ctx, `could not rotate the key: ${(err as Error).message}`);
  }
  return showKey(ctx, configDir);
}

/** The keys are the account's own: no environment variable can point this command at others. */
function onAccountKeys(ctx: CommandContext, action: typeof showKey): CommandResult {
  const configDir = accountConfigDir();
  if (configDir === null) return fail(ctx, NO_KEY_HOME);
  const note = ignoredVerdictKeysNote();
  if (note !== null) ctx.stderr(`${note}\n`);
  return action(ctx, configDir);
}

export const verdictKeyCommand: Command = {
  name: 'verdict-key',
  summary: 'Show the completion-verdict signing key; human-only rotate creates or replaces it.',
  run(ctx: CommandContext): CommandResult {
    const refusal = refuseAgent('verdict-key', ctx);
    if (refusal !== null) return fail(ctx, refusal, 3);
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(USAGE);
      return { exitCode: 0 };
    }
    // An exact match, so a mistyped argument never replaces the key.
    const declared = resolveDeclaredActor(ctx.argv).kind === 'agent';
    const args = declared ? withoutHost(ctx.argv) : ctx.argv;
    const action = args.length === 0 ? showKey : args.length === 1 && args[0] === 'rotate' ? rotate : undefined;
    if (action !== undefined) return onAccountKeys(ctx, action);
    return fail(ctx, `unexpected arguments\n${USAGE}`, 2);
  },
};
