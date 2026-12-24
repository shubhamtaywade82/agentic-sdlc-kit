// packages/cli/src/commands/verdict-key.ts
//
// `kit verdict-key [rotate]` (TK-02): the key that signs completion verdicts. `rotate` is human-only: an
// agent that could replace the key could decide which verdicts the gates believe.

import {
  kitUserConfigDir,
  loadVerdictSigner,
  rotateVerdictKey,
  verdictKeyPath,
} from '@agentic-sdlc-kit/core';
import { humanOnlyRefusal, resolveDeclaredActor } from '../application/human-only.js';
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

/** The arguments without a `--host <name>` declaration. */
function withoutHost(argv: ReadonlyArray<string>): ReadonlyArray<string> {
  const at = argv.indexOf('--host');
  return at < 0 ? argv : [...argv.slice(0, at), ...argv.slice(at + 2)];
}

export const verdictKeyCommand: Command = {
  name: 'verdict-key',
  summary: 'Show the completion-verdict signing key; human-only rotate creates or replaces it.',
  run(ctx: CommandContext): CommandResult {
    const actor = resolveDeclaredActor(ctx.argv);
    if (actor.kind === 'agent' && ctx.argv.includes('rotate')) {
      const what = 'rotating the completion-verdict signing key';
      return fail(ctx, humanOnlyRefusal(what, 'verdict-key rotate', actor.host ?? '(unnamed)'), 3);
    }
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(USAGE);
      return { exitCode: 0 };
    }
    // An exact match, so a mistyped argument never replaces the key.
    const args = actor.kind === 'agent' ? withoutHost(ctx.argv) : ctx.argv;
    if (args.length === 0) return showKey(ctx, kitUserConfigDir());
    if (args.length === 1 && args[0] === 'rotate') return rotate(ctx, kitUserConfigDir());
    return fail(ctx, `unexpected arguments\n${USAGE}`, 2);
  },
};
