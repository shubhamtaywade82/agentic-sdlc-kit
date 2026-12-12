// packages/core/src/workflows/state-relocation.test.ts
//
// With KIT_STATE_DIR set, each machinery writer must place its state under the relocated root and leave
// the repository free of kit runtime files. Reads must find what the writers wrote, or a relocated store
// would look empty to its own reader.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ApplicationPersistence, MemoryEntry } from '@agentic-sdlc-kit/contracts';
// The snapshot store moved to the CLI's provider layer (ARCH-11). This test
// relocates state DIRECTORIES, so the fixture is now written inline at the
// same path shape instead of importing the moved writer (core cannot import
// the CLI package — that would invert the dependency).
import { promises as stateFs } from 'node:fs';
import { ExperienceCollector } from '../learning/experience-collector.js';
import { MemoryStore } from '../learning/memory-store.js';
import { loadApplicationWorkflow, saveApplicationWorkflow } from './application/persistence.js';
import { createApplicationState } from './application/transitions.js';
import { kitStateRoot, STATE_DIR_ENV } from './state-root.js';

let repo: string;
let stateHome: string;
let previous: string | undefined;

beforeEach(async () => {
  repo = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-relocate-repo-'));
  stateHome = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-relocate-home-'));
  previous = process.env[STATE_DIR_ENV];
  process.env[STATE_DIR_ENV] = stateHome;
});

afterEach(async () => {
  if (previous === undefined) delete process.env[STATE_DIR_ENV];
  else process.env[STATE_DIR_ENV] = previous;
  await fs.rm(repo, { recursive: true, force: true });
  await fs.rm(stateHome, { recursive: true, force: true });
});

const AT = '2026-01-01T00:00:00.000Z';

const MEMORY: MemoryEntry = {
  id: 'MEM-1',
  type: 'semantic',
  domain: 'rails',
  summary: 'prefer named scopes',
  content: 'prefer named scopes over inline where clauses',
  confidence: 0.7,
  provenance: [],
  appliedCount: 0,
  successCount: 0,
  createdAt: AT,
  updatedAt: AT,
};

const PERSISTENCE: ApplicationPersistence = {
  schemaVersion: 1,
  state: createApplicationState('run-1', () => AT),
  context: { brief: 'relocation fixture' },
  changeLog: [],
};

const CHANGE = { id: 'CHG-1', at: AT, kind: 'workflow-resumed' as const, summary: 'resumed' };

/** A path under the relocated root, as the writers resolve it. */
function relocated(...parts: string[]): string {
  return path.join(kitStateRoot(repo), ...parts);
}

async function writeEveryStore(): Promise<void> {
  const memory = new MemoryStore();
  memory.put(MEMORY);
  await memory.saveToDisk(repo);

  const collector = new ExperienceCollector();
  collector.record({
    workflowId: 'wf-1',
    featureId: 'f-1',
    stack: 'ruby-rails',
    phases: [{ name: 'implement', status: 'passed', durationMs: 5 }],
  });
  await collector.saveToDisk(repo);

  const snapDir = path.join(kitStateRoot(repo), 'runs', 'run-1', 'code-intelligence');
  await stateFs.mkdir(snapDir, { recursive: true });
  await stateFs.writeFile(
    path.join(snapDir, 'impact-analysis.json'),
    JSON.stringify({ schemaVersion: 1, runId: 'run-1', kind: 'impact-analysis', payload: { ok: true } }) + '\n',
    'utf8',
  );

  const saved = await saveApplicationWorkflow(repo, PERSISTENCE, CHANGE);
  if (!saved.ok) throw new Error(`application workflow save failed: ${saved.error.message}`);
}

describe('machinery writers under KIT_STATE_DIR', () => {
  it('write every store under the relocated root and nothing into the repository', async () => {
    await writeEveryStore();

    await expect(fs.stat(relocated('state', 'memory.json'))).resolves.toBeDefined();
    await expect(fs.stat(relocated('state', 'experiences.json'))).resolves.toBeDefined();
    await expect(
      fs.stat(relocated('runs', 'run-1', 'code-intelligence', 'impact-analysis.json')),
    ).resolves.toBeDefined();
    await expect(fs.stat(relocated('state', 'application-workflow.json'))).resolves.toBeDefined();

    expect(await fs.readdir(repo)).toEqual([]);
  });

  it('reload memory written under the relocated root', async () => {
    const writer = new MemoryStore();
    writer.put(MEMORY);
    await writer.saveToDisk(repo);

    const reader = new MemoryStore();
    expect(await reader.loadFromDisk(repo)).toEqual({ ok: true, value: 1 });
    expect(reader.get('MEM-1')?.summary).toBe('prefer named scopes');
  });

  it('reload the application workflow written under the relocated root', async () => {
    const saved = await saveApplicationWorkflow(repo, PERSISTENCE, CHANGE);
    expect(saved.ok).toBe(true);

    const loaded = await loadApplicationWorkflow(repo);
    expect(loaded.ok && loaded.value.state.runId).toBe('run-1');
    expect(await fs.readdir(repo)).toEqual([]);
  });
});
