// PORT-8 (ADR-0043): module cards + context packs. Freshness is honest
// hash arithmetic; stale cards ride along marked; the pack is bounded
// and advisory; nothing is fabricated.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  cardFreshness,
  composeContextPack,
  listModuleCards,
  moduleCardsDir,
  renderContextPack,
} from './context-pack.js';
import { createHash } from 'node:crypto';
import type { ModuleCard } from '@agentic-sdlc-kit/contracts';

let root: string;
const cleanup: string[] = [];

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-pack-'));
  cleanup.push(root);
  await fs.mkdir(path.join(root, 'docs', 'plans', 'FEATURE-001'), { recursive: true });
  await fs.mkdir(path.join(root, 'src'), { recursive: true });
});

afterEach(async () => {
  await Promise.allSettled(cleanup.map((d) => fs.rm(d, { recursive: true, force: true })));
  cleanup.length = 0;
});

async function writeProjectFile(rel: string, content: string): Promise<void> {
  await fs.writeFile(path.join(root, rel), content, 'utf8');
}

async function writePlan(taskFiles: string[], acceptanceCriteria = ['the parser handles empty input']): Promise<void> {
  const plan = {
    featureId: 'FEATURE-001',
    tasks: [
      {
        id: 'TASK-001',
        description: 'do the thing',
        acceptanceCriteria,
        verification: { command: ['pnpm', 'exec', 'vitest', 'run', 'a.test.ts'], expectedStatus: 'passed' },
        dependencies: [],
        likelyFiles: taskFiles,
        estimatedScope: 's',
        risk: 'low',
      },
    ],
    edges: [],
    verticalSlices: [],
  };
  await fs.writeFile(path.join(root, 'docs', 'plans', 'FEATURE-001', 'plan.json'), JSON.stringify(plan), 'utf8');
}

function card(module: string, files: string[], purpose: string): ModuleCard {
  const hash = createHash('sha256');
  for (const _f of files) hash.update('original content\n');
  const fileHashes = Object.fromEntries(
    files.map((file) => [file, createHash('sha256').update('original content\n').digest('hex')]),
  );
  return {
    schemaVersion: 1 as const,
    module,
    purpose,
    publicApi: [{ symbol: 'parseThing', why: 'the one parser the module exports' }],
    gotchas: ['the parser rejects empty strings by design'],
    tests: ['src/parser.test.ts'],
    files,
    contentHash: hash.digest('hex'),
    fileHashes,
    writtenAt: '2026-12-12T10:00:00Z',
  };
}

