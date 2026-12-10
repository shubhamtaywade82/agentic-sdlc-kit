// packages/cli/src/commands/quick-check.ts
//
// `kit quick-check <file>`. PORT-3 (from the cursor-kit synthesis): run
// the first quick-check rule matching the file, as declared by the
// project profile (.ai-kit/project.yml, verification.quickChecks).
//
// ADVISORY BY DESIGN: the command's output is feedback for the agent at
// edit time (capped at QUICK_CHECK_OUTPUT_CAP chars) and this command
// never gates anything — a failing check still exits 0. Enforcement
// belongs to the phase gates, not to a per-edit helper. Exit 1 only for
// usage errors or an unreadable profile (fail closed on config, not on
// check results).

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  formatQuickCheck,
  parseProfileFromYaml,
  runQuickCheck,
  repoRelative,
} from '@agentic-sdlc-kit/core';
import type { Command, CommandContext, CommandResult } from './types.js';

export const quickCheckCommand: Command = {
  name: 'quick-check',
  summary: 'Run the matching per-edit quick check for a file (advisory, never gating).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(
        [
          'kit quick-check — Run the matching per-edit quick check for a file.',
          '',
          'USAGE:',
          '  kit quick-check <file>',
          '',
          'Matches <file> (repo-relative) against verification.quickChecks in',
          '.ai-kit/project.yml and runs the first matching rule with {file}',
          'substituted. Output is capped and the exit code is 0 unless the',
          'usage is wrong or the profile cannot be read — a failing check is',
          'feedback, never a gate.',
        ].join('\n'),
      );
      return { exitCode: 0 };
    }

    const fileArg = ctx.argv.find((a) => !a.startsWith('-'));
    if (!fileArg) {
      ctx.stderr('kit quick-check: missing <file> argument (see --help)\n');
      return { exitCode: 1, message: 'missing <file> argument' };
    }

    const configPath = path.join(ctx.cwd, '.ai-kit', 'project.yml');
    let profileYaml: string;
    try {
      profileYaml = await fs.readFile(configPath, 'utf8');
    } catch {
      ctx.stderr(`kit quick-check: no readable profile at ${configPath}\n`);
      return { exitCode: 1, message: 'no readable profile' };
    }
    const profileRes = parseProfileFromYaml(profileYaml);
    if (!profileRes.ok) {
      ctx.stderr(`kit quick-check: invalid profile: ${profileRes.error.message}\n`);
      return { exitCode: 1, message: 'invalid profile' };
    }

    const file = repoRelative(ctx.cwd, path.resolve(ctx.cwd, fileArg));
    const result = await runQuickCheck(profileRes.value, ctx.cwd, file);
    ctx.stdout(formatQuickCheck(file, result) + '\n');
    // Advisory: the check's failure is data, not an exit condition.
    return { exitCode: 0 };
  },
};
