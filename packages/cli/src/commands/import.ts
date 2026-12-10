// packages/cli/src/commands/import.ts
//
// `kit import spec-kit <spec.md>` and `kit import openspec <change-dir> --id FEATURE-NNN`, each with
// [--out <dir>] [--force]: converts another tool's spec into SPEC.md under
// docs/specifications/<id>/ and validates the result. `kit import tasks <tasks.md>` converts a
// tasks.md into docs/plans/<id>/plan.json.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  convertOpenSpecChange,
  convertSpecKitSpec,
  convertTasksMarkdown,
  loadSpecification,
  type OpenSpecChange,
} from '@agentic-sdlc-kit/core';
import type { Result } from '@agentic-sdlc-kit/contracts';
import type { Command, CommandContext, CommandResult } from './types.js';

const USAGE = [
  'Usage: kit import spec-kit <spec.md> [--id FEATURE-NNN] [--out <dir>] [--force]',
  '       kit import openspec <change-dir> --id FEATURE-NNN [--out <dir>] [--force]',
  '       kit import tasks <tasks.md> --id FEATURE-NNN --verify "<command>" [--out <dir>] [--force]',
  '',
  'Writes <out>/SPEC.md (default docs/specifications/<id>) and validates it. Fields the source has no',
  'equivalent for are marked "Not stated"; review them before starting work.',
  'OpenSpec reads <change-dir>/proposal.md and <change-dir>/specs/**/spec.md.',
  'tasks writes <out>/plan.json (default docs/plans/<id>). Neither tool records how a task is verified,',
  'so every task gets --verify (split on spaces, no shell), its description as the criterion, scope s',
  'and risk medium. Ticked tasks are skipped. Edit plan.json to tighten them.',
].join('\n');

function opt(argv: ReadonlyArray<string>, name: string): string | undefined {
  const i = argv.indexOf(name);
  const value = i === -1 ? undefined : argv[i + 1];
  return value && !value.startsWith('-') ? value : undefined;
}

function sourceArg(argv: ReadonlyArray<string>): string | undefined {
  const values = new Set(
    ['--id', '--out', '--verify']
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

/** Every spec.md below `dir`, in path order so ids are stable. */
async function findSpecFiles(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(
    entries.map(async (e) => {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) return findSpecFiles(full);
      return e.name === 'spec.md' ? [full] : [];
    }),
  );
  return nested.flat().sort();
}

async function readOpenSpecChange(changeDir: string): Promise<OpenSpecChange> {
  const proposal = await fs.readFile(path.join(changeDir, 'proposal.md'), 'utf8');
  const files = await findSpecFiles(path.join(changeDir, 'specs'));
  return {
    name: path.basename(changeDir),
    proposal,
    specs: await Promise.all(files.map((f) => fs.readFile(f, 'utf8'))),
  };
}

type Converted = { ok: true; markdown: string } | { ok: false; exitCode: number; message: string };

/** The converted SPEC.md, or why it could not be produced (exit 2: unreadable input, 1: not convertible). */
async function convertSource(
  format: string,
  source: string,
  id: string | undefined,
): Promise<Converted> {
  let result: Result<string>;
  try {
    result =
      format === 'openspec'
        ? convertOpenSpecChange(await readOpenSpecChange(source), { id: id ?? '' })
        : convertSpecKitSpec(await fs.readFile(source, 'utf8'), { id });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return { ok: false, exitCode: 2, message: `cannot read ${source}: ${reason}` };
  }
  return result.ok
    ? { ok: true, markdown: result.value }
    : { ok: false, exitCode: 1, message: result.error.message };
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

async function importTasks(ctx: CommandContext, source: string): Promise<CommandResult> {
  const id = opt(ctx.argv, '--id');
  const verify = opt(ctx.argv, '--verify')?.split(/\s+/).filter(Boolean);
  if (id === undefined || verify === undefined) {
    ctx.stderr('kit import: tasks needs --id FEATURE-NNN and --verify "<command>"');
    return { exitCode: 1 };
  }
  const converted = convertTasksMarkdown(
    await fs.readFile(path.resolve(ctx.cwd, source), 'utf8').catch(() => ''),
    { id, verify },
  );
  if (!converted.ok) {
    ctx.stderr(`kit import: ${converted.error.message}`);
    return { exitCode: 1 };
  }
  const dir = path.resolve(ctx.cwd, opt(ctx.argv, '--out') ?? path.join('docs', 'plans', id));
  const target = path.join(dir, 'plan.json');
  if ((await exists(target)) && !ctx.argv.includes('--force')) {
    ctx.stderr(`kit import: ${target} exists; use --force to replace it`);
    return { exitCode: 1 };
  }
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(target, `${JSON.stringify(converted.value.plan, null, 2)}\n`);
  const skipped = converted.value.skippedDone;
  const note =
    skipped > 0 ? `, ${skipped} already-checked task${skipped === 1 ? '' : 's'} skipped` : '';
  ctx.stdout(`kit import: wrote ${target} (${converted.value.plan.tasks.length} tasks${note})`);
  return { exitCode: 0 };
}

export const importCommand: Command = {
  name: 'import',
  summary:
    'Import a Spec Kit spec, an OpenSpec change, or a tasks.md (spec or plan) as kit artifacts.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(USAGE);
      return { exitCode: 0 };
    }
    const format = ctx.argv[0];
    const source = sourceArg(ctx.argv);
    if (format === 'tasks' && source !== undefined) return importTasks(ctx, source);
    if ((format !== 'spec-kit' && format !== 'openspec') || source === undefined) {
      ctx.stderr(USAGE);
      return { exitCode: 1 };
    }
    if (format === 'openspec' && opt(ctx.argv, '--id') === undefined) {
      ctx.stderr('kit import: OpenSpec has no feature number, so --id FEATURE-NNN is required');
      return { exitCode: 1 };
    }
    const converted = await convertSource(
      format,
      path.resolve(ctx.cwd, source),
      opt(ctx.argv, '--id'),
    );
    if (!converted.ok) {
      ctx.stderr(`kit import: ${converted.message}`);
      return { exitCode: converted.exitCode };
    }
    return writeSpec(ctx, converted.markdown);
  },
};
