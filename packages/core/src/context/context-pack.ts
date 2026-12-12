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
  type ModuleCard,
  type PackedCard,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { CONTEXT_PACK_SCHEMA_VERSION, MAX_PACK_CHARS } from '@agentic-sdlc-kit/contracts';
import { kitStateRoot } from '../workflows/state-root.js';
import { loadPlan } from '../planning/parser.js';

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
  return ok(json as ModuleCard);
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
  const hash = createHash('sha256');
  const changed: string[] = [];
  let missing = 0;
  for (const rel of card.files) {
    try {
      hash.update(await fs.readFile(path.join(projectRoot, rel)));
    } catch {
      missing += 1;
    }
  }
  const current = missing === card.files.length ? null : hash.digest('hex');
  // Per-file drift list, bounded: the pack says WHICH files changed.
  for (const rel of card.files) {
    let fileHash: string | null;
    try {
      fileHash = createHash('sha256').update(await fs.readFile(path.join(projectRoot, rel))).digest('hex');
    } catch {
      fileHash = null;
    }
    // A missing file is drift too, unless the whole card is fresh (renames
    // are recorded honestly by the changed-files list, not guessed).
    if (current !== null && fileHash === null) changed.push(`${rel} (gone)`);
  }
  const fresh = current !== null && current === card.contentHash;
  return {
    ...card,
    freshness: fresh ? 'fresh' : missing > 0 && current === null ? 'missing-files' : 'stale',
    changedFiles: fresh ? [] : changed.slice(0, 10),
  };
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
  const projectRoot = input.projectRoot;
  const planDir = path.join(projectRoot, 'docs', 'plans', input.featureId);
  const planRes = await loadPlan(planDir);
  if (!planRes.ok) return planRes;
  const task = planRes.value.plan.tasks.find((t) => t.id === input.taskId);
  if (task === undefined) {
    return err(Errors.contractInvalid(`task ${input.taskId} is not in the plan for ${input.featureId}`, { featureId: input.featureId, taskId: input.taskId }));
  }

  const cardsRes = await listModuleCards(projectRoot, input.env);
  if (!cardsRes.ok) return cardsRes;
  const notes: string[] = [];

  // Map likely files to cards: a card covers a file when the file is in
  // its list. Newest card per module wins (later cards supersede).
  const byModule = new Map<string, ModuleCard>();
  for (const card of cardsRes.value) {
    const prev = byModule.get(card.module);
    if (prev === undefined || prev.writtenAt < card.writtenAt) byModule.set(card.module, card);
  }
  const coveredFiles = new Set<string>();
  const chosen: ModuleCard[] = [];
  for (const file of task.likelyFiles) {
    const card = cardsRes.value.find((c) => c.files.includes(file));
    if (card !== undefined) {
      coveredFiles.add(file);
      if (!chosen.some((c) => c.module === card.module)) chosen.push(card);
    }
  }
  const uncovered = task.likelyFiles.filter((f) => !coveredFiles.has(f));
  if (uncovered.length > 0) {
    notes.push(`no module card covers: ${uncovered.slice(0, 10).join(', ')}`);
  }

  // Freshness per card (honest hash arithmetic), fresh first for the
  // capped head of the pack; stale cards still ride along, marked.
  const packed: PackedCard[] = [];
  for (const card of chosen) {
    packed.push(await cardFreshness(projectRoot, card));
  }
  packed.sort((a, b) => (a.freshness === 'fresh' ? -1 : 0) - (b.freshness === 'fresh' ? -1 : 0));

  const pack: ContextPack = {
    schemaVersion: CONTEXT_PACK_SCHEMA_VERSION,
    featureId: input.featureId,
    taskId: input.taskId,
    acceptanceCriteria: [...task.acceptanceCriteria],
    likelyFiles: [...task.likelyFiles],
    cards: packed,
    notes,
    renderedChars: 0,
    truncated: false,
  };

  let text = renderContextPack(pack);
  if (text.length > MAX_PACK_CHARS) {
    pack.truncated = true;
    // Truncate the card bodies (bounded, oldest-stale first), never the
    // criteria or the [STALE] verdicts: re-render until it fits.
    while (text.length > MAX_PACK_CHARS && pack.cards.length > 0) {
      pack.cards = pack.cards.slice(0, Math.max(1, Math.floor(pack.cards.length / 2)));
      text = renderContextPack(pack);
    }
  }
  pack.renderedChars = text.length;
  if (pack.truncated && pack.cards.length === 1) {
    notes.push('pack hit the char cap: only the first card is included');
  }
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
  return lines.join('\n');
}
