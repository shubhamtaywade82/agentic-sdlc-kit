// packages/cli/src/commands/start.ts
//
// `kit start [path] [--host <host|all>] [--scope user|project]`: the first-run path. It runs
// `kit init` and, when a host is named, `kit host install`, so onboarding is one command.
// A host is never guessed: installing writes into the user's AI tool configuration.

import { HOST_IDS } from '@agentic-sdlc-kit/core';
import { hostCommand } from './host.js';
import { initCommand } from './init.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const USAGE = [
  'Usage: kit start [path] [--host <host|all>] [--scope user|project]',
  '',
  'Initializes the project profile, then installs the agent procedure into the named host.',
  `Hosts: ${HOST_IDS.join(', ')}`,
  'Without --host only the profile is written, and the hosts you can choose are listed.',
].join('\n');

function opt(argv: ReadonlyArray<string>, name: string): string | undefined {
  const i = argv.indexOf(name);
  const value = i === -1 ? undefined : argv[i + 1];
  return value && !value.startsWith('-') ? value : undefined;
}

/** The positional path, skipping the value that follows an option. */
function pathArg(argv: ReadonlyArray<string>): string {
  const optionValues = new Set(
    ['--host', '--scope']
      .map((n) => argv.indexOf(n))
      .filter((i) => i !== -1)
      .map((i) => i + 1),
  );
  const positional = argv.filter((a, i) => !a.startsWith('-') && !optionValues.has(i));
  return positional[0] ?? '.';
}

function nextSteps(host: string | undefined): string {
  if (host === undefined) {
    return `Next: kit start --host <${HOST_IDS.join('|')}|all> to wire your assistant.`;
  }
  return [
    `Next: open ${host === 'all' ? 'your assistant' : host} in this project and give it a ticket.`,
    'The installed procedure makes it drive `kit next --json`; work is complete only when kit says so.',
  ].join('\n');
}

export const startCommand: Command = {
  name: 'start',
  summary: 'First run: initialize the profile and install the agent procedure into one host.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(USAGE);
      return { exitCode: 0 };
    }
    const host = opt(ctx.argv, '--host');
    if (ctx.argv.includes('--host') && host === undefined) {
      ctx.stderr('kit start: --host needs a value');
      return { exitCode: 1 };
    }
    const target = pathArg(ctx.argv);
    const init = await initCommand.run({ ...ctx, argv: [target] });
    if (init.exitCode !== 0 || host === undefined) {
      if (init.exitCode === 0) ctx.stdout(nextSteps(host));
      return init;
    }
    const scope = opt(ctx.argv, '--scope');
    const hostArgs = ['install', host, '--dir', target, ...(scope ? ['--scope', scope] : [])];
    const installed = await hostCommand.run({ ...ctx, argv: hostArgs });
    if (installed.exitCode === 0) ctx.stdout(nextSteps(host));
    return installed;
  },
};
