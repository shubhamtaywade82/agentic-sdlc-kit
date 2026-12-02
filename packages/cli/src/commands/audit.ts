// packages/cli/src/commands/audit.ts
//
// `kit audit prompt <spec|tokens>`, `kit audit status [--json]`, `kit audit footprint [--json]`.
// Kit-maintainer tooling for this repository. Every subcommand is read-only: nothing is written, and no model is
// called. The prompts themselves are in docs/audits/; `status` summarises the reports the prompts wrote under
// .ai-kit/reports/audits/. Run from the kit repository root, or pass --dir.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Command, CommandContext, CommandResult } from './types.js';
import { buildStatus, renderStatus, type AuditKind } from './audit-summary.js';

const PROMPT_FILES: Record<AuditKind, string> = {
  spec: 'spec-review.md',
  tokens: 'token-audit.md',
};

const FOOTPRINT_FILES = [
  'AGENTS.md',
  'GEMINI.md',
  'CLAUDE.md',
  'docs/audits/spec-review.md',
  'docs/audits/token-audit.md',
];

/** Files that only the kit repository has. Their presence is what makes a footprint a kit footprint. */
const KIT_MARKERS = ['docs/audits/spec-review.md', 'docs/audits/token-audit.md'];

const USAGE = [
  'Usage: kit audit prompt <spec|tokens> [--dir <repo>]',
  '       kit audit status [--json] [--dir <repo>]',
  '       kit audit footprint [--json] [--dir <repo>]',
  '',
  'Kit maintainers. Read-only: writes nothing and calls no model.',
  '  prompt     print the audit prompt from docs/audits/ for an agent to follow',
  '  status     summarise the audit reports under .ai-kit/reports/audits/',
  '  footprint  size of the instruction files, in bytes and estimated tokens',
].join('\n');

const BOOLEAN_FLAGS = new Set(['--json', '--help', '-h']);

/** The value of `--name value` or `--name=value`; undefined when absent, empty, or followed by another flag. */
function option(argv: ReadonlyArray<string>, name: string): string | undefined {
  const inline = argv.find((a) => a.startsWith(`${name}=`));
  if (inline !== undefined) return inline.slice(name.length + 1) || undefined;
  const i = argv.indexOf(name);
  const value = i === -1 ? undefined : argv[i + 1];
  return value && !value.startsWith('-') ? value : undefined;
}

/**
 * Why these arguments cannot run, or undefined. Refused rather than ignored: a dropped `--dir=repo` would audit
 * the wrong directory, and a misspelt `--jsom` would print the wrong format, both with exit 0.
 */
function refusal(argv: ReadonlyArray<string>): string | undefined {
  const isDir = (a: string): boolean => a === '--dir' || a.startsWith('--dir=');
  const unknown = argv.find((a) => a.startsWith('-') && !BOOLEAN_FLAGS.has(a) && !isDir(a));
  if (unknown !== undefined) return `unknown option '${unknown}'`;
  if (argv.some(isDir) && option(argv, '--dir') === undefined) return '--dir needs a path';
  return undefined;
}

/** The arguments each subcommand takes. Anything beyond them is refused, not dropped. */
const SHAPE: Record<string, { positionals: number; flags: readonly string[] }> = {
  prompt: { positionals: 2, flags: [] },
  status: { positionals: 1, flags: ['--json'] },
  footprint: { positionals: 1, flags: ['--json'] },
};

/** Why a subcommand's arguments cannot run, or undefined. A value it does not use is refused, not ignored. */
function subcommandRefusal(argv: ReadonlyArray<string>): string | undefined {
  const args = positionals(argv);
  const sub = args[0] ?? '';
  const shape = SHAPE[sub];
  if (shape === undefined) return undefined;
  if (args.length > shape.positionals)
    return `unexpected argument '${args[shape.positionals]}' for '${sub}'`;
  const flag = argv.find((a) => a === '--json' && !shape.flags.includes(a));
  return flag === undefined ? undefined : `'${flag}' does not apply to '${sub}'`;
}

/** Positional arguments, with the values of the value-taking options removed. */
function positionals(argv: ReadonlyArray<string>): string[] {
  const out: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]!;
    if (a === '--dir') {
      i += 1;
      continue;
    }
    if (!a.startsWith('-')) out.push(a);
  }
  return out;
}

async function readOrNull(file: string): Promise<string | null> {
  try {
    return await fs.readFile(file, 'utf8');
  } catch {
    return null;
  }
}

async function prompt(ctx: CommandContext, root: string): Promise<CommandResult> {
  const kind = positionals(ctx.argv)[1];
  if (kind !== 'spec' && kind !== 'tokens') {
    ctx.stderr(`kit audit prompt: expected 'spec' or 'tokens' (got '${kind ?? ''}')\n`);
    return { exitCode: 1 };
  }
  const rel = `docs/audits/${PROMPT_FILES[kind]}`;
  const text = await readOrNull(path.join(root, rel));
  if (text === null) {
    ctx.stderr(
      `kit audit prompt: ${rel} not found under ${root}; run this from the kit repository root.\n`,
    );
    return { exitCode: 1 };
  }
  ctx.stdout(text.endsWith('\n') ? text : `${text}\n`);
  return { exitCode: 0 };
}

