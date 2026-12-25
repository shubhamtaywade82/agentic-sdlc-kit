// packages/core/src/context/context-pack.ts
//
// PORT-8 (ADR-0043): module cards + context packs. The card store is
// one directory of JSON cards under kit state; freshness is honest
// arithmetic — sha256 over the card's files TODAY vs the hash sealed
// at write time. The pack composer maps a task's likely files to
// cards, marks [STALE] where the hash drifted, and renders bounded
// text for the delegate. Nothing is fabricated: a file without a card
// says so; an unreadable file says so; the pack is advisory.

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  Errors,
  err,
  ok,
  type ContextPack,
  type ImplementationPlan,
  type ModuleCard,
  type PackedCard,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import {
  CONTEXT_PACK_SCHEMA_VERSION,
  MAX_PACK_CHARS,
  ModuleCardSchema,
} from '@agentic-sdlc-kit/contracts';
import { kitStateRoot } from '../workflows/state-root.js';
import { assertSafeIdSegment } from '../workflows/tdd-run-store.js';
import { loadPlan } from '../planning/parser.js';
import { escapeControls } from '../text/escape-controls.js';

const CARDS_DIR = ['state', 'context-pack', 'cards'];

export function moduleCardsDir(projectRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(kitStateRoot(projectRoot, env), ...CARDS_DIR);
}

