// packages/cli/src/commands/context.ts
//
// `kit context [--files a,b] [--stack s,t] [--json]` (platform roadmap Phase 3).
// Read-only. Prints the task-scoped project context that agentic-mods and other
// hosts consume. Without --files it reports the project but no task-scoped rules.
//
// `kit context --session` (PORT-12, ADR-0035) is a different scope on the
// same noun: the SESSION-START brief — active feature runs with their next
// invocations, blocking questions, recovery feedback and advisory lessons,
// the last verification, and the stop-gate record. The classic Claude Code
// SessionStart hook (plugins/session-brief) runs exactly this: on that
// event, plain stdout becomes model context, so the first prompt of a
// session already knows what the kit knows.

import path from 'node:path';
import { composeSessionBrief, projectContext, renderSessionBrief } from '@agentic-sdlc-kit/core';
import type { ProjectContext } from '@agentic-sdlc-kit/contracts';
import { ProjectContextSchema } from '@agentic-sdlc-kit/contracts';
import type { Command, CommandContext, CommandResult } from './types.js';
import { constitutionAdapters } from '../application/rule-adapters/index.js';

function flagList(argv: readonly string[], name: string): string[] | undefined {
  const i = argv.indexOf(name);
  if (i < 0) return undefined;
  return (argv[i + 1] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

function renderContext(c: ProjectContext): string {
  const gate = c.constitution.gate ?? 'not evaluated';
  const verification = c.verification ? `${c.verification.status} (${c.verification.runId})` : 'none recorded';
  const lines = [
    `Project:       ${c.project.name}`,
    `Stacks:        ${c.project.stacks.join(', ') || 'none declared'}`,
    `Constitution:  ${c.constitution.present ? `${c.constitution.ruleCount} rule(s)` : 'absent'}, required: ${c.constitution.required}, gate: ${gate}`,
    `Last verify:   ${verification}`,
    `Files:         ${c.files.length > 0 ? c.files.join(', ') : 'none given'}`,
    '',
    `Applicable rules (${c.rules.length}):`,
    ...c.rules.map((r) => `  - ${r.id} [${r.mode}] ${r.statement}`),
    `Patterns: ${c.patterns.length}   Decision records: ${c.decisions.length}`,
  ];
  for (const note of c.notes) lines.push(`note: ${note}`);
  return `${lines.join('\n')}\n`;
}

export const contextCommand: Command = {
  name: 'context',
  summary: 'Show project context for the given files, or the session-start brief (--session).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(
        [
          'Usage: kit context [--files a,b] [--stack s,t] [--json]',
          '       kit context --session [--json]',
          '',
          'Default: task-scoped project context for the given files (read-only).',
          '--session: the session-start brief (PORT-12) — active feature runs',
          '  with their next invocations, blocking questions, recovery feedback,',
          '  advisory lessons, the last verification, and the stop-gate record.',
          '  Bounded, advisory, and fail-soft: unreadable sections degrade to notes.',
        ].join('\n') + '\n',
      );
      return { exitCode: 0 };
    }

    // Session mode (PORT-12): a different scope on the same noun. The
    // brief is read-only and advisory; failure degrades to notes, so a
    // session start is never blocked by state problems.
    if (ctx.argv.includes('--session')) {
      const res = await composeSessionBrief(path.resolve(ctx.cwd));
      if (!res.ok) {
        ctx.stderr(`kit context: ${res.error.message}\n`);
        return { exitCode: 1, message: res.error.message };
      }
      const isJson = ctx.argv.includes('--json');
      ctx.stdout(
        isJson ? `${JSON.stringify(res.value, null, 2)}\n` : `${renderSessionBrief(res.value)}\n`,
      );
      return { exitCode: 0 };
    }

    const result = await projectContext(path.resolve(ctx.cwd), {
      files: flagList(ctx.argv, '--files'),
      stacks: flagList(ctx.argv, '--stack'),
      adapters: constitutionAdapters(),
    });
    if (!result.ok) {
      ctx.stderr(`kit context: ${result.error.message}\n`);
      return { exitCode: 1, message: result.error.message };
    }
    const payload = ProjectContextSchema.parse(result.value);
    ctx.stdout(ctx.argv.includes('--json') ? `${JSON.stringify(payload, null, 2)}\n` : renderContext(payload));
    return { exitCode: 0 };
  },
};