async function status(ctx: CommandContext, root: string): Promise<CommandResult> {
  const dir = path.join(root, '.ai-kit', 'reports', 'audits');
  let names: string[] = [];
  try {
    names = await fs.readdir(dir);
  } catch {
    names = [];
  }
  const files: Array<{ name: string; text: string }> = [];
  for (const name of names.sort()) {
    const text = await readOrNull(path.join(dir, name));
    if (text !== null) files.push({ name, text });
  }
  const result = buildStatus(files);
  ctx.stdout(
    ctx.argv.includes('--json') ? `${JSON.stringify(result, null, 2)}\n` : renderStatus(result),
  );
  return { exitCode: 0 };
}

interface FootprintRow {
  file: string;
  bytes: number;
  chars: number;
  estimatedTokens: number;
}

/** Measures each instruction file that exists, and names the ones that do not. */
async function measureFootprint(
  root: string,
): Promise<{ rows: FootprintRow[]; missing: string[] }> {
  const rows: FootprintRow[] = [];
  const missing: string[] = [];
  for (const rel of FOOTPRINT_FILES) {
    const text = await readOrNull(path.join(root, rel));
    if (text === null) {
      missing.push(rel);
      continue;
    }
    const chars = [...text].length;
    rows.push({
      file: rel,
      bytes: Buffer.byteLength(text, 'utf8'),
      chars,
      // A rough estimate for English prose and code: about four characters per token. Not a measurement.
      estimatedTokens: Math.ceil(chars / 4),
    });
  }
  return { rows, missing };
}

async function footprint(ctx: CommandContext, root: string): Promise<CommandResult> {
  const { rows, missing } = await measureFootprint(root);
  // Nothing measured is a failure, not an empty table: the command was most likely run in the wrong directory.
  if (rows.length === 0) {
    ctx.stderr(
      `kit audit footprint: none of the ${FOOTPRINT_FILES.length} instruction files were found under ${root}; run this from the kit repository root, or pass --dir.\n`,
    );
    return { exitCode: 1 };
  }
  // Instruction files alone do not make a kit repository. AGENTS.md is common elsewhere, so without a kit
  // audit prompt the footprint would report a success that describes some other project.
  if (!rows.some((r) => KIT_MARKERS.includes(r.file))) {
    ctx.stderr(
      `kit audit footprint: no kit audit prompt (docs/audits/) under ${root}; this is not the kit repository. Pass --dir.\n`,
    );
    return { exitCode: 1 };
  }
  const total = rows.reduce((s, r) => s + r.estimatedTokens, 0);
  if (ctx.argv.includes('--json')) {
    ctx.stdout(
      `${JSON.stringify({ schemaVersion: 1, files: rows, missing, estimatedTokensTotal: total, usage: 'UNKNOWN' }, null, 2)}\n`,
    );
    return { exitCode: 0 };
  }
  const lines = [
    'Instruction footprint (bytes and characters are COMPUTED; tokens are ESTIMATED at chars/4)',
    '',
    ...rows.map(
      (r) =>
        `  ${r.file.padEnd(30)} ${String(r.bytes).padStart(8)} B  ${String(r.estimatedTokens).padStart(7)} tok`,
    ),
    '',
    `  ${'total'.padEnd(30)} ${' '.repeat(12)}${String(total).padStart(7)} tok`,
    '',
    ...(missing.length > 0 ? [`Not found: ${missing.join(', ')}`, ''] : []),
    'Actual token usage: UNKNOWN. This repository records no provider usage.',
  ];
  ctx.stdout(`${lines.join('\n')}\n`);
  return { exitCode: 0 };
}

export const auditCommand: Command = {
  name: 'audit',
  summary:
    'Kit maintainers: print an audit prompt, summarise audit reports, or size the instruction files.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const sub = positionals(ctx.argv)[0];
    const asked = ctx.argv.includes('--help') || ctx.argv.includes('-h');
    if (asked || sub === undefined) {
      ctx.stdout(`${USAGE}\n`);
      // Asking for help is success, whether or not a subcommand was given.
      return { exitCode: asked || sub !== undefined ? 0 : 1 };
    }
    const why = refusal(ctx.argv) ?? subcommandRefusal(ctx.argv);
    if (why !== undefined) {
      ctx.stderr(`kit audit: ${why}\n${USAGE}\n`);
      return { exitCode: 1 };
    }
    const root = path.resolve(ctx.cwd, option(ctx.argv, '--dir') ?? '.');
    if (sub === 'prompt') return prompt(ctx, root);
    if (sub === 'status') return status(ctx, root);
    if (sub === 'footprint') return footprint(ctx, root);
    ctx.stderr(`kit audit: unknown subcommand '${sub}'\n${USAGE}\n`);
    return { exitCode: 1 };
  },
};
