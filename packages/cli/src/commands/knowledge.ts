// packages/cli/src/commands/knowledge.ts
//
// `kit knowledge export --dry-run --namespace <name> [--json]` (ADR-0027, ADR-0030): shows which graduated
// memory entries this repository would share, after the secret scan.
// `kit knowledge export --bundle <file> --namespace <name>`: writes those entries to a new local bundle file.
// `kit knowledge import --bundle <file> --namespace <name>`: verifies a bundle and adds it to a local namespace.
// There is no transport: nothing is fetched, pushed or sent.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  importKnowledgeBundle,
  knowledgeExportBundle,
  knowledgeExportDryRun,
  parseKnowledgeBundle,
} from '@agentic-sdlc-kit/core';
import type { Command, CommandContext, CommandResult } from './types.js';

const HELP = `Usage: kit knowledge <export|import> --namespace <name> [...]

  export --dry-run --namespace <name> [--json]
      Shows the graduated memory entries this repository would share, after a secret scan. Nothing written.
  export --bundle <file> --namespace <name>
      Writes those entries to a new local bundle file (refuses to overwrite). Nothing is sent.
  import --bundle <file> --namespace <name>
      Verifies a bundle (digest, graduation, secret scan) and adds its entries to a local namespace.
      Imported entries are reference evidence, not local policy. Any conflict refuses the whole import.

Only graduated entries (ADR-0030) are considered. There is no transport (ADR-0027).
`;

function flag(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

function fail(ctx: CommandContext, message: string, exitCode = 1): CommandResult {
  ctx.stderr(`kit knowledge: ${message}\n`);
  return { exitCode, message };
}

async function dryRun(ctx: CommandContext, root: string, namespace: string): Promise<CommandResult> {
  const res = await knowledgeExportDryRun(root, namespace);
  if (!res.ok) return fail(ctx, res.error.message);
  if (ctx.argv.includes('--json')) {
    ctx.stdout(`${JSON.stringify(res.value, null, 2)}\n`);
    return { exitCode: 0 };
  }
  const m = res.value;
  const lines = [
    `Dry run for namespace ${m.namespace}: nothing written, nothing sent.`,
    `Scanned ${m.scanned} memory ${m.scanned === 1 ? 'entry' : 'entries'}: ${m.shared.length} exportable, ${m.keptLocal} kept local, ${m.refused.length} refused by the secret scan.`,
    ...m.shared.map((s) => `  share  ${s.id}  ${s.title}`),
    ...m.refused.map((r) => `  refuse ${r.id}  ${r.reason}`),
  ];
  ctx.stdout(`${lines.join('\n')}\n`);
  return { exitCode: 0 };
}

async function writeBundle(ctx: CommandContext, root: string, file: string, namespace: string): Promise<CommandResult> {
  const built = await knowledgeExportBundle(root, namespace, new Date());
  if (!built.ok) return fail(ctx, built.error.message);
  const target = path.resolve(ctx.cwd, file);
  try {
    await fs.writeFile(target, `${JSON.stringify(built.value.bundle, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  } catch (cause) {
    const reason = (cause as { code?: string }).code === 'EEXIST' ? 'the file exists; refusing to overwrite' : 'cannot write the file';
    return fail(ctx, `${reason}: ${file}`);
  }
  const { bundle, refused, keptLocal, scanned } = built.value;
  const lines = [
    `Wrote ${bundle.entries.length} entries to ${file} for namespace ${namespace}. Nothing was sent.`,
    `Scanned ${scanned} memory ${scanned === 1 ? 'entry' : 'entries'}: ${bundle.entries.length} bundled, ${keptLocal} kept local, ${refused.length} refused by the secret scan.`,
    ...refused.map((r) => `  refuse ${r.id}  ${r.reason}`),
  ];
  ctx.stdout(`${lines.join('\n')}\n`);
  return { exitCode: 0 };
}

async function importBundle(ctx: CommandContext, root: string, file: string, namespace: string): Promise<CommandResult> {
  let json: unknown;
  try {
    json = JSON.parse(await fs.readFile(path.resolve(ctx.cwd, file), 'utf8'));
  } catch (cause) {
    return fail(ctx, `cannot read ${file} as JSON: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
  const bundle = parseKnowledgeBundle(json);
  if (!bundle.ok) return fail(ctx, bundle.error.message);
  const res = await importKnowledgeBundle(root, bundle.value, namespace);
  if (!res.ok) return fail(ctx, res.error.message);
  const { added, unchanged } = res.value;
  ctx.stdout(
    `Imported into namespace ${namespace}: ${added.length} added, ${unchanged.length} unchanged. Imported entries are reference evidence, not local policy.\n`,
  );
  return { exitCode: 0 };
}

async function exportCommand(ctx: CommandContext, root: string, namespace: string): Promise<CommandResult> {
  if (ctx.argv.includes('--dry-run')) return dryRun(ctx, root, namespace);
  const file = flag(ctx.argv, '--bundle');
  if (file !== undefined) return writeBundle(ctx, root, file, namespace);
  return fail(ctx, 'export needs --dry-run or --bundle <file>; there is no transport (ADR-0027)', 2);
}

export const knowledgeCommand: Command = {
  name: 'knowledge',
  summary: 'Export and import graduated memory as local bundles, per namespace (ADR-0027).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h') || ctx.argv.length === 0) {
      ctx.stdout(HELP);
      return { exitCode: 0 };
    }
    const sub = ctx.argv.find((a) => !a.startsWith('-'));
    if (sub !== 'export' && sub !== 'import') {
      ctx.stderr(`kit knowledge: unknown subcommand "${sub ?? ''}"\n${HELP}`);
      return { exitCode: 2, message: 'unknown subcommand' };
    }
    const namespace = flag(ctx.argv, '--namespace');
    if (namespace === undefined) return fail(ctx, '--namespace <name> is required', 2);
    const root = path.resolve(ctx.cwd);
    if (sub === 'export') return exportCommand(ctx, root, namespace);
    const file = flag(ctx.argv, '--bundle');
    if (file === undefined) return fail(ctx, 'import needs --bundle <file>', 2);
    return importBundle(ctx, root, file, namespace);
  },
};
