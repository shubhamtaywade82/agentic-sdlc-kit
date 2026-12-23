// packages/cli/src/application/work/context-discovery.test.ts

import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { MemoryPort, WorkRoute } from '@agentic-sdlc-kit/contracts';
import { buildContextFromRoute } from './context-discovery.js';

const exec = promisify(execFile);
let root = '';

const route: WorkRoute = {
  schemaVersion: 1,
  kinds: [{ kind: 'explain', confidence: 0.9, signals: [] }],
  maturity: 'exploratory',
  verification: 'evidence-citations',
  governedRun: null,
  startingPoint: { isRepo: true, branch: 'main', dirty: false, activeRuns: [] },
  stacks: ['node-typescript'],
  capabilities: [],
  posture: { strictness: 'enforced', ceiling: 'R0', hardDenies: [], advisories: [] },
  recipe: ['Find the entry point.'],
  limitations: [],
};

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-context-discovery-'));
  await exec('git', ['init', '-q', '-b', 'main'], { cwd: root });
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('buildContextFromRoute memory', () => {
  it('records a limitation and no references when no memory port is supplied', async () => {
    const context = await buildContextFromRoute(route, root);

    expect(context.relevantMemory).toEqual([]);
    expect(context.limitations.some((l) => l.description.includes('Shared memory'))).toBe(true);
  });

  it('populates relevantMemory from a host-supplied MemoryPort', async () => {
    const port: MemoryPort = {
      recall: async () => [
        {
          id: 'mem-1',
          summary: 'Authentication lives in the controller boundary',
          created_at: '2026-12-20T10:00:00Z',
          review_status: 'accepted',
        },
      ],
      commit: async () => undefined,
    };

    const context = await buildContextFromRoute(route, root, port);

    expect(context.relevantMemory).toEqual([
      {
        id: 'mem-1',
        type: 'pattern',
        title: 'Authentication lives in the controller boundary',
        source: 'agent-memory-kit',
        relevance: 'Memory record: Authentication lives in the controller boundary',
      },
    ]);
    expect(context.limitations.some((l) => l.description.includes('Shared memory'))).toBe(false);
  });
});
