// packages/cli/src/commands/import.ts
//
// `kit import spec-kit <spec.md> [--id FEATURE-NNN] [--out <dir>] [--force]`: converts a GitHub
// Spec Kit spec into SPEC.md under docs/specifications/<id>/ and validates the result.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { convertSpecKitSpec, loadSpecification } from '@agentic-sdlc-kit/core';
import type { Command, CommandContext, CommandResult } from './types.js';

const USAGE = [
  'Usage: kit import spec-kit <spec.md> [--id FEATURE-NNN] [--out <dir>] [--force]',
  '',
  'Writes <out>/SPEC.md (default docs/specifications/<id>) and validates it. Fields Spec Kit has no',
  'equivalent for are marked "Not stated"; review them before starting work.',
].join('\n');

function opt(argv: ReadonlyArray<string>, name: string): string | undefined {
  const i = argv.indexOf(name);
  const value = i === -1 ? undefined : argv[i + 1];
  return value && !value.startsWith('-') ? value : undefined;
}

function sourceArg(argv: ReadonlyArray<string>): string | undefined {
  const values = new Set(
    ['--id', '--out']
      .map((n) => argv.indexOf(n))
      .filter((i) => i !== -1)
      .map((i) => i + 1),
  );
  return argv.slice(1).find((a, i) => !a.startsWith('-') && !values.has(i + 1));
}

async function exists(file: string): Promise<boolean> {
  return fs.access(file).then(
    () => true,
    () => false,
  );
}

/** The source markdown, or the message to report when it cannot be read. */
async function readSource(ctx: CommandContext, source: string): Promise<string | Error> {
  return fs.readFile(path.resolve(ctx.cwd, source), 'utf8').catch((e: Error) => e);
}

async function writeSpec(ctx: CommandContext, markdown: string): Promise<CommandResult> {
  const id = /^# ([A-Z]+-\d+):/.exec(markdown)![1]!;
  const dir = path.resolve(
    ctx.cwd,
    opt(ctx.argv, '--out') ?? path.join('docs', 'specifications', id),
  );
  const target = path.join(dir, 'SPEC.md');
  if ((await exists(target)) && !ctx.argv.includes('--force')) {
    ctx.stderr(`kit import: ${target} exists; use --force to replace it`);
    return { exitCode: 1 };
  }
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(target, markdown);
  const checked = await loadSpecification(dir);
  ctx.stdout(`kit import: wrote ${target}`);
  if (!checked.ok)
    ctx.stderr(`kit import: written, but validation failed: ${checked.error.message}`);
  return { exitCode: checked.ok ? 0 : 1 };
}

export const importCommand: Command = {
  name: 'import',
  summary: 'Import a GitHub Spec Kit spec.md as a kit specification.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(USAGE);
      return { exitCode: 0 };
    }
    const source = sourceArg(ctx.argv);
    if (ctx.argv[0] !== 'spec-kit' || source === undefined) {
      ctx.stderr(USAGE);
      return { exitCode: 1 };
    }
    const markdown = await readSource(ctx, source);
    if (markdown instanceof Error) {
      ctx.stderr(`kit import: cannot read ${source}: ${markdown.message}`);
      return { exitCode: 2 };
    }
    const converted = convertSpecKitSpec(markdown, { id: opt(ctx.argv, '--id') });
    if (!converted.ok) {
      ctx.stderr(`kit import: ${converted.error.message}`);
      return { exitCode: 1 };
    }
    return writeSpec(ctx, converted.value);
  },
};
