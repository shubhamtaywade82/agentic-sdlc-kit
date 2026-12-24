#!/usr/bin/env node
// packages/cli/src/index.ts
//
// `kit` executable entry point. Parses argv, dispatches to a command,
// prints output, and exits.
//
// After a failing run, opt-in kit feedback capture (ADR-0028) may record a sanitized record about
// the kit itself. Capture is off unless .ai-kit/improvement.yml enables it, sends nothing, and
// never changes the exit code.

import { createDispatcher } from './application/dispatcher.js';
import { afterDispatch, captureKitFailure } from './application/improvement/capture.js';
import type { CommandContext } from './commands/types.js';
import { escapeControls } from './output/index.js';

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const ctx: CommandContext = {
    argv,
    cwd: process.cwd(),
    stdout: (s: string) => process.stdout.write(s + '\n'),
    stderr: (s: string) => process.stderr.write(s + '\n'),
  };
  const { dispatch, registry } = createDispatcher();
  const isKnown = (name: string): boolean => registry.get(name) !== undefined;
  let result;
  try {
    result = await dispatch(ctx);
  } catch (e) {
    const command = argv[0] ?? '';
    if (isKnown(command)) {
      await captureKitFailure({ cwd: ctx.cwd, argv, command, exitCode: 2, failure: 'internal-error', message: String(e) });
    }
    throw e;
  }
  if (result.message && result.command !== 'help' && result.command !== 'doctor') {
    // help and doctor write their own output; everything else prints the message.
    process.stdout.write(result.message + '\n');
  }
  await afterDispatch(ctx.cwd, argv, result, isKnown);
  // A pipe drains asynchronously: exiting first cuts large output (such as journal --verify --json) at 64 KiB.
  await new Promise<void>((resolve) => process.stdout.write('', () => resolve()));
  process.exit(result.exitCode);
}

main().catch((e) => {
  process.stderr.write(`kit: internal error: ${escapeControls(String(e))}\n`);
  process.exit(2);
});
