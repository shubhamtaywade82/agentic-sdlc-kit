// packages/cli/src/commands/install/format.ts
// Human-readable output for the install command: dry-run plan, result, and help.

import type { PluginLinkResult } from '../plugin-linker.js';

export interface DryRunPlan {
  profile: string;
  stack: string;
  dryRun: boolean;
  plugins: string[];
  operations: Array<{ path: string; kind: string; sha256: string }>;
}

export function formatDryRun(plan: DryRunPlan): string {
  const lines: string[] = [
    'kit install --dry-run',
    `  Profile: ${plan.profile}`,
    `  Stack:   ${plan.stack}`,
    '',
    'Planned operations:',
  ];
  for (const op of plan.operations) {
    lines.push(`  ${op.kind.padEnd(20)} ${op.path}`);
  }
  if (plan.plugins.length > 0) {
    lines.push(`  link${' '.repeat(17)}.claude/plugins/ (${plan.plugins.join(', ')})`);
  }
  lines.push('');
  lines.push(`${plan.operations.length} operation(s) planned. Run without --dry-run to execute.`);
  lines.push('');
  return lines.join('\n');
}

export interface InstallResult {
  installed: boolean;
  profile: string;
  stack: string;
  writtenFiles: string[];
  skippedFiles: string[];
  plugins: PluginLinkResult[];
  ownershipManifest: string;
}

export function formatResult(r: InstallResult): string {
  const lines: string[] = [
    r.installed
      ? 'kit install: SUCCESS'
      : 'kit install: COMPLETED WITH PROBLEMS (see plugin status below)',
    `  Profile:      ${r.profile}`,
    `  Stack:        ${r.stack}`,
    `  Written:      ${r.writtenFiles.length} file(s)`,
  ];
  for (const f of r.writtenFiles) {
    lines.push(`    + ${f}`);
  }
  if (r.skippedFiles.length > 0) {
    lines.push(`  Skipped:      ${r.skippedFiles.length} existing file(s)`);
    for (const f of r.skippedFiles) {
      lines.push(`    ~ ${f}`);
    }
  }
  lines.push(...pluginLines(r.plugins));
  lines.push(`  Ownership:    ${r.ownershipManifest}`);
  lines.push('');
  return lines.join('\n');
}

function pluginLines(plugins: readonly PluginLinkResult[]): string[] {
  if (plugins.length === 0) return [];
  const lines = [`  Plugins:      ${plugins.length} runtime plugin(s)`];
  for (const p of plugins) {
    if (p.status === 'linked') {
      lines.push(`    + ${p.name} -> ${p.linkPath}`);
    } else if (p.status === 'already-linked') {
      lines.push(`    ~ ${p.name} (already linked)`);
    } else {
      // incomplete / not-found: a plugin the profile promised but could
      // not deliver. Report loudly; never claim it is installed.
      lines.push(`    ! ${p.name}: ${p.status} — ${p.detail ?? ''}`);
    }
  }
  // A link is not an activation: Claude Code does not scan a project's .claude/plugins/.
  lines.push('    ! Claude Code does not load plugins from .claude/plugins/. To activate them,');
  lines.push('      run `kit host install claude-code` (docs/HOST_INTEGRATIONS.md, Step 1).');
  return lines;
}

export function formatHelp(): string {
  return [
    'Usage: kit install [--profile <profile>] [--stack <stack>] [--dry-run] [--json]',
    '',
    'Install and configure kit environment, instructions, commands, and stack packs.',
    '',
    'Profiles:',
    '  minimal      Core instructions and essential skills only (no plugins)',
    '  full-sdlc    Complete workflows, templates, and the runtime guard plugins (default)',
    '  runtime      Runtime governance, secret protection, and model routing plugins',
    '',
    'The full-sdlc and runtime profiles link the four guard plugins',
    '(sdlc-guard, secret-guard, model-router, run-observer) into',
    '.claude/plugins/. Claude Code does not load plugins from that',
    'directory: run `kit host install claude-code` to activate them with stop-gate',
    'and session-brief (docs/HOST_INTEGRATIONS.md, Step 1; pass --no-guard to skip). They need no build',
    'step: Claude Code loads their TypeScript hooks modules directly (v2.1.287+).',
    '',
    'Options:',
    '  --stack <id> Stack pack to activate (e.g. node-typescript, ruby-rails)',
    '  --dir <path> Project directory to install into (default: current directory)',
    '  --dry-run    Preview planned operations without writing files',
    '  --json       Output machine-readable installation status',
    '  --help       Show this message',
    '',
  ].join('\n');
}