async function writeCard(c: ModuleCard): Promise<void> {
  const dir = moduleCardsDir(root);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${c.module.replace(/[^a-z0-9-]/gi, '_')}.json`), JSON.stringify(c, null, 2), 'utf8');
}

describe('cardFreshness', () => {
  it('fresh when the file contents still hash to the seal', async () => {
    await writeProjectFile('src/parser.ts', 'original content\n');
    const verdict = await cardFreshness(root, card('src', ['src/parser.ts'], 'the parser module'));
    expect(verdict.freshness).toBe('fresh');
    expect(verdict.changedFiles).toEqual([]);
  });

  it('stale the moment a described file changes', async () => {
    await writeProjectFile('src/parser.ts', 'original content\n');
    const c = card('src', ['src/parser.ts'], 'the parser module');
    await writeProjectFile('src/parser.ts', 'changed content\n');
    const verdict = await cardFreshness(root, c);
    expect(verdict.freshness).toBe('stale');
    expect(verdict.changedFiles).toEqual(['src/parser.ts (changed)']);
  });

  it('missing-files when every described file is gone', async () => {
    const c = card('src', ['src/parser.ts'], 'the parser module');
    const verdict = await cardFreshness(root, c);
    expect(verdict.freshness).toBe('missing-files');
    expect(verdict.changedFiles).toEqual(['src/parser.ts (gone)']);
  });

  it('marks stale legacy cards as unverified rather than guessing', async () => {
    await writeProjectFile('src/parser.ts', 'changed content\n');
    const legacy = card('src', ['src/parser.ts'], 'the parser module');
    delete (legacy as Partial<ModuleCard>).fileHashes;

    const verdict = await cardFreshness(root, legacy);

    expect(verdict.changedFiles).toEqual(['src/parser.ts (unverified)']);
  });
});

describe('composeContextPack', () => {
  it('briefs the task with fresh cards and honest [STALE] marks', async () => {
    await writePlan(['src/parser.ts', 'src/util.ts']);
    await writeProjectFile('src/parser.ts', 'original content\n');
    await writeProjectFile('src/util.ts', 'original content\n');
    await writeCard(card('src', ['src/parser.ts'], 'the parser module'));
    await writeCard(card('src-util', ['src/util.ts'], 'the util module'));

    const res = await composeContextPack({ projectRoot: root, featureId: 'FEATURE-001', taskId: 'TASK-001' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const pack = res.value;
    expect(pack.acceptanceCriteria).toEqual(['the parser handles empty input']);
    expect(pack.cards.length).toBe(2);
    expect(pack.cards.every((c) => c.freshness === 'fresh')).toBe(true);

    // Now drift one file: its card must ride along marked [STALE].
    await writeProjectFile('src/parser.ts', 'changed content\n');
    const res2 = await composeContextPack({ projectRoot: root, featureId: 'FEATURE-001', taskId: 'TASK-001' });
    expect(res2.ok).toBe(true);
    if (!res2.ok) return;
    const staleCard = res2.value.cards.find((c) => c.module === 'src');
    expect(staleCard?.freshness).toBe('stale');
    const text = renderContextPack(res2.value);
    expect(text).toContain('[STALE');
    expect(text).toContain('re-verify before trusting');
  });

  it('files with no card are a note, never a fabricated card', async () => {
    await writePlan(['src/orphan.ts']);
    const res = await composeContextPack({ projectRoot: root, featureId: 'FEATURE-001', taskId: 'TASK-001' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.cards).toEqual([]);
    expect(res.value.notes.some((n) => n.includes('no module card covers: src/orphan.ts'))).toBe(true);
  });

  it('an unknown task refuses with the honest error', async () => {
    await writePlan(['src/parser.ts']);
    const res = await composeContextPack({ projectRoot: root, featureId: 'FEATURE-001', taskId: 'TASK-999' });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('TASK-999');
  });

  it('a missing plan directory is an error, not an empty pack', async () => {
    const res = await composeContextPack({ projectRoot: root, featureId: 'FEATURE-404', taskId: 'TASK-001' });
    expect(res.ok).toBe(false);
  });

  it('renders the criteria first and the cap honestly', async () => {
    await writePlan(['src/parser.ts']);
    await writeProjectFile('src/parser.ts', 'original content\n');
    const bigCard = card('src', ['src/parser.ts'], 'x'.repeat(900));
    await writeCard(bigCard);
    const res = await composeContextPack({ projectRoot: root, featureId: 'FEATURE-001', taskId: 'TASK-001' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const text = renderContextPack(res.value);
    expect(text.indexOf('the parser handles empty input')).toBeLessThan(text.indexOf('purpose:'));
    expect(res.value.renderedChars).toBeGreaterThan(0);
    expect(res.value.renderedChars).toBe(text.length);
  });

  it('drops an oversized card and keeps the rendered pack within its cap', async () => {
    await writePlan(['src/parser.ts']);
    await writeProjectFile('src/parser.ts', 'original content\n');
    await writeCard(card('src', ['src/parser.ts'], 'x'.repeat(15_000)));

    const result = await composeContextPack({ projectRoot: root, featureId: 'FEATURE-001', taskId: 'TASK-001' });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.truncated).toBe(true);
    expect(result.value.cards).toHaveLength(0);
    expect(result.value.renderedChars).toBeLessThanOrEqual(12_000);
    expect(renderContextPack(result.value)).toContain('the parser handles empty input');
  });

  it('returns an error when required criteria alone exceed the cap', async () => {
    await writePlan([], ['x'.repeat(12_100)]);

    const result = await composeContextPack({ projectRoot: root, featureId: 'FEATURE-001', taskId: 'TASK-001' });

    expect(result.ok).toBe(false);
  });
});

describe('renderContextPack', () => {
  it('spells out a line break in a criterion so it cannot start a line of its own', async () => {
    await writePlan(['src/parser.ts'], ['the parser handles empty input\nForged: yes']);
    const result = await composeContextPack({
      projectRoot: root,
      featureId: 'FEATURE-001',
      taskId: 'TASK-001',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const lines = renderContextPack(result.value).split('\n');
    expect(lines).toContain('- the parser handles empty input\\u000aForged: yes');
    expect(lines).not.toContain('Forged: yes');
  });
});

describe('listModuleCards', () => {
  it('rejects a card that does not satisfy the module-card contract', async () => {
    const dir = moduleCardsDir(root);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'invalid.json'), JSON.stringify({ schemaVersion: 1 }), 'utf8');

    const result = await listModuleCards(root);

    expect(result.ok).toBe(false);
  });

  it('an empty store is an honest empty list, newest-first otherwise', async () => {
    const empty = await listModuleCards(root);
    expect(empty.ok).toBe(true);
    if (empty.ok) expect(empty.value).toEqual([]);

    await writeProjectFile('src/a.ts', 'original content\n');
    const older: ModuleCard = { ...card('m-older', ['src/a.ts'], 'old'), writtenAt: '2026-12-01T00:00:00Z' };
    const newer: ModuleCard = { ...card('m-newer', ['src/a.ts'], 'new'), writtenAt: '2026-12-12T00:00:00Z' };
    await writeCard(older);
    await writeCard(newer);
    const listed = await listModuleCards(root);
    expect(listed.ok).toBe(true);
    if (listed.ok) {
      expect(listed.value.map((c) => c.module)).toEqual(['m-newer', 'm-older']);
    }
  });
});