async function readCardFile(file: string): Promise<Result<ModuleCard>> {
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (cause) {
    return err(Errors.internal('cannot read a module card', { file }, cause));
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (cause) {
    return err(Errors.contractInvalid('a module card is not valid JSON', { file }, cause));
  }
  const parsed = ModuleCardSchema.safeParse(json);
  if (!parsed.success) {
    return err(Errors.contractInvalid('a module card does not match its schema', { file, issues: parsed.error.issues }));
  }
  return ok(parsed.data);
}

/** List the stored module cards; an empty store is an honest empty list. */
export async function listModuleCards(projectRoot: string, env: NodeJS.ProcessEnv = process.env): Promise<Result<ModuleCard[]>> {
  const dir = moduleCardsDir(projectRoot, env);
  let names: string[];
  try {
    names = (await fs.readdir(dir)).filter((n) => n.endsWith('.json'));
  } catch {
    return ok([]);
  }
  const out: ModuleCard[] = [];
  for (const name of names) {
    const card = await readCardFile(path.join(dir, name));
    if (!card.ok) return card;
    out.push(card.value);
  }
  out.sort((a, b) => b.writtenAt.localeCompare(a.writtenAt));
  return ok(out);
}

/** The honest freshness verdict: hash the card's files TODAY. */
export async function cardFreshness(
  projectRoot: string,
  card: ModuleCard,
): Promise<PackedCard> {
  const files = await hashCardFiles(projectRoot, card);
  const fresh = files.aggregateHash !== null && files.aggregateHash === card.contentHash;
  const changedFiles = changedCardFiles(card, files);
  return {
    ...card,
    freshness: fresh ? 'fresh' : files.missing === card.files.length ? 'missing-files' : 'stale',
    changedFiles: fresh ? [] : changedFiles.slice(0, 10),
  };
}

interface CardFileHashes {
  readonly aggregateHash: string | null;
  readonly current: Readonly<Record<string, string>>;
  readonly missing: number;
}

async function hashCardFiles(projectRoot: string, card: ModuleCard): Promise<CardFileHashes> {
  const aggregate = createHash('sha256');
  const current: Record<string, string> = {};
  let missing = 0;
  for (const rel of card.files) {
    try {
      const contents = await fs.readFile(path.join(projectRoot, rel));
      aggregate.update(contents);
      current[rel] = createHash('sha256').update(contents).digest('hex');
    } catch {
      missing += 1;
    }
  }
  return { aggregateHash: missing === card.files.length ? null : aggregate.digest('hex'), current, missing };
}

function changedCardFiles(card: ModuleCard, files: CardFileHashes): string[] {
  const changed: string[] = [];
  for (const rel of card.files) {
    const current = files.current[rel];
    if (current === undefined) changed.push(`${rel} (gone)`);
    else if (card.fileHashes === undefined) changed.push(`${rel} (unverified)`);
    else if (card.fileHashes[rel] === undefined) changed.push(`${rel} (unverified)`);
    else if (card.fileHashes[rel] !== current) changed.push(`${rel} (changed)`);
  }
  return changed;
}

export interface ComposePackInput {
  readonly projectRoot: string;
  readonly featureId: string;
  readonly taskId: string;
  readonly env?: NodeJS.ProcessEnv;
}

/**
 * Compose the delegate's pack: the task's criteria + likely files,
 * the module cards covering them (fresh ones first), every stale card
 * carried WITH its [STALE] verdict, and honest notes for uncovered
 * files. The rendered form is capped; truncation is reported, never
 * silent.
 */
export async function composeContextPack(input: ComposePackInput): Promise<Result<ContextPack>> {
  const task = await loadPackTask(input.projectRoot, input.featureId, input.taskId);
  if (!task.ok) return task;
  const cards = await listModuleCards(input.projectRoot, input.env);
  if (!cards.ok) return cards;
  const selected = selectCards(cards.value, task.value.likelyFiles);
  const packed = await packCards(input.projectRoot, selected.cards);
  return fitContextPack({
    schemaVersion: CONTEXT_PACK_SCHEMA_VERSION,
    featureId: input.featureId,
    taskId: input.taskId,
    acceptanceCriteria: [...task.value.acceptanceCriteria],
    likelyFiles: [...task.value.likelyFiles],
    cards: packed,
    notes: selected.notes,
    renderedChars: 0,
    truncated: false,
  });
}

type PlanTask = ImplementationPlan['tasks'][number];

async function loadPackTask(projectRoot: string, featureId: string, taskId: string): Promise<Result<PlanTask>> {
  assertSafeIdSegment(featureId);
  const planRes = await loadPlan(path.join(projectRoot, 'docs', 'plans', featureId));
  if (!planRes.ok) return planRes;
  const task = planRes.value.plan.tasks.find((item) => item.id === taskId);
  return task === undefined
    ? err(Errors.contractInvalid(`task ${taskId} is not in the plan for ${featureId}`, { featureId, taskId }))
    : ok(task);
}

function selectCards(cards: ReadonlyArray<ModuleCard>, likelyFiles: ReadonlyArray<string>): {
  cards: ModuleCard[];
  notes: string[];
} {
  const newestByModule = new Map<string, ModuleCard>();
  for (const card of cards) if (!newestByModule.has(card.module)) newestByModule.set(card.module, card);
  const chosen: ModuleCard[] = [];
  const covered = new Set<string>();
  for (const file of likelyFiles) {
    const card = [...newestByModule.values()].find((candidate) => candidate.files.includes(file));
    if (card !== undefined) {
      covered.add(file);
      if (!chosen.some((existing) => existing.module === card.module)) chosen.push(card);
    }
  }
  const uncovered = likelyFiles.filter((file) => !covered.has(file));
  return { cards: chosen, notes: uncovered.length ? [`no module card covers: ${uncovered.slice(0, 10).join(', ')}`] : [] };
}

async function packCards(projectRoot: string, cards: ReadonlyArray<ModuleCard>): Promise<PackedCard[]> {
  const packed: PackedCard[] = [];
  for (const card of cards) packed.push(await cardFreshness(projectRoot, card));
  return packed.sort((a, b) => Number(b.freshness === 'fresh') - Number(a.freshness === 'fresh'));
}

function fitContextPack(pack: ContextPack): Result<ContextPack> {
  const originalNotes = [...pack.notes];
  const originalCardCount = pack.cards.length;
  let text = renderContextPack(pack);
  while (text.length > MAX_PACK_CHARS && pack.cards.length > 0) {
    pack.cards = pack.cards.slice(0, -1);
    pack.truncated = true;
    const omitted = originalCardCount - pack.cards.length;
    pack.notes = [...originalNotes, `pack hit the char cap; ${omitted} card(s) omitted`];
    text = renderContextPack(pack);
  }
  if (text.length > MAX_PACK_CHARS) {
    return err(Errors.contractInvalid('required context-pack content exceeds MAX_PACK_CHARS', { renderedChars: text.length, maxChars: MAX_PACK_CHARS }));
  }
  pack.renderedChars = text.length;
  return ok(pack);
}

/** Render the pack for the delegate: criteria first, then cards with their verdicts. */
export function renderContextPack(pack: ContextPack): string {
  const lines: string[] = [
    `Context pack for ${pack.taskId} (${pack.featureId})`,
    '',
    'Acceptance criteria (the ONLY ones in scope):',
    ...pack.acceptanceCriteria.map((c) => `- ${c}`),
    '',
    `Likely files: ${pack.likelyFiles.join(', ') || 'none declared'}`,
  ];
  if (pack.cards.length === 0) {
    lines.push('', 'No module cards cover these files.');
  }
  for (const card of pack.cards) {
    const mark = card.freshness === 'fresh' ? '' : ` [${card.freshness.toUpperCase()}${card.changedFiles.length > 0 ? `: ${card.changedFiles.slice(0, 5).join(', ')}` : ''}]`;
    lines.push('', `${card.module}${mark}`, `  purpose: ${card.purpose}`);
    if (card.publicApi.length > 0) {
      lines.push('  public API worth reusing:');
      for (const api of card.publicApi.slice(0, 10)) lines.push(`    - ${api.symbol}: ${api.why}`);
    }
    if (card.gotchas.length > 0) {
      lines.push('  gotchas:');
      for (const g of card.gotchas.slice(0, 10)) lines.push(`    - ${g}`);
    }
    if (card.tests.length > 0) lines.push(`  tests: ${card.tests.slice(0, 10).join(', ')}`);
    lines.push(`  card written ${card.writtenAt}${card.writtenBy ? ` by ${card.writtenBy}` : ''} — ${card.freshness === 'fresh' ? 'fresh against current file contents' : 're-verify before trusting the details'}`);
  }
  for (const note of pack.notes) lines.push(`note: ${note}`);
  // Per line, so the structural newlines stay raw while repository text cannot start a line.
  return lines.map(escapeControls).join('\n');
}
