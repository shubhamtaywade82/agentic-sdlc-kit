// packages/cli/src/commands/learning.ts
//
// `kit learning record|propose|status|migrate-memory|graduate` (platform roadmap Phase 6, ADR-0025;
// issue #47, ADR-0030).
//   record          append one privacy-safe LearningEvent from a JSON file
//   propose         distill recurring rule violations into memory candidates (never rules)
//   status          counts of events and candidates, including expired ones
//   migrate-memory  copy legacy MemoryEntry records into the canonical file; keeps the original
//   graduate        apply the hold-out delta of two bench reports to one memory entry

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_GRADUATION_POLICY,
  applyDeltaToMemory,
  appendLearningEvent,
  benchDeltaFromReports,
  distillCandidates,
  engineeringMemoryPath,
  expiredCandidates,
  migrateMemoryEntries,
  readEngineeringMemory,
  readLearningEvents,
  retireExpiredCandidates,
  writeEngineeringMemory,
} from '@agentic-sdlc-kit/core';
import {
  BenchReportSchema,
  Errors,
  err,
  ok,
  type BenchReport,
  type EngineeringMemoryEntry,
  type MemoryEntry,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import type { Command, CommandContext, CommandResult } from './types.js';

const HELP = `Usage: kit learning <record|propose|status|migrate-memory|graduate>

  record --file <event.json>   Append one learning event (no free text is accepted).
  propose                      Propose memory candidates from recurring rule violations.
  status                       Show event and candidate counts, including expired candidates.
  migrate-memory               Copy legacy memory into the canonical file; the original is kept.
  graduate --entry <id> --baseline <report.json> --candidate <report.json>
                               Apply the hold-out delta of two bench reports to one entry (ADR-0030).
`;

function flag(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

async function record(ctx: CommandContext, root: string): Promise<CommandResult> {
  const file = flag(ctx.argv, '--file');
  if (file === undefined) return fail(ctx, 'record needs --file <event.json>', 2);
  let input: unknown;
  try {
    input = JSON.parse(await fs.readFile(path.resolve(ctx.cwd, file), 'utf8'));
  } catch (cause) {
    return fail(ctx, `cannot read ${file} as JSON: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
  const res = await appendLearningEvent(root, input);
  if (!res.ok) return fail(ctx, res.error.message);
  ctx.stdout(`recorded ${res.value.id}\n`);
  return { exitCode: 0 };
}

async function propose(ctx: CommandContext, root: string): Promise<CommandResult> {
  const events = await readLearningEvents(root);
  if (!events.ok) return fail(ctx, events.error.message);
  const existing = await readEngineeringMemory(root);
  if (!existing.ok) return fail(ctx, existing.error.message);
  const known = new Set(existing.value.map((e) => e.id));
  const fresh = distillCandidates(events.value, new Date()).filter((c) => !known.has(c.id));
  const merged: EngineeringMemoryEntry[] = [...existing.value, ...fresh];
  const written = await writeEngineeringMemory(root, merged);
  if (!written.ok) return fail(ctx, written.error.message);
  const retired = await retireExpiredCandidates(root, new Date());
  if (!retired.ok) return fail(ctx, retired.error.message);
  ctx.stdout(
    `candidates added: ${fresh.length}; retired after their TTL without evidence: ${retired.value.length} (kept, never deleted)\n`,
  );
  return { exitCode: 0 };
}

async function status(ctx: CommandContext, root: string): Promise<CommandResult> {
  const events = await readLearningEvents(root);
  if (!events.ok) return fail(ctx, events.error.message);
  const memory = await readEngineeringMemory(root);
  if (!memory.ok) return fail(ctx, memory.error.message);
  const candidates = memory.value.filter((e) => e.tags.includes('candidate'));
  const reviewed = candidates.filter((e) => e.tags.includes('reviewed')).length;
  const expired = expiredCandidates(memory.value, new Date()).length;
  ctx.stdout(
    `events: ${events.value.length}\ncandidates: ${candidates.length} (reviewed ${reviewed}, expired unreviewed ${expired})\n`,
  );
  return { exitCode: 0 };
}

async function migrateMemory(ctx: CommandContext, root: string, dryRun: boolean): Promise<CommandResult> {
  // The legacy store has always been written under <root>/.ai-kit, independent of KIT_STATE_DIR.
  const legacyFile = path.join(root, '.ai-kit', 'state', 'memory.json');
  let legacy: MemoryEntry[];
  try {
    const data = JSON.parse(await fs.readFile(legacyFile, 'utf8')) as { entries?: MemoryEntry[] };
    legacy = Array.isArray(data.entries) ? data.entries : [];
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') {
      ctx.stdout('no legacy memory to migrate\n');
      return { exitCode: 0 };
    }
    return fail(ctx, `cannot read the legacy memory file: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
  const existing = await readEngineeringMemory(root);
  if (!existing.ok) return fail(ctx, existing.error.message);
  const known = new Set(existing.value.map((e) => e.id));
  const { entries, lossy } = migrateMemoryEntries(legacy);
  const added = entries.filter((e) => !known.has(e.id));
  const summary = `${added.length} of ${legacy.length} legacy entr${legacy.length === 1 ? 'y' : 'ies'}`;
  if (dryRun) return previewMigration(ctx, engineeringMemoryPath(root), summary, added, lossy);
  const written = await writeEngineeringMemory(root, [...existing.value, ...added]);
  if (!written.ok) return fail(ctx, written.error.message);
  ctx.stdout(`migrated ${summary}; the original is kept\n`);
  for (const line of lossy) ctx.stdout(`  lossy: ${line}\n`);
  return { exitCode: 0 };
}

/** Preview only: names the destination and every lossy field, and touches no file. */
function previewMigration(
  ctx: CommandContext,
  destination: string,
  summary: string,
  added: readonly EngineeringMemoryEntry[],
  lossy: readonly string[],
): CommandResult {
  ctx.stdout(`dry run: would migrate ${summary} to ${destination}; no files were written\n`);
  for (const e of added) ctx.stdout(`  + ${e.id}  level=${e.level} scope=${e.scope}/${e.scopeId}\n`);
  for (const line of lossy) ctx.stdout(`  lossy: ${line}\n`);
  return { exitCode: 0 };
}

/** A bench report is read only if it parses against the contract; a malformed one is never scored. */
async function readBenchReport(cwd: string, file: string): Promise<Result<BenchReport>> {
  let json: unknown;
  try {
    json = JSON.parse(await fs.readFile(path.resolve(cwd, file), 'utf8'));
  } catch {
    return err(Errors.contractInvalid(`cannot read ${file} as JSON`, { file }));
  }
  const parsed = BenchReportSchema.safeParse(json);
  return parsed.success ? ok(parsed.data) : err(Errors.contractInvalid(`${file} is not a bench report`, { file }));
}

async function graduate(ctx: CommandContext, root: string): Promise<CommandResult> {
  const entryId = flag(ctx.argv, '--entry');
  const baselineFile = flag(ctx.argv, '--baseline');
  const candidateFile = flag(ctx.argv, '--candidate');
  if (entryId === undefined || baselineFile === undefined || candidateFile === undefined) {
    return fail(ctx, 'graduate needs --entry <id> --baseline <report.json> --candidate <report.json>', 2);
  }
  const baseline = await readBenchReport(ctx.cwd, baselineFile);
  if (!baseline.ok) return fail(ctx, baseline.error.message);
  const candidate = await readBenchReport(ctx.cwd, candidateFile);
  if (!candidate.ok) return fail(ctx, candidate.error.message);
  const measured = benchDeltaFromReports({
    baseline: baseline.value,
    candidate: candidate.value,
    minHoldoutRuns: DEFAULT_GRADUATION_POLICY.minHoldoutRuns,
    evaluatedAt: new Date(),
  });
  if (!measured.ok) return fail(ctx, `no delta: ${measured.refusal}`);
  const applied = await applyDeltaToMemory(root, entryId, measured.delta, DEFAULT_GRADUATION_POLICY);
  if (!applied.ok) return fail(ctx, applied.error.message);
  const { from, to, reason } = applied.value.transition;
  ctx.stdout(`${entryId}: ${from} -> ${to} (${reason})\n`);
  return { exitCode: 0 };
}

function fail(ctx: CommandContext, message: string, exitCode = 1): CommandResult {
  ctx.stderr(`kit learning: ${message}\n`);
  return { exitCode, message };
}

export const learningCommand: Command = {
  name: 'learning',
  summary: 'Record outcomes, propose memory candidates, migrate legacy memory, and graduate rules on bench evidence (ADR-0025, ADR-0030).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const sub = ctx.argv.find((a) => !a.startsWith('-'));
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h') || sub === undefined) {
      ctx.stdout(HELP);
      return { exitCode: sub === undefined && !ctx.argv.includes('--help') ? 2 : 0 };
    }
    const root = path.resolve(ctx.cwd);
    switch (sub) {
      case 'record':
        return record(ctx, root);
      case 'propose':
        return propose(ctx, root);
      case 'status':
        return status(ctx, root);
      case 'migrate-memory':
        return migrateMemory(ctx, root, ctx.argv.includes('--dry-run'));
      case 'graduate':
        return graduate(ctx, root);
      default:
        return fail(ctx, `unknown subcommand "${sub}"\n${HELP}`, 2);
    }
  },
};
