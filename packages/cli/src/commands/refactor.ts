// packages/cli/src/commands/refactor.ts
//
// `kit refactor` — informational. The refactor workflow is not yet a shipped host
// slash command (docs/roadmap/ECOSYSTEM-BACKLOG.md, section 5). This prints its
// planned lifecycle so an assistant can be asked to follow it.

import type { Command, CommandContext, CommandResult } from './types.js';

export const refactorCommand: Command = {
  name: 'refactor',
  summary: 'Show the refactoring workflow guidance (not yet a host slash command).',
  run(ctx: CommandContext): CommandResult {
    const lines: string[] = [];
    lines.push('kit refactor — Refactoring workflow');
    lines.push('');
    lines.push('The refactor workflow is not yet a shipped host command. Ask your AI assistant');
    lines.push('to follow this lifecycle for a named target module and goal.');
    lines.push('');
    lines.push('Lifecycle (M9):');
    lines.push('  contract → discover-deps → characterization-tests →');
    lines.push('  target-structure → identify-patterns →');
    lines.push('  incremental-refactor → contract-validation →');
    lines.push('  regression-testing → quality-comparison → review');
    lines.push('');
    lines.push('Constraints:');
    lines.push('  - Preserve observable behavior unless behavior changes are');
    lines.push('    explicitly approved.');
    lines.push('  - Establish baseline tests before structural changes.');
    lines.push('  - Do not use a design pattern simply because it exists.');
    lines.push('  - Avoid broad renaming or formatting changes unrelated to the task.');
    ctx.stdout(lines.join('\n'));
    return { exitCode: 0 };
  },
};
